//! Assist on Android: the phone tier from ADR-0013 (#148).
//!
//! llama.cpp runs in-process (`llama-cpp-2`), there is no `llama-server` on a
//! phone. Benchmarks showed prompt processing (21–62 tok/s) is the
//! bottleneck, so prompts are fitted to a small budget and only small models
//! are offered. The model unloads when the app goes to the background
//! (`assist_unload`) and after a few idle minutes.
//!
//! The tier rules are plain functions, unit-tested on the host; the engine
//! only builds for Android.

/// Largest GGUF offered on a phone (Qwen3.5 2B Q4_K_M is ~1.3 GB).
pub const PHONE_MAX_MODEL_BYTES: u64 = 1_600_000_000;
/// Context window on a phone.
pub const PHONE_CTX: u32 = 2048;
/// Prompt tokens to aim for: ~10 s to the first token on a mid-range phone.
pub const PHONE_PROMPT_BUDGET: usize = 512;
/// Reply cap on a phone.
pub const PHONE_MAX_TOKENS: u32 = 256;

/// Whether a model of this size is offered on a phone.
pub fn in_phone_tier(size_bytes: Option<u64>) -> bool {
    size_bytes.is_some_and(|b| b > 0 && b <= PHONE_MAX_MODEL_BYTES)
}

/// Largest model offered below 6 GB of RAM (Qwen3.5 0.8B and similar).
pub const PHONE_SMALL_MODEL_BYTES: u64 = 800_000_000;

/// ADR-0013: 0.8B everywhere; 2B only on phones with at least 6 GB (#186).
pub fn phone_model_allowed(size_bytes: Option<u64>, ram_gb: Option<u32>) -> bool {
    if !in_phone_tier(size_bytes) {
        return false;
    }
    size_bytes.is_some_and(|b| b <= PHONE_SMALL_MODEL_BYTES) || ram_gb.is_some_and(|g| g >= 6)
}

/// Which messages to keep so the prompt fits the phone budget: the pinned
/// head (system prompt) and the newest message always stay, older turns go
/// first. Returns (kept indices, whether anything was dropped).
pub fn fit_phone_prompt(counts: &[usize], pinned_head: usize, reply: u32) -> (Vec<usize>, bool) {
    let reply = reply.min(PHONE_MAX_TOKENS) as usize;
    crate::context_fit::fit(
        counts,
        pinned_head,
        PHONE_PROMPT_BUDGET + reply + crate::context_fit::MARGIN,
        reply,
    )
}

/// Reasoning models (Qwen3.x) would spend the reply budget on a hidden
/// "thinking" block; desktop turns it off with `chat_template_kwargs`, which
/// the in-process API lacks, so prefill an empty think block instead.
pub fn prefill_no_think(prompt: String, template: &str) -> String {
    let thinks = template.contains("<think>") || template.contains("enable_thinking");
    if !thinks || prompt.trim_end().ends_with("</think>") {
        return prompt;
    }
    format!("{prompt}<think>\n\n</think>\n\n")
}

#[cfg(target_os = "android")]
pub use engine::{chat, unload};

#[cfg(target_os = "android")]
mod engine {
    use llama_cpp_2::context::params::LlamaContextParams;
    use llama_cpp_2::llama_backend::LlamaBackend;
    use llama_cpp_2::llama_batch::LlamaBatch;
    use llama_cpp_2::model::params::LlamaModelParams;
    use llama_cpp_2::model::{LlamaChatMessage, LlamaModel};
    use llama_cpp_2::sampling::LlamaSampler;
    use parking_lot::Mutex;
    use std::num::NonZeroU32;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::OnceLock;
    use std::time::{Duration, Instant};

    const THREADS: i32 = 4;
    const IDLE_UNLOAD: Duration = Duration::from_secs(5 * 60);

    struct Loaded {
        path: PathBuf,
        model: LlamaModel,
        last_used: Instant,
    }

    static BACKEND: OnceLock<Result<LlamaBackend, String>> = OnceLock::new();
    static MODEL: Mutex<Option<Loaded>> = Mutex::new(None);
    static IDLE_WATCHER: AtomicBool = AtomicBool::new(false);

    pub struct ChatOutcome {
        pub text: String,
        pub cancelled: bool,
        pub trimmed: bool,
    }

