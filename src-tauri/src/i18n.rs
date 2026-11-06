//! Shared UI strings from repo-root `locales/*.json` (same catalogs as the webview).

use crate::github::get_ui_locale;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::OnceLock;

fn catalogs() -> &'static HashMap<&'static str, Value> {
    static CATALOGS: OnceLock<HashMap<&'static str, Value>> = OnceLock::new();
    CATALOGS.get_or_init(|| {
        let mut map = HashMap::new();
        let files: &[(&str, &str)] = &[
            ("en", include_str!("../../locales/en.json")),
            ("it", include_str!("../../locales/it.json")),
            ("es", include_str!("../../locales/es.json")),
            ("fr", include_str!("../../locales/fr.json")),
            ("de", include_str!("../../locales/de.json")),
            ("pt", include_str!("../../locales/pt.json")),
            ("nl", include_str!("../../locales/nl.json")),
            ("pl", include_str!("../../locales/pl.json")),
            ("ja", include_str!("../../locales/ja.json")),
            ("zh-Hans", include_str!("../../locales/zh-Hans.json")),
            ("ko", include_str!("../../locales/ko.json")),
            ("ar", include_str!("../../locales/ar.json")),
        ];
        for (code, raw) in files {
            if let Ok(v) = serde_json::from_str::<Value>(raw) {
                map.insert(*code, v);
            }
        }
        map
    })
}

fn lookup(root: &Value, key: &str) -> Option<String> {
    let mut cur = root;
    for part in key.split('.') {
        cur = cur.get(part)?;
    }
    cur.as_str().map(|s| s.to_string())
}

fn interpolate(template: &str, vars: &[(&str, &str)]) -> String {
    let mut out = template.to_string();
    for (k, v) in vars {
        out = out.replace(&format!("{{{{{k}}}}}"), v);
    }
    out
}

/// Translate a dotted key for the active UI locale (falls back to English, then the key).
pub fn t(key: &str) -> String {
    t_vars(key, &[])
}

pub fn t_vars(key: &str, vars: &[(&str, &str)]) -> String {
    let locale = get_ui_locale();
    let cats = catalogs();
    let template = cats
        .get(locale.as_str())
        .and_then(|c| lookup(c, key))
        .or_else(|| cats.get("en").and_then(|c| lookup(c, key)))
        .unwrap_or_else(|| key.to_string());
    interpolate(&template, vars)
}
