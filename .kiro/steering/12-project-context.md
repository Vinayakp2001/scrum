---
inclusion: always
---

# CWMS ΓÇö Project Context & Development Tracker

> **THIS FILE IS THE FIRST THING TO READ AT THE START OF EVERY SESSION.**
>
> It tells you exactly where development stands, what has been built, what remains, and what to do next.
> Update this file at the end of every phase before stopping work.

---

## ΓÜí Current Status

```
PROJECT:     Company Work Management System (CWMS)
PHASE:       Γ£à Phase 0 Complete ΓÇö Begin Phase 1 ΓÇö Authentication & Sessions
NEXT ACTION: Build Phase 1 ΓÇö Auth.gs, login.html, access-denied.html, inactive-account.html, update Code.gs
BLOCKERS:    None
LAST UPDATED: Session 7 ΓÇö Phase 0 fully complete. All 17 sheets created, seeded, Script Property set.
```

---

## ⚠️ Rules for Problem Solving (Added Session 10)

**These rules apply to ALL problems encountered in this project going forward.**

### Rule 1 — Root cause first, fix second
Never apply a fix until the root cause is confirmed with evidence. State:
1. What the exact symptom is
2. What layer it is at (code / deployment / Google account / org policy / network)
3. What evidence confirms the root cause
4. Only then — what the fix is

Applying fixes without confirmed root cause wastes sessions and introduces new problems.

### Rule 2 — Communication channels
- **App-side** (code, config, deployment, file changes): terminal in Kiro as we always do
- **Google-side** (Cloud Console, Drive sharing, org policies, OAuth consent): Cloud Shell instance (`radhvi_in@cloudshell`)
- Do not guess at Google-side settings from the app side — verify directly via Cloud Shell

### Rule 3 — Verify before and after
Before any change: pull from Apps Script and confirm what is actually live (not just what was pushed).
After any change: verify via the same channel that the change took effect before testing in the browser.

### Rule 4 — One hypothesis at a time
Test one hypothesis per change. If two things change at once and the problem persists, you don't know which one failed.

---

## ⚠️ Current Blocker (Session 10)

**External users cannot open the web app.** Even unauthenticated incognito gets:
> "Sorry, unable to open the file at this time — Google Drive"

This is unresolved. See `12-session-handoff.md` for the full investigation history and the 5-step diagnosis plan for the next session.

---



**When a new session begins, do this before anything else:**

1. Read this file completely
2. Read `11-technical-verification-report.md` for the latest technical decisions
3. Read `09-implementation-roadmap.md` for the current phase's acceptance criteria
4. Check `10-decisions-and-open-questions.md` for any open questions
5. Resume from exactly where the previous session stopped (see Section 2 below)
6. Do NOT re-ask questions that have already been answered
7. Do NOT restart planning ΓÇö architecture is approved and final
8. Proceed with implementation autonomously following the roadmap

---

## ≡ƒù║∩╕Å Implementation Progress

| Phase | Name | Status | Completed Date | Notes |
|-------|------|--------|---------------|-------|
| 0 | Foundation & Infrastructure | Γ£à Complete | Dec 2026 | All 17 sheets created, seeded. Script Property set. clasp connected. |
| 1 | Authentication & Sessions | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 2 | Employee & Dept Management | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 3 | Client & Project Management | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 4 | Task Management | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 5 | Daily Reporting | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 6 | Blocker & Issue Ticketing | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 7 | Approval Workflows | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 8 | Cross-Department Requests | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 9 | Weekly Sprint Management | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 10 | Dashboards | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 11 | Notifications & Automation | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |
| 12 | Testing, Hardening & Deployment | ≡ƒö▓ Not Started | ΓÇö | ΓÇö |

**Status legend:** ≡ƒö▓ Not Started | ≡ƒöä In Progress | Γ£à Complete | ΓÅ╕ Blocked

---

## ≡ƒöº Pre-Implementation Setup Checklist (Client Actions)

These must be done by the client before Phase 0 can begin. Mark each when complete.

| # | Action | Done? |
|---|--------|-------|
| 1 | Create dedicated system Gmail account (radhvi.in@gmail.com) | Γ£à |
| 2 | Designate a backup administrator and confirm their Google account email | Γ¼£ |
| 3 | Register OAuth Client ID in Google Cloud Console ΓÇö Client ID confirmed | Γ£à |
| 4 | Create the **development (test) Google Spreadsheet** ΓÇö ID confirmed | Γ£à |
| 5 | Spreadsheet ID recorded in Section 4 | Γ£à |

> **Phase 0 can begin.** Only item 2 (backup admin) remains ΓÇö this can be set after Phase 0 starts, it is not blocking.

---

## ≡ƒôî Key Reference Values