    fn backend() -> Result<&'static LlamaBackend, String> {
        BACKEND
            .get_or_init(|| {
                let mut b = LlamaBackend::init().map_err(|e| e.to_string())?;
                b.void_logs();
                Ok(b)
            })
            .as_ref()
            .map_err(Clone::clone)
    }

    /// Free the model's RAM (app backgrounded, idle, model change).
    pub fn unload() {
        *MODEL.lock() = None;
    }

    fn start_idle_watcher() {
        if IDLE_WATCHER.swap(true, Ordering::SeqCst) {
            return;
        }
        std::thread::spawn(|| loop {
            std::thread::sleep(Duration::from_secs(30));
            let mut slot = MODEL.lock();
            if slot
                .as_ref()
                .is_some_and(|l| l.last_used.elapsed() > IDLE_UNLOAD)
            {
                *slot = None;
            }
        });
    }

    /// One Assist turn, streamed through `on_token`. `cancel` is checked
    /// between tokens; the partial text is returned when it fires.
    pub fn chat(
        model_path: &Path,
        messages: &[(String, String)],
        max_tokens: u32,
        cancel: &AtomicBool,
        mut on_token: impl FnMut(&str),
    ) -> Result<ChatOutcome, String> {
        let backend = backend()?;
        let mut slot = MODEL.lock();
        if slot.as_ref().is_none_or(|l| l.path != model_path) {
            *slot = None;
            let model =
                LlamaModel::load_from_file(backend, model_path, &LlamaModelParams::default())
                    .map_err(|e| format!("Could not load the Assist model: {e}"))?;
            *slot = Some(Loaded {
                path: model_path.to_path_buf(),
                model,
                last_used: Instant::now(),
            });
            start_idle_watcher();
        }
        let loaded = slot.as_mut().expect("model loaded");
        loaded.last_used = Instant::now();
        let model = &loaded.model;
        let vocab = model.vocab();

        // Fit the conversation to the phone prompt budget.
        let counts: Vec<usize> = messages
            .iter()
            .map(|(_, c)| vocab.tokenize(c.as_bytes(), false, false).len())
            .collect();
        let pinned = usize::from(messages.first().is_some_and(|(r, _)| r == "system"));
        let (keep, trimmed) = super::fit_phone_prompt(&counts, pinned, max_tokens);
        let max_tokens = max_tokens.min(super::PHONE_MAX_TOKENS) as usize;

        let tmpl = model
            .chat_template(None)
            .map_err(|e| format!("The Assist model has no chat template: {e}"))?;
        let chat: Vec<LlamaChatMessage> = keep
            .iter()
            .map(|&i| LlamaChatMessage::new(messages[i].0.clone(), messages[i].1.clone()))
            .collect::<Result<_, _>>()
            .map_err(|e| e.to_string())?;
        let prompt = model
            .apply_chat_template(&tmpl, &chat, true)
            .map_err(|e| format!("chat template: {e}"))?;
        let prompt = super::prefill_no_think(prompt, tmpl.to_str().unwrap_or(""));
        let tokens = vocab.tokenize(prompt.as_bytes(), true, true);

        let n_ctx = super::PHONE_CTX.max((tokens.len() + max_tokens + 8) as u32);
        let mut ctx = model
            .new_context(
                backend,
                LlamaContextParams::default()
                    .with_n_ctx(NonZeroU32::new(n_ctx))
                    .with_n_batch(n_ctx)
                    .with_n_threads(THREADS)
                    .with_n_threads_batch(THREADS),
            )
            .map_err(|e| format!("Could not start the Assist model: {e}"))?;

        let mut batch = LlamaBatch::new(n_ctx as usize, 1);
        let last = tokens.len().saturating_sub(1);
        for (i, t) in tokens.iter().enumerate() {
            batch
                .add(*t, i as i32, &[0], i == last)
                .map_err(|e| e.to_string())?;
        }
        ctx.decode(&mut batch).map_err(|e| format!("prompt: {e}"))?;

        let mut sampler = LlamaSampler::chain_simple([
            LlamaSampler::temp(0.7),
            LlamaSampler::dist(std::process::id()),
        ]);
        let mut out = String::new();
        let mut pending: Vec<u8> = Vec::new();
        let mut idx = batch.n_tokens() - 1;
        for pos in (tokens.len() as i32..).take(max_tokens) {
            if cancel.load(Ordering::SeqCst) {
                return Ok(ChatOutcome {
                    text: out,
                    cancelled: true,
                    trimmed,
                });
            }
            let token = sampler.sample(&ctx, idx);
            sampler.accept(token);
            if vocab.is_eog(token) {
                break;
            }
            // Pieces can split a UTF-8 character; emit only complete text.
            pending.extend(vocab.token_to_piece(token, false, None));
            let valid = match std::str::from_utf8(&pending) {
                Ok(s) => s.len(),
                Err(e) => e.valid_up_to(),
            };
            if valid > 0 {
                let piece = String::from_utf8_lossy(&pending[..valid]).into_owned();
                pending.drain(..valid);
                on_token(&piece);
                out.push_str(&piece);
            }
            batch.clear();
            batch
                .add(token, pos, &[0], true)
                .map_err(|e| e.to_string())?;
            ctx.decode(&mut batch).map_err(|e| format!("decode: {e}"))?;
            idx = 0;
        }
        Ok(ChatOutcome {
            text: out,
            cancelled: false,
            trimmed,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_b_needs_a_six_gb_phone() {
        let small = Some(532_517_120); // 0.8B
        let two_b = Some(1_300_000_000);
        assert!(phone_model_allowed(small, Some(3)), "0.8B everywhere");
        assert!(phone_model_allowed(small, None), "0.8B with unknown RAM");
        assert!(!phone_model_allowed(two_b, Some(4)), "2B hidden on 4 GB");
        assert!(phone_model_allowed(two_b, Some(6)), "2B on 6 GB");
        assert!(!phone_model_allowed(two_b, None), "2B needs known RAM");
        assert!(
            !phone_model_allowed(Some(2_700_000_000), Some(12)),
            "4B never"
        );
    }

    #[test]
    fn phone_tier_offers_only_small_models() {
        assert!(in_phone_tier(Some(532_517_120)), "0.8B");
        assert!(in_phone_tier(Some(1_300_000_000)), "2B");
        assert!(!in_phone_tier(Some(2_700_000_000)), "4B");
        assert!(!in_phone_tier(None), "unknown size");
        assert!(!in_phone_tier(Some(0)));
        for m in crate::model_catalog::models() {
            let small = m.id.contains("0.8B") || m.id.contains("-2B-");
            assert_eq!(in_phone_tier(Some(m.size_bytes)), small, "{}", m.id);
        }
        assert!(in_phone_tier(
            crate::model_catalog::find(crate::assist::DEFAULT_LLAMA_MODEL).map(|m| m.size_bytes)
        ));
    }

    #[test]
    fn prompt_fits_phone_budget_keeping_system_and_newest() {
        // system 100, five 150-token turns, newest 80.
        let counts = [100, 150, 150, 150, 150, 150, 80];
        let (keep, trimmed) = fit_phone_prompt(&counts, 1, 256);
        assert!(trimmed);
        assert_eq!(keep.first(), Some(&0), "system kept");
        assert_eq!(keep.last(), Some(&6), "newest kept");
        let used: usize = keep.iter().map(|&i| counts[i]).sum();
        assert!(used <= PHONE_PROMPT_BUDGET, "{used} tokens");
        // Kept turns are the newest ones, contiguous.
        assert!(
            keep.windows(2).skip(1).all(|w| w[1] == w[0] + 1),
            "{keep:?}"
        );

        let (keep, trimmed) = fit_phone_prompt(&[50, 60, 70], 1, 2048);
        assert_eq!(
            (keep, trimmed),
            (vec![0, 1, 2], false),
            "small chat untouched; reply capped"
        );
    }

    #[test]
    fn budget_and_reply_fit_the_phone_context() {
        let worst = PHONE_PROMPT_BUDGET + PHONE_MAX_TOKENS as usize + crate::context_fit::MARGIN;
        assert!(worst <= PHONE_CTX as usize, "{worst} > {PHONE_CTX}");
    }

    #[test]
    fn think_block_prefilled_only_for_thinking_templates() {
        let p = "<|im_start|>assistant\n".to_string();
        let qwen = "{%- if enable_thinking %}<think>{% endif %}";
        assert_eq!(
            prefill_no_think(p.clone(), qwen),
            format!("{p}<think>\n\n</think>\n\n")
        );
        assert_eq!(
            prefill_no_think(p.clone(), "{{ messages }}"),
            p,
            "plain template"
        );
        let done = format!("{p}<think>\n\n</think>\n\n");
        assert_eq!(
            prefill_no_think(done.clone(), qwen),
            done,
            "no double prefill"
        );
    }
}
