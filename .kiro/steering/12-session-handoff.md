---
inclusion: always
---

# CWMS — Session Handoff & Next Steps

> **Purpose:** This document is the first thing to read at the start of every new session.
> It tells you exactly where the project stands and what to do next.
> Update the "Current Status" and "Next Session Goal" sections at the end of every session.
>
> Last updated: Session 10

---

## Current Status

**Core system + CRM module complete. Web app accessible to owner (radhvi.in@gmail.com) but NOT to external Google accounts. Session 10 ended with this unresolved.**

### What was completed this session
1. ✅ Mobile responsiveness — `app.html` hamburger sidebar
2. ✅ CRM module — `CRM.gs`, `project-financials.html`, `invoice-detail.html`, 3 new sheets created
3. ✅ All docs updated — README, TEAM-GUIDE, setup guides
4. ✅ `appsscript.json` — changed `access` from `DOMAIN` to `ANYONE`, `executeAs` from `USER_ACCESSING` to `USER_DEPLOYING`
5. ✅ New deployment created at version 16 (`AKfycbx3tDQe3RO5...`)

### Unresolved: External users cannot open the web app

**Symptom:** Any Google account other than `radhvi.in@gmail.com` (including unauthenticated incognito) sees:
> "Sorry, unable to open the file at this time. — Google Drive"

**What was tried and failed:**
- Changed `"access": "DOMAIN"` → `"ANYONE"` in `appsscript.json` — did not fix
- Changed `"executeAs": "USER_ACCESSING"` → `"USER_DEPLOYING"` — did not fix
- Shared the Apps Script project as "Anyone with link can view" — did not fix
- Created brand new deployment (v16) — same error
- Tried incognito with no account — same error
- Multiple deployment IDs tried — all same error

**Why we could not identify root cause:**
The error "Sorry, unable to open the file at this time" is a Google Drive error shown when a Drive-linked resource is inaccessible. This should not appear for an Apps Script web app with `access: ANYONE`. The fact that even unauthenticated incognito gets this error means it is NOT a user permission issue — it is a project-level or account-level restriction we have not yet identified.

**Hypotheses to investigate next session (in order of likelihood):**
1. The Apps Script project file in Google Drive has its sharing locked — the Drive file itself (not the deployment) may be restricted at the account or org level
2. The `radhvi.in` Google account may have Drive sharing restrictions set by a Workspace admin
3. The Apps Script project may be associated with a restricted Google Cloud project that blocks external execution
4. There may be a bug where clasp-created deployments don't inherit the manifest `access` setting correctly

---

## Next Session Goal: Fix External Access

### How to investigate correctly (root cause first, fix second)

**Step 1 — Verify the Drive file sharing status of the Apps Script project itself:**
In Google Drive (`drive.google.com`), find the Apps Script file (search "CWMS" or look in My Drive). Right-click → Share → check what the sharing setting is. It should be "Anyone with link can view" at minimum. If it shows "Restricted", that is the root cause.

**Step 2 — Check via Cloud Shell if there are org-level Drive sharing restrictions:**
```bash
gcloud org-policies list --project=radhvi
```
If any policy restricts Drive sharing or Apps Script execution, that will show here.

**Step 3 — Test if the issue is the deployment or the script:**
In Apps Script editor → Deploy → Test deployments → copy the test URL → open in incognito.
If the test URL also gives the Drive error, the script project itself is blocked.
If the test URL works, only the production deployment is broken — delete and recreate it from the editor UI (not clasp).

**Step 4 — Check the Google Cloud Console for the project:**
Go to `console.cloud.google.com` → APIs & Services → check if `Apps Script API` is enabled.
Run in Cloud Shell:
```bash
gcloud services list --enabled --project=radhvi
```
Confirm `script.googleapis.com` is enabled (we know it is from last session, but verify again).

**Step 5 — Only after root cause is confirmed, apply the fix.**

### Communication protocol going forward
- **App-side changes** (code, config, deployment): done via terminal as we do now
- **Google-side changes** (Cloud Console, Drive sharing, org policies): done via Cloud Shell instance
- **Never apply a fix without first confirming the root cause** — state the exact cause, then the exact fix, then verify after

---

## Key URLs

| Resource | URL |
|----------|-----|
| Apps Script Editor | https://script.google.com/home/projects/128lOm3BH4O33gBg26nVYvQS_REgW4hy9Z0yamGGAT03kFsCKe8cHTct2/edit |
| Spreadsheet | https://docs.google.com/spreadsheets/d/1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo/edit |
| Web App (latest deployment, @16) | https://script.google.com/macros/s/AKfycbx3tDQe3RO5TifdquVwKWrSovQRzje6rauz9Im-gyfeOWXH3CR5_ha8UzP73x3jAiLUjA/exec |
| Previous deployment (@15, also broken) | https://script.google.com/macros/s/AKfycbwsVlbaZbMPEsWSJHtzB8iRfpAhH68slfkNaGOuJCJTwCLZU75_HtjgFP64H-qTN-XI9Q/exec |

---

## Pending Setup (unchanged from last session)

| Step | Action | Status |
|------|--------|--------|
| 1 | Run `runFullSetup()` | ✅ Done |
| 2 | Run `seedFirstEmployee()` | ✅ Done |
| 3 | Sign-in confirmed as MGMT (radhvi.in) | ✅ Done |
| 4 | Run `createCrmSheets()` — 3 new CRM sheets | ✅ Done |
| 5 | Set `DEFAULT_MGMT_OVERSIGHT_EMP_ID = EMP-001` in Config sheet | ⬜ Pending |
| 6 | Run `setupTriggers()` from Apps Script editor | ⬜ Pending |
| 7 | Fix external user access (see above) | ⬜ BLOCKED |
| 8 | Add all employees via Employee Management page | ⬜ Pending |
| 9 | Share web app URL with the team | ⬜ Pending |

---

## Architecture Reminder

- **Auth model**: Apps Script `USER_DEPLOYING`. Script runs as owner (radhvi.in), visitor identity captured via `Session.getActiveUser().getEmail()`.
- **Session model**: UUID token in `CacheService` (8h TTL), embedded in `app.html`.
- **Page routing**: `getPageContent(pageName, sessionToken)` in `Code.gs`. EMPLOYEE → public pages. DEPT_HEAD → + dept pages. MGMT → + mgmt pages.
- **Response envelope**: always `{ success: true, data: ... }` or `{ success: false, error: '...', message: '...' }`.
- **ID generation**: `generateId(sheetKey)` with `LockService` — always wrap writes in `LockService.getScriptLock()`.
- **Never** use `SpreadsheetApp.getActiveSpreadsheet()` — always `getSpreadsheet()` from `Config.gs`.
- **appsscript.json**: `executeAs: USER_DEPLOYING`, `access: ANYONE`
