# Phase 12 — Deployment & Testing Guide

> This guide covers final deployment steps, testing checklist, and monitoring for CWMS (Company Work Management System).

---

## 1. Pre-Deployment Checklist

Before deploying to production, confirm all items below:

- [ ] All Phases 0–12 are implemented and passing tests in the development spreadsheet
- [ ] Production Google Spreadsheet is created with all 20 sheets and correct headers
- [ ] `SPREADSHEET_ID` Script Property updated to production spreadsheet ID
- [ ] All employees added to the Employees sheet with correct `role_code` values
- [ ] Default management employee set: `DEFAULT_MGMT_OVERSIGHT_EMP_ID` in Config sheet
- [ ] `DEPT-01` through `DEPT-04` seeded in Departments sheet
- [ ] A dedicated system Gmail account owns the Apps Script project (not a personal account)
- [ ] A backup administrator is added as co-owner of the Apps Script project and co-editor of the spreadsheet

---

## 2. Final Deployment Steps

### 2.1 Push code

```bash
clasp push
```

Verify all `.gs` and `.html` files are uploaded: check the Apps Script editor file list.

### 2.2 Create a new web app deployment

1. Open the Apps Script editor → **Deploy** → **New deployment**
2. Select type: **Web app**
3. Settings:
   - Execute as: **User accessing the web app**
   - Who has access: **Anyone with a Google account**
4. Click **Deploy**
5. Copy the web app URL — share this with all employees

### 2.3 Register time-based triggers

Run `setupTriggers()` once from the Apps Script editor:

1. Open Apps Script editor
2. Select `setupTriggers` from the function dropdown
3. Click **Run**
4. Verify: **Triggers** (clock icon in left sidebar) shows all 6 triggers:
   - `runNotificationBatch` — every hour
   - `checkOverdueAndDeadlines` — daily 8–9 AM
   - `checkMissingReports` — daily 6–7 PM
   - `compileWeeklySummary` — Friday 6–7 PM
   - `triggerRefreshDashboardCache` — every 30 minutes
   - `archiveOldData` — 1st of month 2–3 AM

### 2.4 Verify Script Properties

In Apps Script editor → **Project Settings** → **Script Properties**, confirm:

| Key | Value |
|-----|-------|
| `SPREADSHEET_ID` | Production spreadsheet ID |

---

## 3. Testing Checklist by Phase

### Phase 0 — Foundation
- [ ] All 20 sheets exist with correct headers (17 core + 3 CRM: ProjectMilestones, ProjectFinancials, Invoices)
- [ ] `generateId()` produces sequential IDs (run 5 times on Tasks — expect TSK-0001 to TSK-0005)
- [ ] Departments sheet has DEPT-01 through DEPT-04
- [ ] Config sheet has all default keys

### Phase 1 — Authentication
- [ ] Registered employee can sign in and reach the app shell
- [ ] Unregistered Google account sees Access Denied page
- [ ] Inactive employee sees Inactive Account page
- [ ] Logout clears session and returns to login

### Phase 2 — Employees
- [ ] Management can create a new employee (auto-generates EMP-ID)
- [ ] Management can deactivate an employee
- [ ] Dept Head sees only their department's employees
- [ ] Employee can only see their own profile

### Phase 3 — Clients & Projects
- [ ] Client can be created with all required fields
- [ ] Project links to client and shows in project view
- [ ] Project progress% updates when tasks are marked complete

### Phase 4 — Tasks
- [ ] Employee can create and self-assign a task
- [ ] Employee cannot assign task to another employee (rejected)
- [ ] Status transitions follow defined lifecycle
- [ ] Blocked/On Hold status requires a pending reason

### Phase 5 — Daily Reporting
- [ ] Employee can submit a task update (appends to TaskUpdates)
- [ ] Second task update on same task same day is rejected
- [ ] Employee can submit daily report
- [ ] Second daily report same day is rejected

### Phase 6 — Tickets
- [ ] Employee can raise a ticket linked to a blocked task
- [ ] Employee cannot resolve their own ticket (rejected)
- [ ] Dept Head can resolve tickets in their dept

### Phase 7 — Approvals
- [ ] Employee submits task for approval (status → In Review)
- [ ] Employee cannot approve their own task (rejected)
- [ ] Every approval action is logged in ApprovalHistory

### Phase 8 — CDR
- [ ] Dept Head can create a CDR to another department
- [ ] On acceptance: child task is created in receiving dept
- [ ] Rejection requires a reason

### Phase 9 — Sprints
- [ ] Dept Head can create a sprint for their department
- [ ] Tasks can be added to and removed from a sprint
- [ ] On sprint completion, incomplete tasks are flagged `carry_forward = TRUE`
- [ ] Only one sprint per dept per week (duplicate rejected)