```
SYSTEM OWNER GMAIL:         radhvi.in@gmail.com
BACKUP ADMIN GMAIL:         [not yet set ΓÇö designate a second person]
OAUTH CLIENT ID:            7624272042-t5b6nu9pesu3hur8b60g802rg028gjbk.apps.googleusercontent.com
DEV SPREADSHEET ID:         1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo
DEV SPREADSHEET URL:        https://docs.google.com/spreadsheets/d/1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo/edit
DEV WEB APP URL:            [not yet set ΓÇö set during Phase 1 deployment]
PRODUCTION SPREADSHEET ID:  [not set ΓÇö production deployment not yet authorized]
PRODUCTION WEB APP URL:     [not set ΓÇö production deployment not yet authorized]
APPS SCRIPT PROJECT ID:     [not yet set ΓÇö created during Phase 0]
```

---

## ≡ƒôé What Has Been Built

### Planning & Architecture (Complete)
- 12 steering documents created covering all system aspects
- All business decisions finalized (D-01 through D-33)
- Final technical verification completed (7 inaccuracies corrected)
- 12-phase roadmap defined with acceptance criteria

### Application Code
- `src/Config.gs` ΓÇö all constants, sheet names, role codes, ID config, approval tier rule engine
- `src/Utils.gs` ΓÇö generateId() with LockService, _getSheet(), _rowToObject(), date helpers, validators
- `src/Seed.gs` ΓÇö seedDepartments(), seedConfigSheet(), runPhase0Setup() master function
- `src/Code.gs` ΓÇö doGet() placeholder, include() helper
- `appsscript.json` ΓÇö manifest (V8, Asia/Kolkata, web app config)
- `setup/00-dev-environment.md` ΓÇö step-by-step clasp setup and seed run guide
- `setup/01-sheet-headers.md` ΓÇö exact headers for all 17 sheets
- `setup/02-script-properties.md` ΓÇö all Script Properties reference
- `package.json`, `.clasp.json`, `.gitignore`, `README.md`

### Google Infrastructure
- No spreadsheet created
- No Apps Script project created
- No Drive folders created
- No web app deployed

---

## ≡ƒÅù∩╕Å Phase Detail ΓÇö What Each Phase Builds

### Phase 0 ΓÇö Foundation & Infrastructure
**Builds:** Google Spreadsheet with all 17 sheets and correct headers. Apps Script project skeleton. Drive folder structure. Config and Utils scripts. Seed data (4 departments).

**When complete, the system has:** Empty but correctly structured database. No UI, no auth, no logic yet.

---

### Phase 1 ΓÇö Authentication & Sessions
**Builds:** GIS login page. tokeninfo JWT verification. Nonce (nonce-as-key design). Session token creation and CacheService storage. RBAC auth guard function used by all subsequent modules.

**When complete, the system has:** Working login with Google accounts. Identity verified. Role retrieved. All subsequent modules can call `_requireAuth()`.

---

### Phase 2 ΓÇö Employee & Department Management
**Builds:** Employee CRUD (Management only). First-login `google_sub` capture flow. Employee profile view. Department roster (Dept Head). Deactivation immediately blocks access.

**When complete, the system has:** Employees can be registered and managed. Roles and departments assigned.

---

### Phase 3 ΓÇö Client & Project Management
**Builds:** Client CRUD. Project CRUD. Google Drive folder auto-creation per client. Project progress auto-calculation from tasks (percentage).

**When complete, the system has:** Clients and projects fully trackable. Drive folders created automatically.

---

### Phase 4 ΓÇö Task Management
**Builds:** Full task lifecycle. All 4 accountability fields enforced. Approval tier rule engine (reads Config JSON rules). Status lifecycle with validation. Blocking tasks from completion while tickets open.

**When complete, the system has:** The core operational module. Tasks can be created, assigned, tracked, and updated.

---

### Phase 5 ΓÇö Daily Reporting
**Builds:** TaskUpdates append-only log. One update per task per employee per day enforcement. Employee daily summary form. Pre-filled fields to minimise effort.

**When complete, the system has:** Daily reporting working. Task history visible. Employee summaries trackable.

---

### Phase 6 ΓÇö Blocker & Issue Ticketing
**Builds:** Pending reason on task (informational). Issue ticket creation (formal escalation). Ticket lifecycle. Self-resolution prevention. Task stays Blocked while ticket is open.

**When complete, the system has:** Blockers formally tracked. Management alerted to escalations.

---

### Phase 7 ΓÇö Approval Workflows
**Builds:** Tiered approval requests. Self-approval prevention. Dept-level and Management-level approval routing. Immutable ApprovalHistory logging.

**When complete, the system has:** Complete approval audit trail. No task can self-approve.

---

### Phase 8 ΓÇö Cross-Department Requests
**Builds:** CDR creation by Dept Heads / Management. Receiving dept head accept/reject flow. Child task auto-creation on acceptance. Escalation path to Management.

**When complete, the system has:** Formal inter-department work request system.

---

