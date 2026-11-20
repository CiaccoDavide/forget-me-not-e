//! On-device AI benchmark (#146, ADR-0013). Prints one JSON object per run.
//!
//!   fmn-ai-bench llm <model.gguf> [--threads N] [--tokens N] [--ctx N]
//!   fmn-ai-bench asr <encoder.onnx> <decoder.onnx> <tokens.txt> <audio.wav> [--threads N] [--lang en]
//!
//! Both engines run in-process (linked libraries), the way the Android app
//! would use them — no llama-server / sherpa CLI sidecars.

#![allow(dead_code)] // some helpers are unused in the size-measurement builds

use serde_json::json;
use std::time::Instant;

fn flag(args: &[String], name: &str, default: i64) -> i64 {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

fn flag_str<'a>(args: &'a [String], name: &str, default: &'a str) -> &'a str {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .map(String::as_str)
        .unwrap_or(default)
}

/// Peak resident memory of this process in MB (Linux/Android `VmHWM`).
fn peak_rss_mb() -> Option<f64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let kb: f64 = status
        .lines()
        .find(|l| l.starts_with("VmHWM:"))?
        .split_whitespace()
        .nth(1)?
        .parse()
        .ok()?;
    Some((kb / 1024.0 * 10.0).round() / 10.0)
}

fn ms(t: Instant) -> f64 {
    (t.elapsed().as_secs_f64() * 10_000.0).round() / 10.0
}

fn default_threads() -> i64 {
    // Big cores only is usually fastest on phones; 4 is a sane default.
    std::thread::available_parallelism()
        .map(|n| n.get().min(4) as i64)
        .unwrap_or(4)
}

/// A realistic Assist turn: system prompt + a vault snippet + a question.
const PROMPT: &str = "You are Assist, a helpful note-taking companion. Answer briefly.\n\n\
### Vault context (local notes)\n\
### Garden.md:3\n\
3| Tomatoes: water every second morning, more when above 30°C.\n\
4| Basil next to the tomatoes keeps aphids away.\n\
5| Fertilise every two weeks from June to August.\n\n\
### User question\n\
Summarise how I should look after my tomatoes this summer, as a short checklist.";

#[cfg(feature = "llm")]
fn llm(args: &[String]) -> Result<serde_json::Value, String> {
    use llama_cpp_2::context::params::LlamaContextParams;
    use llama_cpp_2::llama_backend::LlamaBackend;
    use llama_cpp_2::llama_batch::LlamaBatch;
    use llama_cpp_2::model::params::LlamaModelParams;
    use llama_cpp_2::model::{LlamaChatMessage, LlamaModel};
    use llama_cpp_2::sampling::LlamaSampler;
    use std::num::NonZeroU32;

    let path = args.get(2).ok_or("usage: llm <model.gguf>")?;
    let threads = flag(args, "--threads", default_threads()) as i32;
    let n_gen = flag(args, "--tokens", 64) as usize;
    let n_ctx = flag(args, "--ctx", 2048) as u32;

    let mut backend = LlamaBackend::init().map_err(|e| e.to_string())?;
    backend.void_logs();
    let t_load = Instant::now();
    let model = LlamaModel::load_from_file(&backend, path, &LlamaModelParams::default())
        .map_err(|e| format!("load: {e}"))?;
    let ctx_params = LlamaContextParams::default()
        .with_n_ctx(NonZeroU32::new(n_ctx))
        .with_n_batch(n_ctx)
        .with_n_threads(threads)
        .with_n_threads_batch(threads);
    let mut ctx = model
        .new_context(&backend, ctx_params)
        .map_err(|e| format!("context: {e}"))?;
    let load_ms = ms(t_load);

    let prompt = match model.chat_template(None) {
        Ok(tmpl) => {
            let msg = LlamaChatMessage::new("user".into(), PROMPT.into()).map_err(|e| e.to_string())?;
            model
                .apply_chat_template(&tmpl, &[msg], true)
                .unwrap_or_else(|_| PROMPT.to_string())
        }
        Err(_) => PROMPT.to_string(),
    };
    let vocab = model.vocab();
    let tokens = vocab.tokenize(prompt.as_bytes(), true, true);
    let n_prompt = tokens.len();

    let mut batch = LlamaBatch::new(n_ctx as usize, 1);
    for (i, t) in tokens.iter().enumerate() {
        batch
            .add(*t, i as i32, &[0], i == n_prompt - 1)
            .map_err(|e| e.to_string())?;
    }
    let mut sampler = LlamaSampler::greedy();

    let t_prompt = Instant::now();
    ctx.decode(&mut batch).map_err(|e| format!("prompt decode: {e}"))?;
    let mut token = sampler.sample(&ctx, batch.n_tokens() - 1);
    sampler.accept(token);
    let ttft_ms = ms(t_prompt);

    let mut out = Vec::new();
    let t_gen = Instant::now();
    let mut generated = 0usize;
    let mut pos = n_prompt as i32;
    while generated < n_gen && !vocab.is_eog(token) {
        out.extend(vocab.token_to_piece(token, false, None));
        batch.clear();
        batch.add(token, pos, &[0], true).map_err(|e| e.to_string())?;
        ctx.decode(&mut batch).map_err(|e| format!("decode: {e}"))?;
        token = sampler.sample(&ctx, 0);
        sampler.accept(token);
        pos += 1;
        generated += 1;
    }
    let gen_s = t_gen.elapsed().as_secs_f64();

    Ok(json!({
        "engine": "llama.cpp",
        "model": std::path::Path::new(path).file_name().map(|f| f.to_string_lossy().to_string()),
        "threads": threads,
        "load_ms": load_ms,
        "prompt_tokens": n_prompt,
        "prompt_tok_s": (n_prompt as f64 / (ttft_ms / 1000.0) * 10.0).round() / 10.0,
        "ttft_ms": ttft_ms,
        "gen_tokens": generated,
        "gen_tok_s": if gen_s > 0.0 { (generated as f64 / gen_s * 10.0).round() / 10.0 } else { 0.0 },
        "peak_rss_mb": peak_rss_mb(),
        "sample": String::from_utf8_lossy(&out).chars().take(160).collect::<String>(),
    }))
}

