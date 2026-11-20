//! In-process speech engines for Android (ADR-0013, #147).
//!
//! Android can't spawn the desktop sidecars (`whisper-cli`,
//! `sherpa-onnx-offline-tts`), so Dictation and Read aloud link sherpa-onnx
//! as a library behind the same Tauri commands; the TS layer doesn't branch.
//!
//! - Dictation: sherpa-onnx Whisper int8 (tiny / base / small), three files
//!   per size downloaded with the shared downloader (sha256 for the models).
//! - Read aloud: the same voice catalog as desktop (ADR-0008), synthesized
//!   in-process; voice archives are unpacked in Rust (no `tar` to spawn).
//!
//! The catalog and archive helpers are plain Rust and unit-tested on the
//! host; the engine glue only builds for Android.

use std::fs;
use std::path::{Component, Path, PathBuf};

const WHISPER_REPO: &str = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-";

/// One file of a sherpa Whisper model.
#[derive(Debug, Clone, PartialEq)]
pub struct WhisperFile {
    pub name: String,
    pub url: String,
    pub size: u64,
    /// LFS sha256 (the tokens file isn't in LFS, so it has none).
    pub sha256: Option<&'static str>,
}

/// tiny | base | small (anything else → base, the Android default).
pub fn whisper_size(size: &str) -> &'static str {
    match size {
        "tiny" => "tiny",
        "small" => "small",
        _ => "base",
    }
}

/// Encoder, decoder and tokens for a size (multilingual int8 models).
pub fn whisper_files(size: &str) -> Vec<WhisperFile> {
    let size = whisper_size(size);
    let (enc, enc_sha, dec, dec_sha) = match size {
        "tiny" => (
            12_937_772,
            "d24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434",
            89_855_401,
            "d2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925",
        ),
        "small" => (
            112_442_483,
            "4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9",
            262_226_114,
            "acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee",
        ),
        _ => (
            29_120_534,
            "0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11",
            130_672_026,
            "9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d",
        ),
    };
    let file = |name: String, size_bytes: u64, sha: Option<&'static str>| WhisperFile {
        url: format!("{WHISPER_REPO}{size}/resolve/main/{name}"),
        name,
        size: size_bytes,
        sha256: sha,
    };
    vec![
        file(format!("{size}-encoder.int8.onnx"), enc, Some(enc_sha)),
        file(format!("{size}-decoder.int8.onnx"), dec, Some(dec_sha)),
        file(format!("{size}-tokens.txt"), 816_730, None),
    ]
}

/// Where a size's files live under the app's models directory.
pub fn whisper_dir(models_dir: &Path, size: &str) -> PathBuf {
    models_dir.join(format!("sherpa-whisper-{}", whisper_size(size)))
}

/// All three files present at their exact size.
pub fn whisper_installed(models_dir: &Path, size: &str) -> bool {
    let dir = whisper_dir(models_dir, size);
    whisper_files(size).iter().all(|f| {
        fs::metadata(dir.join(&f.name))
            .map(|m| m.len() == f.size)
            .unwrap_or(false)
    })
}

/// sherpa's Whisper `language`: empty string means auto-detect.
pub fn whisper_language(lang: &str) -> String {
    if lang == "auto" {
        String::new()
    } else {
        lang.to_string()
    }
}

