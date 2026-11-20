//! Keep Assist chats inside the model's context window (#75).
//!
//! The system prompt (instructions + note memory + profile) and the newest
//! message are pinned; the oldest turns are dropped until the prompt fits
//! `ctx - reply - margin` tokens. Token counts come from the engine's
//! tokenizer when available (llama-server `/tokenize`), else an estimate.

/// Tokens kept free for chat-template overhead per message and safety.
const PER_MESSAGE_OVERHEAD: usize = 8;
pub(crate) const MARGIN: usize = 64;

/// Rough token estimate for engines without a tokenizer endpoint.
pub fn estimate_tokens(text: &str) -> usize {
    text.chars().count().div_ceil(4)
}

/// Indices of messages to keep (in order) and whether anything was dropped.
///
/// `counts[i]` is the token count of `messages[i]`; `pinned_head` messages at
/// the start (system prompt) and the last message are always kept.
pub fn fit(counts: &[usize], pinned_head: usize, ctx: usize, reply: usize) -> (Vec<usize>, bool) {
    let n = counts.len();
    if n == 0 {
        return (Vec::new(), false);
    }
    let budget = ctx.saturating_sub(reply).saturating_sub(MARGIN);
    let cost = |i: usize| counts[i] + PER_MESSAGE_OVERHEAD;
    let head = pinned_head.min(n - 1);
    let mut used: usize = (0..head).map(cost).sum::<usize>() + cost(n - 1);
    // Walk back from the newest message, keeping turns while they fit.
    let mut keep_tail = vec![n - 1];
    let mut dropped = false;
    for i in (head..n - 1).rev() {
        if !dropped && used + cost(i) <= budget {
            used += cost(i);
            keep_tail.push(i);
        } else {
            dropped = true;
        }
    }
    keep_tail.reverse();
    let mut keep: Vec<usize> = (0..head).collect();
    keep.extend(keep_tail);
    (keep, dropped)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn everything_fits() {
        let (keep, trimmed) = fit(&[50, 10, 10, 10], 1, 4096, 512);
        assert_eq!(keep, vec![0, 1, 2, 3]);
        assert!(!trimmed);
    }

    #[test]
    fn drops_oldest_turns_and_keeps_system_and_latest() {
        // system 100, five 400-token turns, budget 1024-200-64 = 760
        let counts = [100, 400, 400, 400, 400, 50];
        let (keep, trimmed) = fit(&counts, 1, 1024, 200);
        assert!(trimmed);
        assert_eq!(keep.first(), Some(&0), "system kept");
        assert_eq!(keep.last(), Some(&5), "latest kept");
        assert_eq!(keep, vec![0, 4, 5], "newest turns that fit, oldest dropped");
    }

    #[test]
    fn keeps_contiguous_recent_history() {
        // A small old message after a big one must not be resurrected.
        let counts = [10, 5, 900, 20, 30];
        let (keep, trimmed) = fit(&counts, 1, 600, 100);
        assert!(trimmed);
        assert_eq!(keep, vec![0, 3, 4]);
    }

    #[test]
    fn latest_message_is_kept_even_when_too_big() {
        let (keep, trimmed) = fit(&[10, 50, 5000], 1, 1024, 256);
        assert_eq!(keep, vec![0, 2]);
        assert!(trimmed);
    }

    #[test]
    fn estimate_is_about_four_chars_per_token() {
        assert_eq!(estimate_tokens(""), 0);
        assert_eq!(estimate_tokens("abcd"), 1);
        assert_eq!(estimate_tokens("abcde"), 2);
    }
}
