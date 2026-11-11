//! Child-process hygiene (#44): every spawned tool gets a timeout, its stderr
//! drained on its own thread (so a chatty child can't fill the pipe and
//! deadlock us), and is killed + reaped on every exit path.

use std::io::{self, Read, Write};
use std::process::{Child, ChildStdout, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

/// Keep at most this much stderr (the tail is what explains failures).
const STDERR_CAP: usize = 64 * 1024;

fn drain(mut pipe: impl Read + Send + 'static) -> JoinHandle<String> {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            match pipe.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    buf.extend_from_slice(&chunk[..n]);
                    if buf.len() > STDERR_CAP * 2 {
                        buf.drain(..buf.len() - STDERR_CAP);
                    }
                }
            }
        }
        if buf.len() > STDERR_CAP {
            buf.drain(..buf.len() - STDERR_CAP);
        }
        String::from_utf8_lossy(&buf).trim().to_string()
    })
}

/// A running child with a watchdog. Dropping it kills and reaps the child.
pub struct Supervised {
    child: Arc<Mutex<Child>>,
    done: Arc<AtomicBool>,
    timed_out: Arc<AtomicBool>,
    cancelled: Arc<AtomicBool>,
    stderr: Option<JoinHandle<String>>,
    finished: bool,
}

pub struct Finished {
    pub status: ExitStatus,
    pub stderr: String,
    pub timed_out: bool,
    pub cancelled: bool,
}

impl Supervised {
    /// Spawn `cmd` with piped stdin/stdout/stderr and a kill-after `timeout`.
    /// Returns the handle plus stdout for the caller to read (streaming or not).
    pub fn spawn(
        cmd: &mut Command,
        stdin: Option<&[u8]>,
        timeout: Duration,
    ) -> io::Result<(Self, ChildStdout)> {
        Self::spawn_cancel(cmd, stdin, timeout, None)
    }

