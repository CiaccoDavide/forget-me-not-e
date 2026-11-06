# Waiting-for / deferred

**Status:** shipped (1.9.0)  
**Priority:** P1  
**Size:** M  
**Category:** Tasks & calendar depth  
**Bundle:** Calendar depth  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Park work without lying with @due.

## Surface

@waiting(Name) and @defer(YYYY-MM-DD) on checklist lines; Inbox filters; Format/slash helpers.

## Non-goals

- Email CRM
- Notification spam for waiting-only

## Reuse in codebase

- tasks/parse
- TaskInbox filters
- Upcoming
- slash commands

## Plan

1. Parser + types for waiting/defer; round-trip preserve unknown tokens.
2. Inbox chips Waiting · Deferred; Upcoming shows defer-on-date.
3. Notifications: ignore @waiting unless @due present.
4. Format menu + slash + Needle extract awareness later.

## Acceptance criteria

- [ ] Markers round-trip in markdown.
- [ ] Filters correct.
- [ ] Notifications rule held.

## Test plan

- [ ] Unit: parse fixtures.
- [ ] Manual: defer tomorrow appears Upcoming tomorrow only.

## Risks & open questions

- Syntax clash with @due — document grammar in one place.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