### Phase 10 — Dashboards
- [ ] Employee dashboard shows open tasks, overdue count, report status
- [ ] Dept dashboard shows team tasks, missing reports, CDR alerts
- [ ] Management dashboard shows company-wide summary and urgent items
- [ ] `refreshDashboardCache()` runs without error

### Phase 11 — Notifications
- [ ] `queueNotification()` appends to NotificationsQueue sheet
- [ ] `processPendingNotifications()` sends emails and marks rows as Sent
- [ ] When quota = 0, rows are marked QuotaFallback (not Failed)
- [ ] All 6 triggers run successfully (check execution logs after 24 hours)

### Phase 13 — CRM
- [ ] Dept Head can create a milestone for a project in their department
- [ ] Completing a milestone recalculates project `progress_pct`
- [ ] Dept Head can add an expense line item
- [ ] Management can set `agreed_price` via `setProjectFinancials()`
- [ ] Project Financials page shows agreed price, total expenses, and net margin correctly
- [ ] Dept Head raises an invoice → status is `Pending Approval`
- [ ] Management raises an invoice → status is `Draft`
- [ ] Management approves a Pending Approval invoice → moves to `Draft`
- [ ] Management sends a Draft invoice → HTML email delivered to client contact, status → `Sent`
- [ ] Management marks a Sent invoice as Paid → status → `Paid`
- [ ] Dept Head cannot access invoices for a project in another department (returns FORBIDDEN)

---

## 4. Security Verification

| Test | Expected Result |
|------|----------------|
| EMPLOYEE role calls `getAllEmployees()` | Returns `FORBIDDEN` |
| EMPLOYEE role calls `cancelTask()` | Returns `FORBIDDEN` |
| DEPT_HEAD tries to approve own task | Returns `FORBIDDEN` |
| Unregistered Google account accesses app | Access Denied page |
| Inactive employee accesses app | Inactive Account page |
| Expired session token used in any call | Returns `SESSION_EXPIRED` |
| `getPageContent('management-dashboard', token)` called by EMPLOYEE | Returns `null` |

---

## 5. Performance Tests

### Dashboard load
1. Add 500+ tasks across departments in the development spreadsheet
2. Load the management dashboard — confirm it returns in under 10 seconds
3. Run `refreshDashboardCache()` — confirm it completes under 30 seconds

### Concurrent write test
1. Open two browser tabs both logged in
2. Submit a daily report from both simultaneously
3. Confirm: one succeeds, one returns `CONFLICT` (duplicate rejected)

### ID uniqueness under concurrency
1. From Apps Script editor, run `generateId('TASKS')` manually 10 times in quick succession
2. Confirm: each returns a unique ID with no gaps

---

## 6. Monitoring After Go-Live

**First week — daily checks:**
- Apps Script execution logs: check for `INTERNAL_ERROR` entries
- NotificationsQueue: check for `Failed` rows and review `failure_reason`
- Trigger execution history (Apps Script editor → Triggers → Recent runs)

**Ongoing:**
- Review `QuotaFallback` entries in NotificationsQueue — if frequent, consider upgrading to Google Workspace
- Watch for `CONFLICT` errors on `generateId()` — indicates high concurrency (unlikely at this scale)
- Check TaskUpdates and DailyReports sheet row counts monthly — confirm archiving is running

---

## 7. Known Limitations (from steering documentation)

| Limitation | Impact | Mitigation |
|-----------|--------|-----------|
| 100 email recipients/day (personal Gmail) | High-activity days may exhaust quota | Notifications fall back to in-app; consider Workspace upgrade |
| 90 min/day trigger runtime budget | Cannot run intensive background jobs frequently | Triggers are designed to complete under 2 min each; ~20 min/day estimated |
| 6-min execution limit per function | Long reports or large datasets may time out | Dashboard reads from Cache; archiving processes in one monthly batch |
| CacheService not guaranteed durable | Sessions may expire unexpectedly | Users re-authenticate; treated as normal session expiry |
| No real-time push notifications | Notifications delayed up to 60 min | Acceptable for internal team operations |

---

## 8. Rollback Procedure

If the production deployment has a critical bug:

1. Open Apps Script editor → **Deploy** → **Manage deployments**
2. Click the active deployment → **Edit** → select a previous version
3. Click **Deploy** to roll back to the last stable version
4. Fix the bug in the codebase, run `clasp push`, and re-deploy

If the spreadsheet schema has changed and rollback is not possible:
- Use the monthly Drive JSON export (if available) to restore data
- Contact the backup administrator to assist with recovery

---

## 9. Onboarding Employees

After confirming the production deployment works:

1. Create all employee records via the Employee Management page (Management role required)
2. Assign correct `role_code` and `dept_id` to each employee
3. Set `DEFAULT_MGMT_OVERSIGHT_EMP_ID` in Config sheet to the primary manager's EMP-ID
4. Share the web app URL with all employees
5. Each employee signs in with their Google account — the system auto-identifies them by email
6. Verify each employee can access their role-appropriate pages