    /// Like [`spawn`], also killed early when `cancel` is set.
    pub fn spawn_cancel(
        cmd: &mut Command,
        stdin: Option<&[u8]>,
        timeout: Duration,
        cancel: Option<Arc<AtomicBool>>,
    ) -> io::Result<(Self, ChildStdout)> {
        cmd.stdin(if stdin.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
        let mut child = cmd.spawn()?;
        let stdout = child.stdout.take().expect("stdout piped");
        let stderr = child.stderr.take().map(drain);
        let input = child.stdin.take();
        let child = Arc::new(Mutex::new(child));
        let done = Arc::new(AtomicBool::new(false));
        let timed_out = Arc::new(AtomicBool::new(false));
        let cancelled = Arc::new(AtomicBool::new(false));

        {
            let (child, done, timed_out, cancelled) = (
                child.clone(),
                done.clone(),
                timed_out.clone(),
                cancelled.clone(),
            );
            let cancel = cancel.clone();
            thread::spawn(move || {
                let deadline = Instant::now() + timeout;
                while !done.load(Ordering::SeqCst) {
                    if cancel.as_ref().is_some_and(|c| c.load(Ordering::SeqCst)) {
                        cancelled.store(true, Ordering::SeqCst);
                        if let Ok(mut c) = child.lock() {
                            let _ = c.kill();
                        }
                        return;
                    }
                    if Instant::now() >= deadline {
                        timed_out.store(true, Ordering::SeqCst);
                        if let Ok(mut c) = child.lock() {
                            let _ = c.kill();
                        }
                        return;
                    }
                    thread::sleep(Duration::from_millis(50));
                }
            });
        }

        let me = Self {
            child,
            done,
            timed_out,
            cancelled,
            stderr,
            finished: false,
        };
        if let (Some(mut pipe), Some(bytes)) = (input, stdin) {
            // Write on a thread: a child that doesn't read stdin can't block us.
            let bytes = bytes.to_vec();
            thread::spawn(move || {
                let _ = pipe.write_all(&bytes);
            });
        }
        Ok((me, stdout))
    }

    /// Kill the child early (e.g. user cancel). Safe to call more than once.
    pub fn kill(&self) {
        self.done.store(true, Ordering::SeqCst);
        if let Ok(mut c) = self.child.lock() {
            let _ = c.kill();
        }
    }

    /// Wait for exit and collect stderr. Call after stdout reached EOF.
    pub fn finish(mut self) -> io::Result<Finished> {
        let status = loop {
            if let Some(st) = self.child.lock().expect("child lock").try_wait()? {
                break st;
            }
            thread::sleep(Duration::from_millis(10));
        };
        self.done.store(true, Ordering::SeqCst);
        self.finished = true;
        let stderr = self
            .stderr
            .take()
            .and_then(|h| h.join().ok())
            .unwrap_or_default();
        Ok(Finished {
            status,
            stderr,
            timed_out: self.timed_out.load(Ordering::SeqCst),
            cancelled: self.cancelled.load(Ordering::SeqCst),
        })
    }
}

impl Drop for Supervised {
    fn drop(&mut self) {
        self.done.store(true, Ordering::SeqCst);
        if !self.finished {
            if let Ok(mut c) = self.child.lock() {
                let _ = c.kill();
                let _ = c.wait();
            }
        }
    }
}

pub struct Output {
    pub status: ExitStatus,
    pub stdout: Vec<u8>,
    pub stderr: String,
}

/// Like `Command::output`, but with a timeout. Errors mention the program.
pub fn output_with_timeout(
    cmd: &mut Command,
    stdin: Option<&[u8]>,
    timeout: Duration,
) -> Result<Output, String> {
    output_with_timeout_cancel(cmd, stdin, timeout, None)
}

/// Like [`output_with_timeout`], also stopped when `cancel` is set.
pub fn output_with_timeout_cancel(
    cmd: &mut Command,
    stdin: Option<&[u8]>,
    timeout: Duration,
    cancel: Option<Arc<AtomicBool>>,
) -> Result<Output, String> {
    let program = cmd.get_program().to_string_lossy().into_owned();
    let (sup, mut stdout) = Supervised::spawn_cancel(cmd, stdin, timeout, cancel).map_err(|e| {
        if e.kind() == io::ErrorKind::NotFound {
            format!("{program} not found on PATH")
        } else {
            format!("Failed to run {program}: {e}")
        }
    })?;
    let mut out = Vec::new();
    let _ = stdout.read_to_end(&mut out);
    let done = sup
        .finish()
        .map_err(|e| format!("{program} wait failed: {e}"))?;
    if done.cancelled {
        return Err(format!("{program} cancelled"));
    }
    if done.timed_out {
        return Err(format!("{program} timed out after {}s", timeout.as_secs()));
    }
    Ok(Output {
        status: done.status,
        stdout: out,
        stderr: done.stderr,
    })
}

/// Periodic "still running" callback that stops when dropped.
pub struct Heartbeat {
    stop: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl Heartbeat {
    pub fn start(every: Duration, mut tick: impl FnMut(Duration) + Send + 'static) -> Self {
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        let handle = thread::spawn(move || {
            let started = Instant::now();
            let step = Duration::from_millis(50);
            let mut next = every;
            while !flag.load(Ordering::SeqCst) {
                thread::sleep(step);
                if flag.load(Ordering::SeqCst) {
                    break;
                }
                if started.elapsed() >= next {
                    tick(started.elapsed());
                    next += every;
                }
            }
        });
        Self {
            stop,
            handle: Some(handle),
        }
    }

    /// Stop early (e.g. once real output starts streaming).
    pub fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

impl Drop for Heartbeat {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    fn sh(script: &str) -> Command {
        let mut c = Command::new("sh");
        c.arg("-c").arg(script);
        c
    }

    #[test]
    fn times_out_and_kills_the_child() {
        let started = Instant::now();
        let err = output_with_timeout(&mut sh("sleep 30"), None, Duration::from_millis(300))
            .err()
            .expect("must time out");
        assert!(err.contains("timed out"), "{err}");
        assert!(
            started.elapsed() < Duration::from_secs(5),
            "took {:?}",
            started.elapsed()
        );
    }

    #[test]
    fn large_stderr_does_not_deadlock() {
        // 1 MB on stderr before any stdout: a naive reader would hang here.
        let out = output_with_timeout(
            &mut sh("head -c 1000000 /dev/zero | tr '\\0' x >&2; echo done"),
            None,
            Duration::from_secs(20),
        )
        .expect("completes");
        assert!(out.status.success());
        assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), "done");
        assert!(out.stderr.len() <= STDERR_CAP && !out.stderr.is_empty());
    }

    #[test]
    fn stdin_is_delivered() {
        let out =
            output_with_timeout(&mut sh("cat"), Some(b"ping"), Duration::from_secs(5)).unwrap();
        assert_eq!(out.stdout, b"ping");
    }

    #[test]
    fn dropping_a_supervised_child_kills_it() {
        let (sup, _stdout) =
            Supervised::spawn(&mut sh("sleep 30"), None, Duration::from_secs(60)).unwrap();
        let child = sup.child.clone();
        drop(sup);
        let status = child.lock().unwrap().try_wait().unwrap();
        assert!(status.is_some(), "child must be reaped after drop");
    }

    #[test]
    fn heartbeat_stops_on_drop() {
        let ticks = Arc::new(AtomicUsize::new(0));
        let t = ticks.clone();
        let hb = Heartbeat::start(Duration::from_millis(60), move |_| {
            t.fetch_add(1, Ordering::SeqCst);
        });
        thread::sleep(Duration::from_millis(250));
        drop(hb);
        let after = ticks.load(Ordering::SeqCst);
        assert!(after >= 2, "ticked {after}");
        thread::sleep(Duration::from_millis(200));
        assert_eq!(ticks.load(Ordering::SeqCst), after, "no ticks after drop");
    }
}