### Phase 9 ΓÇö Weekly Sprint Management
**Builds:** Sprint creation per department per week. Task commitment to sprint. Carry-forward auto-flag on sprint completion. End-of-week analysis.

**When complete, the system has:** Agile-style weekly planning and review.

---

### Phase 10 ΓÇö Dashboards
**Builds:** Employee portal (my tasks, daily report, sprint). Dept Head dashboard (team tasks, missing reports, CDRs, approvals). Management dashboard (company-wide health, urgent attention panel). All reading from Cache sheet.

**When complete, the system has:** Role-specific visibility. Management can see the entire company from one screen.

---

### Phase 11 ΓÇö Notifications & Automation
**Builds:** NotificationsQueue processing. 6 time-based triggers. Quota management (MailApp.getRemainingDailyQuota()). Critical-before-Normal ordering. Retry logic (Skipped auto-retries; Failed needs admin). Monthly archive trigger.

**When complete, the system has:** Fully automated notifications and background operations.

---

### Phase 12 ΓÇö Testing, Hardening & Deployment
**Builds:** End-to-end workflow tests for all phases. Security tests (unauthorized access attempts). Quota simulation. Performance test (dashboard with 1,000+ tasks). Production deployment (requires explicit client approval).

**When complete, the system has:** Production-ready, tested, deployed application.

---

## ≡ƒô¥ Development Log

> Add an entry here at the end of every session. Keep it brief. This is the history of what was done.

| Session | Date | Work Done | Next Step |
|---------|------|-----------|-----------|
| 1 | Dec 2026 | Initial requirements gathering, architecture proposal, identified Q1-Q2 | Answer Q1-Q2 |
| 2 | Dec 2026 | Auth model decided (mixed Gmail/Workspace), permission matrix defined, 4 accountability fields added | Answer Q3-Q5 |
| 3 | Dec 2026 | Full steering doc suite created (11 docs), GIS auth chosen, auth flaw in original approach corrected, Q6-Q7 identified | Answer Q3-Q7 |
| 4 | Dec 2026 | All business decisions finalized (D-01ΓÇôD-33), all steering docs updated, final approval package prepared | Complete technical verification |
| 5 | Dec 2026 | Final technical verification done, 7 inaccuracies corrected, verification report created (doc 11), project context file created (doc 12). **Architecture approved.** | Client to complete pre-setup, then begin Phase 0 |
| 6 | Dec 2026 | Frontend confirmed as Apps Script HTML Service (speed + free). Notification model finalized: email primary, in-app fallback on quota exhaustion. D-34 through D-37 logged. All steering docs updated. | Complete pre-setup items (Section 3), then begin Phase 0 |
| 7 | Dec 2026 | Phase 0 fully complete. Git repo initialized, connected to GitHub. clasp installed, project created (scriptId: 1bknY1le7hsXuYJKUyhMWjmVhfF-O7SnCpXeqbwuJGSDs8fm8Njm0MkYn). Config.gs, Utils.gs, Seed.gs, Code.gs, Setup.gs built and pushed. runFullSetup() ran ΓÇö 17 sheets created, 4 depts + 13 config defaults seeded. | Begin Phase 1 ΓÇö Authentication & Sessions |

---

## ΓÜá∩╕Å Rules for Autonomous Development

Once Phase 0 is authorized:

1. **Work sequentially through phases** ΓÇö never skip a phase or work out of order
2. **Update this file** when a phase completes ΓÇö change status to Γ£à, add completion date and notes
3. **Return to client only for:**
   - Genuine business decisions not covered by steering docs
   - External credentials or account access needed
   - Production deployment authorization
   - Material scope changes
4. **Do NOT stop after each phase to ask what to do next** ΓÇö proceed to the next phase automatically
5. **If a blocker is encountered:** document it in this file under a new "BLOCKED" section, explain why, then work on the next parallel phase if one exists, or stop and report
6. **All code goes in this Kiro workspace** ΓÇö not directly edited in the Apps Script online editor
7. **Never touch production** unless client has explicitly said "deploy to production"

---

## ≡ƒöù Architecture Quick Reference

| Topic | Document |
|-------|----------|
| What the system does | `01-product-overview.md` |
| Departments and hierarchy | `02-org-structure.md` |
| All module rules and workflows | `03-functional-requirements.md` |
| Google stack, quotas, file structure | `04-technical-architecture.md` |
| All 17 sheets and every field | `05-database-schema.md` |
| GIS auth, nonce, session, RBAC | `06-auth-and-security.md` |
| Dashboard and UI specs | `07-ui-ux-dashboards.md` |
| Coding standards and patterns | `08-dev-standards.md` |
| Phase roadmap and acceptance criteria | `09-implementation-roadmap.md` |
| All 33 decisions made | `10-decisions-and-open-questions.md` |
| Technical verification findings | `11-technical-verification-report.md` |
