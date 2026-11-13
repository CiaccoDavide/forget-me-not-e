//! Out-of-vocabulary word fallback for the English Piper voice.
//!
//! sherpa-onnx silently drops any word missing from the lexicon (names,
//! acronyms, jargon). Before synthesis we rewrite those words so they are
//! still heard: compounds are split into known parts, anything else is
//! spelled letter by letter.

use std::collections::HashSet;

/// Single-word lexicon keys, lowercased. Lines look like `word || phones`;
/// `#` lines are comments and multi-word keys are ignored.
pub fn parse_lexicon_words(text: &str) -> HashSet<String> {
    let mut out = HashSet::new();
    for line in text.lines() {
        if line.starts_with('#') {
            continue;
        }
        let Some((key, _)) = line.split_once("||") else {
            continue;
        };
        let key = key.trim();
        if !key.is_empty() && !key.contains(' ') {
            out.insert(key.to_lowercase());
        }
    }
    out
}

/// Greedy split into known parts (each at least 3 letters), or `None`.
fn split_compound(word: &str, known: &HashSet<String>) -> Option<Vec<String>> {
    let chars: Vec<char> = word.chars().collect();
    let n = chars.len();
    // best[i] = a split of chars[..i] into known parts
    let mut best: Vec<Option<Vec<String>>> = vec![None; n + 1];
    best[0] = Some(Vec::new());
    for i in 1..=n {
        for j in 0..i {
            if i - j < 3 {
                continue;
            }
            let Some(prev) = &best[j] else { continue };
            let part: String = chars[j..i].iter().collect();
            if known.contains(&part) {
                let mut next = prev.clone();
                next.push(part);
                // Prefer fewer parts.
                if best[i].as_ref().is_none_or(|b| next.len() < b.len()) {
                    best[i] = Some(next);
                }
            }
        }
    }
    best[n].clone().filter(|p| p.len() > 1)
}

fn spell(word: &str) -> String {
    word.chars()
        .filter(|c| c.is_ascii_alphabetic())
        .map(|c| c.to_ascii_lowercase().to_string())
        .collect::<Vec<_>>()
        .join(" ")
}

fn fix_word(word: &str, known: &HashSet<String>) -> String {
    let lower = word.to_lowercase();
    if known.contains(&lower) {
        return word.to_string();
    }
    // Possessives / contractions: try the stem.
    if let Some(stem) = lower
        .strip_suffix("'s")
        .or_else(|| lower.strip_suffix("\u{2019}s"))
    {
        if known.contains(stem) {
            return word.to_string();
        }
    }
    let plain: String = lower
        .chars()
        .filter(|c| *c != '\'' && *c != '\u{2019}')
        .collect();
    if known.contains(&plain) {
        return plain;
    }
    if plain.chars().count() >= 6 {
        if let Some(parts) = split_compound(&plain, known) {
            return parts.join(" ");
        }
    }
    let spelled = spell(&plain);
    if spelled.is_empty() {
        word.to_string()
    } else {
        spelled
    }
}

/// Rewrite words the lexicon does not know. Non-ASCII letters, digits and
/// punctuation pass through unchanged.
pub fn fix_oov(text: &str, known: &HashSet<String>) -> String {
    let mut out = String::with_capacity(text.len());
    let mut word = String::new();
    let flush = |word: &mut String, out: &mut String| {
        if !word.is_empty() {
            out.push_str(&fix_word(word, known));
            word.clear();
        }
    };
    let chars: Vec<char> = text.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        let apostrophe = (c == '\'' || c == '\u{2019}')
            && !word.is_empty()
            && chars.get(i + 1).is_some_and(|n| n.is_ascii_alphabetic());
        if c.is_ascii_alphabetic() || apostrophe {
            word.push(c);
        } else {
            flush(&mut word, &mut out);
            out.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn known() -> HashSet<String> {
        parse_lexicon_words(
            "# c\nthe || x\nsee || x\nnow || x\ncat || x\nsun || x\nflower || x\nat & t || x\nz || x\n",
        )
    }

    #[test]
    fn parses_single_words_only() {
        let k = known();
        assert!(k.contains("cat") && k.contains("the"));
        assert!(!k.contains("at & t") && !k.contains("#"));
    }

    #[test]
    fn known_words_untouched() {
        assert_eq!(fix_oov("The cat, 2026!", &known()), "The cat, 2026!");
    }

    #[test]
    fn unknown_word_is_spelled() {
        assert_eq!(fix_oov("see Zorb now", &known()), "see z o r b now");
    }

    #[test]
    fn compound_is_split() {
        assert_eq!(fix_oov("sunflower", &known()), "sun flower");
    }

    #[test]
    fn possessive_of_known_word_kept() {
        assert_eq!(fix_oov("cat's", &known()), "cat's");
    }

    #[test]
    fn non_ascii_passes_through() {
        assert_eq!(fix_oov("café cat", &known()), "c a fé cat");
    }
}