/// Unpack a `.tar.bz2` into `dest`, hoisting a single top-level folder (the
/// layout of the sherpa voice archives), like desktop's `tar --strip-components=1`.
/// Entries that would escape `dest` are refused.
pub fn extract_tar_bz2(archive: &Path, dest: &Path) -> Result<(), String> {
    fs::create_dir_all(dest).map_err(|e| e.to_string())?;
    let file = fs::File::open(archive).map_err(|e| format!("open archive: {e}"))?;
    let mut tar = tar::Archive::new(bzip2::read::BzDecoder::new(file));
    for entry in tar.entries().map_err(|e| format!("read archive: {e}"))? {
        let mut entry = entry.map_err(|e| format!("read archive: {e}"))?;
        let path = entry.path().map_err(|e| e.to_string())?.into_owned();
        if path.components().any(|c| {
            matches!(
                c,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        }) {
            return Err(format!("unsafe path in archive: {}", path.display()));
        }
        if !entry.unpack_in(dest).map_err(|e| format!("unpack: {e}"))? {
            return Err(format!("unsafe path in archive: {}", path.display()));
        }
    }
    let kids: Vec<_> = fs::read_dir(dest)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|e| e.path() != archive)
        .collect();
    if kids.len() == 1 && kids[0].path().is_dir() {
        let inner = kids[0].path();
        for e in fs::read_dir(&inner).map_err(|e| e.to_string())? {
            let e = e.map_err(|e| e.to_string())?;
            fs::rename(e.path(), dest.join(e.file_name())).map_err(|e| e.to_string())?;
        }
        fs::remove_dir_all(inner).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(target_os = "android")]
pub use engine::{synthesize, transcribe_wav};

#[cfg(target_os = "android")]
mod engine {
    use parking_lot::Mutex;
    use sherpa_onnx::{
        GenerationConfig, OfflineRecognizer, OfflineRecognizerConfig, OfflineTts, OfflineTtsConfig,
        Wave,
    };
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    const THREADS: i32 = 4;

    /// Loading takes ~1 s; keep the last recognizer / voice warm.
    static RECOGNIZER: Mutex<Option<(String, OfflineRecognizer)>> = Mutex::new(None);
    static TTS: Mutex<Option<(String, OfflineTts)>> = Mutex::new(None);

    fn s(p: &Path) -> Option<String> {
        Some(p.to_string_lossy().into_owned())
    }

    /// Transcribe a WAV file (any sample rate; sherpa resamples).
    pub fn transcribe_wav(
        models_dir: &Path,
        size: &str,
        language: &str,
        wav: &Path,
    ) -> Result<String, String> {
        let size = super::whisper_size(size);
        let dir = super::whisper_dir(models_dir, size);
        let lang = super::whisper_language(language);
        let key = format!("{}|{lang}", dir.display());
        let mut slot = RECOGNIZER.lock();
        if slot.as_ref().is_none_or(|(k, _)| k != &key) {
            *slot = None; // free the old model before loading the next
            let mut config = OfflineRecognizerConfig::default();
            let w = &mut config.model_config.whisper;
            w.encoder = s(&dir.join(format!("{size}-encoder.int8.onnx")));
            w.decoder = s(&dir.join(format!("{size}-decoder.int8.onnx")));
            w.language = Some(lang.clone());
            w.task = Some("transcribe".into());
            config.model_config.tokens = s(&dir.join(format!("{size}-tokens.txt")));
            config.model_config.num_threads = THREADS;
            config.model_config.provider = Some("cpu".into());
            let rec =
                OfflineRecognizer::create(&config).ok_or("Could not load the dictation model")?;
            *slot = Some((key, rec));
        }
        let rec = &slot.as_ref().expect("recognizer loaded").1;
        let wave = Wave::read(&wav.to_string_lossy()).ok_or("Could not read the recording")?;
        let stream = rec.create_stream();
        stream.accept_waveform(wave.sample_rate(), wave.samples());
        rec.decode(&stream);
        Ok(stream.get_result().map(|r| r.text).unwrap_or_default())
    }

    /// Synthesize `text` with an installed voice into `out_wav`.
    /// Mirrors the desktop sidecar arguments in `tts::build_synth_args`.
    #[allow(clippy::too_many_arguments)]
    pub fn synthesize(
        voice: &crate::tts::TtsVoice,
        dir: &Path,
        shared_lexicon: Option<&Path>,
        speaker: u32,
        speed: f32,
        text: &str,
        out_wav: &Path,
        cancel: Arc<AtomicBool>,
    ) -> Result<(), String> {
        let mut slot = TTS.lock();
        if slot.as_ref().is_none_or(|(id, _)| id != &voice.id) {
            *slot = None;
            let mut config = OfflineTtsConfig::default();
            let m = &mut config.model;
            match voice.family.as_str() {
                "kokoro" => {
                    m.kokoro.model = s(&dir.join(&voice.model_file));
                    m.kokoro.voices = voice.voices_file.as_ref().and_then(|v| s(&dir.join(v)));
                    m.kokoro.tokens = s(&dir.join(&voice.tokens_file));
                    if !voice.lexicon_files.is_empty() {
                        m.kokoro.lexicon = Some(
                            voice
                                .lexicon_files
                                .iter()
                                .map(|f| dir.join(f).display().to_string())
                                .collect::<Vec<_>>()
                                .join(","),
                        );
                    }
                }
                "vits" => {
                    m.vits.model = s(&dir.join(&voice.model_file));
                    m.vits.tokens = s(&dir.join(&voice.tokens_file));
                    if voice.needs_shared_lexicon {
                        let lex = shared_lexicon
                            .filter(|p| p.is_file())
                            .ok_or("Shared lexicon missing — download a Piper voice again")?;
                        m.vits.lexicon = s(lex);
                    }
                }
                other => return Err(format!("Unsupported TTS family: {other}")),
            }
            m.num_threads = THREADS;
            m.provider = Some("cpu".into());
            let tts = OfflineTts::create(&config).ok_or("Could not load the voice")?;
            *slot = Some((voice.id.clone(), tts));
        }
        let tts = &slot.as_ref().expect("voice loaded").1;
        let gen = GenerationConfig {
            sid: speaker as i32,
            speed: speed.clamp(0.5, 2.0),
            ..GenerationConfig::default()
        };
        let watch = cancel.clone();
        let audio = tts
            .generate_with_config(
                text,
                &gen,
                Some(move |_: &[f32], _: f32| !watch.load(Ordering::SeqCst)),
            )
            .ok_or("Speech synthesis failed")?;
        if cancel.load(Ordering::SeqCst) {
            return Err("cancelled".into());
        }
        if audio.samples().is_empty() || !audio.save(&out_wav.to_string_lossy()) {
            return Err("Speech synthesis produced no audio".into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fmn-sherpa-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn make_archive(path: &Path, entries: &[(&str, &[u8])]) {
        let file = fs::File::create(path).unwrap();
        let bz = bzip2::write::BzEncoder::new(file, bzip2::Compression::fast());
        let mut b = tar::Builder::new(bz);
        for (name, data) in entries {
            let mut h = tar::Header::new_gnu();
            h.set_size(data.len() as u64);
            h.set_mode(0o644);
            h.set_cksum();
            b.append_data(&mut h, name, *data).unwrap();
        }
        b.into_inner().unwrap().finish().unwrap().flush().unwrap();
    }

    #[test]
    fn whisper_catalog_is_consistent() {
        for size in ["tiny", "base", "small"] {
            let files = whisper_files(size);
            assert_eq!(files.len(), 3);
            for f in &files {
                assert!(f.name.starts_with(size), "{}", f.name);
                assert!(f.url.ends_with(&f.name) && f.url.contains(&format!("whisper-{size}/")));
                if let Some(sha) = f.sha256 {
                    assert_eq!(sha.len(), 64);
                }
            }
            assert!(files[0].sha256.is_some() && files[1].sha256.is_some());
        }
        assert_eq!(whisper_size("medium"), "base", "unknown → Android default");
        assert_eq!(whisper_language("auto"), "");
        assert_eq!(whisper_language("it"), "it");
    }

    #[test]
    fn whisper_installed_needs_every_file_at_exact_size() {
        let models = tmp("models");
        assert!(!whisper_installed(&models, "tiny"));
        let dir = whisper_dir(&models, "tiny");
        fs::create_dir_all(&dir).unwrap();
        for f in whisper_files("tiny") {
            fs::File::create(dir.join(&f.name))
                .unwrap()
                .set_len(f.size)
                .unwrap();
        }
        assert!(whisper_installed(&models, "tiny"));
        fs::File::create(dir.join("tiny-tokens.txt"))
            .unwrap()
            .set_len(10)
            .unwrap();
        assert!(!whisper_installed(&models, "tiny"), "truncated file");
        let _ = fs::remove_dir_all(models);
    }

    #[test]
    fn extracts_and_hoists_single_top_folder() {
        let d = tmp("hoist");
        let archive = d.join("voice.tar.bz2");
        make_archive(
            &archive,
            &[
                ("vits-x/model.onnx", b"m"),
                ("vits-x/tokens.txt", b"t"),
                ("vits-x/espeak/a", b"a"),
            ],
        );
        let dest = d.join("out");
        extract_tar_bz2(&archive, &dest).unwrap();
        assert_eq!(fs::read(dest.join("model.onnx")).unwrap(), b"m");
        assert_eq!(fs::read(dest.join("tokens.txt")).unwrap(), b"t");
        assert!(dest.join("espeak/a").is_file());
        assert!(!dest.join("vits-x").exists());
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn flat_archive_stays_flat_and_archive_inside_dest_is_ignored() {
        let d = tmp("flat");
        let archive = d.join("v.tar.bz2");
        make_archive(&archive, &[("model.onnx", b"m"), ("tokens.txt", b"t")]);
        extract_tar_bz2(&archive, &d).unwrap();
        assert!(d.join("model.onnx").is_file() && d.join("tokens.txt").is_file());
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn refuses_paths_escaping_dest() {
        let d = tmp("evil");
        let archive = d.join("evil.tar.bz2");
        // tar::Builder refuses `..` itself, so write the raw name.
        let file = fs::File::create(&archive).unwrap();
        let bz = bzip2::write::BzEncoder::new(file, bzip2::Compression::fast());
        let mut b = tar::Builder::new(bz);
        let mut h = tar::Header::new_gnu();
        h.as_gnu_mut().unwrap().name[..12].copy_from_slice(b"../escape.tx");
        h.set_size(1);
        h.set_mode(0o644);
        h.set_cksum();
        b.append(&h, &b"x"[..]).unwrap();
        b.into_inner().unwrap().finish().unwrap();
        let err = extract_tar_bz2(&archive, &d.join("out")).unwrap_err();
        assert!(err.contains("unsafe path"), "{err}");
        assert!(!d.join("escape.tx").exists());
        let _ = fs::remove_dir_all(d);
    }
}
