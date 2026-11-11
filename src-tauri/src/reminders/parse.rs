use chrono::{Datelike, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DueUrgency {
    Overdue,
    Soon,
    Later,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RecurrenceUnit {
    Day,
    Week,
    Month,
    Year,
}

/// Mirrors `src/tasks/types.ts` RecurrenceRule (#115).
#[derive(Debug, Clone, PartialEq, Eq)]
struct Recurrence {
    unit: RecurrenceUnit,
    interval: u32,
    /// Mon=0 … Sun=6 (chrono `num_days_from_monday`).
    weekdays: Vec<u32>,
}

#[derive(Debug, Clone)]
pub struct TaskHit {
    pub line_index: usize,
    pub label: String,
    pub due_iso: String,
    pub note_path: String,
    pub urgency: DueUrgency,
}

/// GFM task lines with `@due(… every:…)` — mirrors `src/tasks/parse.ts` (#115).
pub fn parse_due_tasks(markdown: &str, note_path: &str) -> Vec<TaskHit> {
    let mut out = Vec::new();
    let now = Local::now();

    for (line_index, line) in markdown.lines().enumerate() {
        let Some((checked, text)) = match_task_line(line) else {
            continue;
        };
        if checked {
            continue;
        }
        let Some((raw_due, recurrence)) = extract_due(text) else {
            continue;
        };
        let Some(due_iso) = effective_due_iso(&raw_due, recurrence, now) else {
            continue;
        };
        let Some(deadline) = due_deadline_local(&due_iso) else {
            continue;
        };
        let urgency = due_urgency_at(deadline, now);
        if !matches!(urgency, DueUrgency::Overdue | DueUrgency::Soon) {
            continue;
        }
        out.push(TaskHit {
            line_index,
            label: strip_due(text),
            due_iso,
            note_path: note_path.to_string(),
            urgency,
        });
    }
    out
}

fn match_task_line(line: &str) -> Option<(bool, &str)> {
    let rest = line.trim_start();
    let bytes = rest.as_bytes();
    if bytes.is_empty() {
        return None;
    }
    let bullet = bytes[0];
    if bullet != b'-' && bullet != b'*' && bullet != b'+' {
        return None;
    }
    let after_bullet = rest[1..].trim_start();
    if after_bullet.len() < 3 || !after_bullet.starts_with('[') {
        return None;
    }
    let mark = after_bullet.as_bytes().get(1).copied()?;
    if after_bullet.as_bytes().get(2).copied()? != b']' {
        return None;
    }
    let checked = mark == b'x' || mark == b'X';
    if mark != b' ' && !checked {
        return None;
    }
    let text = after_bullet[3..].trim_start();
    Some((checked, text))
}

fn weekday_token(tok: &str) -> Option<u32> {
    match tok {
        "mon" => Some(0),
        "tue" => Some(1),
        "wed" => Some(2),
        "thu" => Some(3),
        "fri" => Some(4),
        "sat" => Some(5),
        "sun" => Some(6),
        _ => None,
    }
}

fn parse_recurrence_token(token: &str) -> Option<Recurrence> {
    let token = token.trim().to_ascii_lowercase();
    if token.is_empty() {
        return None;
    }
    if token == "weekday" {
        return Some(Recurrence {
            unit: RecurrenceUnit::Week,
            interval: 1,
            weekdays: vec![0, 1, 2, 3, 4],
        });
    }
    if token.contains(',') {
        let mut days = Vec::new();
        for part in token.split(',') {
            let d = weekday_token(part.trim())?;
            if !days.contains(&d) {
                days.push(d);
            }
        }
        days.sort_unstable();
        if days.is_empty() {
            return None;
        }
        return Some(Recurrence {
            unit: RecurrenceUnit::Week,
            interval: 1,
            weekdays: days,
        });
    }
    if let Some(d) = weekday_token(&token) {
        return Some(Recurrence {
            unit: RecurrenceUnit::Week,
            interval: 1,
            weekdays: vec![d],
        });
    }
    // Optional interval + unit
    let idx = token.find(|c: char| c.is_ascii_alphabetic())?;
    let (num, unit_str) = (&token[..idx], &token[idx..]);
    let interval = if num.is_empty() {
        1
    } else {
        num.parse::<u32>().ok().filter(|n| *n >= 1 && *n <= 366)?
    };
    let unit = match unit_str {
        "day" => RecurrenceUnit::Day,
        "week" => RecurrenceUnit::Week,
        "month" => RecurrenceUnit::Month,
        "year" => RecurrenceUnit::Year,
        _ => return None,
    };
    Some(Recurrence {
        unit,
        interval,
        weekdays: Vec::new(),
    })
}

/// Only `@due(...)` drives after-Quit reminders. `@waiting` / `@defer` are UI-only.
fn extract_due(text: &str) -> Option<(String, Option<Recurrence>)> {
    let lower = text.to_ascii_lowercase();
    let idx = lower.find("@due(")?;
    let after = &text[idx + 5..];
    let end = after.find(')')?;
    let raw = after[..end].trim().replace('T', " ");
    let parts: Vec<&str> = raw.split_whitespace().collect();
    if parts.is_empty() {
        return None;
    }
    let date_part = parts[0];
    let mut time_part: Option<&str> = None;
    let mut recurrence: Option<Recurrence> = None;
    for part in parts.iter().skip(1) {
        let lower_part = part.to_ascii_lowercase();
        if let Some(rest) = lower_part.strip_prefix("every:") {
            recurrence = parse_recurrence_token(rest);
        } else if part.contains(':') && time_part.is_none() {
            time_part = Some(part);
        }
    }

    let due_iso = if let Some(t) = time_part {
        format!("{date_part} {t}")
    } else {
        date_part.to_string()
    };

    if time_part.is_some() {
        NaiveDateTime::parse_from_str(&due_iso, "%Y-%m-%d %H:%M").ok()?;
    } else {
        NaiveDate::parse_from_str(&due_iso, "%Y-%m-%d").ok()?;
    }
    Some((due_iso, recurrence))
}

fn add_months_clamped(naive: NaiveDateTime, months: i32) -> Option<NaiveDateTime> {
    let mut y = naive.year();
    let mut m = naive.month() as i32 + months;
    while m > 12 {
        m -= 12;
        y += 1;
    }
    while m < 1 {
        m += 12;
        y -= 1;
    }
    let day = naive.day();
    let last = last_day_of_month(y, m as u32);
    let d = day.min(last);
    Some(NaiveDate::from_ymd_opt(y, m as u32, d)?.and_time(naive.time()))
}

fn add_years_clamped(naive: NaiveDateTime, years: i32) -> Option<NaiveDateTime> {
    let y = naive.year() + years;
    let m = naive.month();
    let day = naive.day();
    let last = last_day_of_month(y, m);
    let d = day.min(last);
    Some(NaiveDate::from_ymd_opt(y, m, d)?.and_time(naive.time()))
}

fn next_matching_weekday(after: NaiveDateTime, weekdays: &[u32]) -> Option<NaiveDateTime> {
    if weekdays.is_empty() {
        return None;
    }
    let mut cursor = after + Duration::days(1);
    for _ in 0..14 {
        let wd = cursor.weekday().num_days_from_monday();
        if weekdays.contains(&wd) {
            return Some(cursor);
        }
        cursor += Duration::days(1);
    }
    None
}

fn next_occurrence_once(due_iso: &str, freq: &Recurrence) -> Option<String> {
    let has_time = due_iso.contains(' ');
    let naive = if has_time {
        NaiveDateTime::parse_from_str(due_iso, "%Y-%m-%d %H:%M").ok()?
    } else {
        let date = NaiveDate::parse_from_str(due_iso, "%Y-%m-%d").ok()?;
        date.and_hms_opt(0, 0, 0)?
    };

    let next = if !freq.weekdays.is_empty() {
        next_matching_weekday(naive, &freq.weekdays)?
    } else {
        match freq.unit {
            RecurrenceUnit::Day => naive + Duration::days(freq.interval as i64),
            RecurrenceUnit::Week => naive + Duration::days(7 * freq.interval as i64),
            RecurrenceUnit::Month => add_months_clamped(naive, freq.interval as i32)?,
            RecurrenceUnit::Year => add_years_clamped(naive, freq.interval as i32)?,
        }
    };

    if has_time {
        Some(next.format("%Y-%m-%d %H:%M").to_string())
    } else {
        Some(next.format("%Y-%m-%d").to_string())
    }
}

fn last_day_of_month(year: i32, month: u32) -> u32 {
    let (ny, nm) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    NaiveDate::from_ymd_opt(ny, nm, 1)
        .unwrap()
        .pred_opt()
        .unwrap()
        .day()
}

/// For recurring tasks, use the next occurrence from now when the stored due is past.
fn effective_due_iso(
    due_iso: &str,
    recurrence: Option<Recurrence>,
    now: chrono::DateTime<Local>,
) -> Option<String> {
    let Some(freq) = recurrence else {
        return Some(due_iso.to_string());
    };
    let deadline = due_deadline_local(due_iso)?;
    if deadline >= now {
        return Some(due_iso.to_string());
    }
    let mut iso = due_iso.to_string();
    for _ in 0..800 {
        iso = next_occurrence_once(&iso, &freq)?;
        let next_deadline = due_deadline_local(&iso)?;
        if next_deadline >= now {
            return Some(iso);
        }
    }
    Some(iso)
}

fn due_deadline_local(due_iso: &str) -> Option<chrono::DateTime<Local>> {
    let naive = if let Ok(dt) = NaiveDateTime::parse_from_str(due_iso, "%Y-%m-%d %H:%M") {
        dt
    } else {
        let date = NaiveDate::parse_from_str(due_iso, "%Y-%m-%d").ok()?;
        let end = NaiveTime::from_hms_opt(23, 59, 59)?;
        date.and_time(end)
    };
    match naive.and_local_timezone(Local) {
        chrono::LocalResult::Single(dt) => Some(dt),
        chrono::LocalResult::Ambiguous(a, _) => Some(a),
        chrono::LocalResult::None => None,
    }
}

fn due_urgency_at(deadline: chrono::DateTime<Local>, now: chrono::DateTime<Local>) -> DueUrgency {
    if deadline < now {
        return DueUrgency::Overdue;
    }
    let remaining = deadline.signed_duration_since(now);
    if remaining.num_hours() <= 24 {
        DueUrgency::Soon
    } else {
        DueUrgency::Later
    }
}

fn strip_due(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let cleaned = if let Some(idx) = lower.find("@due(") {
        if let Some(end_rel) = text[idx..].find(')') {
            let end = idx + end_rel + 1;
            format!("{} {}", text[..idx].trim_end(), text[end..].trim_start())
        } else {
            text.to_string()
        }
    } else {
        text.to_string()
    };
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn notify_key(task: &TaskHit) -> String {
    format!("{}|{}|{}", task.note_path, task.line_index, task.due_iso)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_overdue_unchecked() {
        let md = "- [ ] Pay rent @due(2020-01-15)\n- [x] Done @due(2020-01-01)\n";
        let hits = parse_due_tasks(md, "a.md");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].due_iso, "2020-01-15");
        assert_eq!(hits[0].label, "Pay rent");
        assert_eq!(hits[0].urgency, DueUrgency::Overdue);
    }

    #[test]
    fn finds_due_with_time() {
        let md = "- [ ] Call @due(2020-01-15 09:00)\n";
        let hits = parse_due_tasks(md, "a.md");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].due_iso, "2020-01-15 09:00");
        assert_eq!(hits[0].urgency, DueUrgency::Overdue);
    }

    #[test]
    fn strips_label() {
        assert_eq!(strip_due("Pay rent @due(2020-01-01) asap"), "Pay rent asap");
        assert_eq!(strip_due("Call @due(2020-01-01 14:30) soon"), "Call soon");
        assert_eq!(strip_due("Standup @due(2020-01-01 every:week)"), "Standup");
    }

    #[test]
    fn recurring_uses_next_occurrence() {
        let md = "- [ ] Standup @due(2020-01-01 every:week)\n";
        let hits = parse_due_tasks(md, "a.md");
        // Should not stay on 2020-01-01; either empty (later) or a near-future soon/overdue.
        for hit in &hits {
            assert_ne!(hit.due_iso, "2020-01-01");
            assert!(hit.due_iso.len() >= 10);
        }
    }

    #[test]
    fn parses_extended_every_tokens() {
        assert_eq!(
            next_occurrence_once("2026-01-05", &parse_recurrence_token("2week").unwrap())
                .as_deref(),
            Some("2026-01-19")
        );
        assert_eq!(
            next_occurrence_once("2024-02-29", &parse_recurrence_token("year").unwrap()).as_deref(),
            Some("2025-02-28")
        );
        assert_eq!(
            next_occurrence_once("2026-11-13", &parse_recurrence_token("weekday").unwrap())
                .as_deref(),
            Some("2026-11-16")
        );
        assert_eq!(
            next_occurrence_once("2026-11-10", &parse_recurrence_token("mon,thu").unwrap())
                .as_deref(),
            Some("2026-11-12")
        );
    }
}
