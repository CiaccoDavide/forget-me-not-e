use chrono::{Local, NaiveDate, NaiveDateTime, NaiveTime};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DueUrgency {
    Overdue,
    Soon,
    Later,
}

#[derive(Debug, Clone)]
pub struct TaskHit {
    pub line_index: usize,
    pub label: String,
    pub due_iso: String,
    pub note_path: String,
    pub urgency: DueUrgency,
}

/// GFM task lines with `@due(YYYY-MM-DD)` or `@due(YYYY-MM-DD HH:MM)` — mirrors `src/tasks/parse.ts`.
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
        let Some(due_iso) = extract_due(text) else {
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

fn extract_due(text: &str) -> Option<String> {
    let lower = text.to_ascii_lowercase();
    let idx = lower.find("@due(")?;
    let after = &text[idx + 5..];
    let end = after.find(')')?;
    let raw = after[..end].trim().replace('T', " ");
    if NaiveDate::parse_from_str(&raw, "%Y-%m-%d").is_ok() {
        return Some(raw);
    }
    if NaiveDateTime::parse_from_str(&raw, "%Y-%m-%d %H:%M").is_ok() {
        return Some(raw);
    }
    None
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

fn due_urgency_at(
    deadline: chrono::DateTime<Local>,
    now: chrono::DateTime<Local>,
) -> DueUrgency {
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
        assert_eq!(
            strip_due("Pay rent @due(2020-01-01) asap"),
            "Pay rent asap"
        );
        assert_eq!(
            strip_due("Call @due(2020-01-01 14:30) soon"),
            "Call soon"
        );
    }
}
