# Embed live query blocks (tmn-query)

**Status:** shipped **1.29.0**  
**Priority:** P3  
**Size:** L  
**Category:** Rich content  
**Bundle:** Living queries  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Dashboards that stay markdown.

## Surface

````markdown
```tmn-query
is:task due:overdue tag:#work
```
````

Preview: live list from Search query language; click → note/line; edit mode shows fence. Read-only checkboxes in MVP (persist toggle is an explicit follow-up).

## Non-goals

- Network inside fence
- Full Dataview / Logseq query compatibility
- Mutating vault from the fence without a later gated design

## Reuse in codebase

- Search query parser + corpus — [`src/search/`](../src/search/)
- Fence split pattern like `tmn-script` / `tmn-three` — [`src/scripts/`](../src/scripts/), preview pipeline
- Project rollup (**1.16.0**) already surfaces folder/tag task health — sibling, not dependency
- Index refresh already drives corpus updates

## Plan

1. Register fence splitter + React list renderer in MarkdownPreview.
2. Execute query against corpus/tasks; hard cap; invalid → in-place error.
3. Click → `onOpenNote` / jump line (Inbox/Upcoming patterns).
4. HTML export: static snapshot list (no live JS).
5. Optional follow-up: checkbox persist with confirm.

## Acceptance criteria

- [x] Updates when index refreshes.
- [x] Invalid query in-place error; no network.
- [x] Export HTML is a static snapshot or clear link list.

## Test plan

- [x] Unit: query fixtures (`src/search/tmnQuery.selftest.ts`).
- [ ] Manual: overdue query in a note; export HTML.

## Depends / unlocks

- Search language + rollup shipped — Living queries epic can start when ready.
- Complements Space-switcher (desk + dashboard note).

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