#[cfg(feature = "asr")]
fn asr(args: &[String]) -> Result<serde_json::Value, String> {
    use sherpa_onnx::{OfflineRecognizer, OfflineRecognizerConfig, Wave};

    let (Some(enc), Some(dec), Some(tok), Some(wav)) =
        (args.get(2), args.get(3), args.get(4), args.get(5))
    else {
        return Err("usage: asr <encoder> <decoder> <tokens> <wav>".into());
    };
    let threads = flag(args, "--threads", default_threads()) as i32;
    let lang = flag_str(args, "--lang", "en");

    let mut config = OfflineRecognizerConfig::default();
    config.model_config.whisper.encoder = Some(enc.clone());
    config.model_config.whisper.decoder = Some(dec.clone());
    config.model_config.whisper.language = Some(lang.to_string());
    config.model_config.whisper.task = Some("transcribe".into());
    config.model_config.tokens = Some(tok.clone());
    config.model_config.num_threads = threads;
    config.model_config.provider = Some("cpu".into());

    let t_load = Instant::now();
    let recognizer = OfflineRecognizer::create(&config).ok_or("failed to create recognizer")?;
    let load_ms = ms(t_load);

    let wave = Wave::read(wav).ok_or("failed to read wav")?;
    let audio_s = wave.num_samples() as f64 / wave.sample_rate() as f64;
    let t_dec = Instant::now();
    let stream = recognizer.create_stream();
    stream.accept_waveform(wave.sample_rate(), wave.samples());
    recognizer.decode(&stream);
    let text = stream.get_result().map(|r| r.text).unwrap_or_default();
    let decode_ms = ms(t_dec);

    Ok(json!({
        "engine": "sherpa-onnx",
        "model": std::path::Path::new(enc).parent().and_then(|p| p.file_name()).map(|f| f.to_string_lossy().to_string()),
        "threads": threads,
        "load_ms": load_ms,
        "audio_s": (audio_s * 100.0).round() / 100.0,
        "decode_ms": decode_ms,
        "rtf": ((decode_ms / 1000.0) / audio_s * 1000.0).round() / 1000.0,
        "peak_rss_mb": peak_rss_mb(),
        "text": text.trim(),
    }))
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let result: Result<serde_json::Value, String> = match args.get(1).map(String::as_str) {
        #[cfg(feature = "llm")]
        Some("llm") => llm(&args),
        #[cfg(feature = "asr")]
        Some("asr") => asr(&args),
        Some("noop") => Ok(json!({ "engine": "none" })),
        _ => Err("usage: fmn-ai-bench <llm|asr|noop> …".into()),
    };
    match result {
        Ok(v) => println!("{v}"),
        Err(e) => {
            println!("{}", json!({ "error": e }));
            std::process::exit(1);
        }
    }
}
