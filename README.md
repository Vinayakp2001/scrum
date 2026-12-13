# CWMS — Company Work Management System

An internal work management web app built entirely on Google's free infrastructure: Apps Script as the backend, Google Sheets as the database, and Apps Script HTML Service for the frontend. Employees sign in with their existing Google accounts and get a role-scoped dashboard. No servers, no hosting costs, no external databases.

---

## Live URLs

| Resource | URL |
|---|---|
| Web App (v16) | https://script.google.com/macros/s/AKfycbz3HaeRj-QU7fybfha-139WRUe_hQ7rqcte9Xe3Juxd0TMfrP58S3Lg97fp3N0G1NEVAQ/exec |
| Spreadsheet (database) | https://docs.google.com/spreadsheets/d/1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo/edit |
| Apps Script Editor | https://script.google.com/home/projects/128lOm3BH4O33gBg26nVYvQS_REgW4hy9Z0yamGGAT03kFsCKe8cHTct2/edit |

---

## Roles

| Role | Access |
|---|---|
| `EMPLOYEE` | Own tasks, daily reports, issue tickets |
| `DEPT_HEAD` | Employee access + team roster, dept dashboard, sprint planning, CDR management, approvals queue, project financials |
| `MGMT` | Full access across all departments, client management, company-wide dashboard, CRM (invoices, all project financials) |

---

## Departments

| ID | Name |
|---|---|
| DEPT-01 | Management |
| DEPT-02 | Development |
| DEPT-03 | Design |
| DEPT-04 | Operations |

---

## Modules

| # | Module | Description |
|---|---|---|
| 1 | **Authentication** | Google account sign-in via Apps Script `USER_ACCESSING` mode. No passwords. |
| 2 | **Employee Management** | Add, deactivate, and view employee roster. |
| 3 | **Client & Project Management** | Track clients, link projects, auto-create Google Drive folders. |
| 4 | **Task Management** | Full lifecycle: `Not Started → In Progress → On Hold/Blocked → In Review → Completed/Cancelled`. Priority levels and accountability fields. |
| 5 | **Daily Reporting** | One report per employee per day. Managers see who hasn't submitted. |
| 6 | **Issue Tickets** | Raise a ticket when a task is blocked. Dept head resolves it (self-resolve not allowed). |
| 7 | **Approval Workflows** | Tasks requiring sign-off go through department or management tier. Full audit log. |
| 8 | **Cross-Department Requests (CDR)** | Formal process to request work from another department. Acceptance auto-creates a task. |
| 9 | **Sprint Planning** | Weekly sprints per department (Monday–Friday). Task commitment and carry-forward tracking. |
| 10 | **Dashboards** | Role-specific views: employee portal, dept dashboard, management company-wide view. |
| 11 | **Notifications** | Email notifications via Gmail. Batch processed hourly, quota-managed. |
| 12 | **Automation** | 6 scheduled triggers: overdue checks, missing report reminders, weekly summary, dashboard cache refresh, monthly archive. |
| 13 | **CRM** | Per-project financial tracking: milestones with progress, expense line items, invoicing with HTML email delivery. Dept heads manage their own projects; Management approves and sends invoices. |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Google Apps Script (V8 runtime), 20 `.gs` files |
| Frontend | Apps Script HTML Service, 25 `.html` files |
| Database | Google Sheets, 20 sheets in one spreadsheet |
| Auth | Apps Script `USER_ACCESSING` mode — Google handles OAuth before `doGet()` runs |
| Email | `MailApp` (100/day on personal Gmail, 1,500/day on Workspace) |
| Storage | Google Drive (client folders) |
| Deployment | `clasp` for local development → push to Apps Script |

---

## Folder Structure

```
cwms/
├── src/                        — all Apps Script files and HTML pages
│   ├── Code.gs                 — web app entry point (doGet, page routing)
│   ├── Config.gs               — all constants (sheet names, roles, statuses)
│   ├── Utils.gs                — shared helpers (ID generation, date utils, response envelopes)
│   ├── Seed.gs                 — seeds departments and config defaults
│   ├── Setup.gs                — creates all 20 sheets with headers
│   ├── Auth.gs                 — session management, RBAC permission matrix
│   ├── Employees.gs            — employee CRUD
│   ├── Clients.gs              — client CRUD, Drive folder creation
│   ├── Projects.gs             — project CRUD
│   ├── Tasks.gs                — full task lifecycle
│   ├── TaskUpdates.gs          — daily task update log
│   ├── Reports.gs              — daily report submission
│   ├── Tickets.gs              — issue ticket lifecycle
│   ├── Approvals.gs            — approval workflow + audit log
│   ├── CDR.gs                  — cross-department requests
│   ├── Sprints.gs              — weekly sprint planning
│   ├── Cache.gs                — cache sheet helpers
│   ├── Dashboard.gs            — dashboard data aggregation
│   ├── Notifications.gs        — email queue and dispatch
│   ├── Triggers.gs             — all 6 time-based trigger functions
│   ├── CRM.gs                  — CRM: milestones, financials, invoices, HTML invoice email
│   └── [25 .html files]        — one per page/module
├── setup/
│   ├── 00-dev-environment.md   — dev setup guide
│   ├── 01-sheet-headers.md     — sheet column headers reference
│   ├── 02-script-properties.md — script properties reference
│   └── 03-deployment-guide.md  — full deployment + testing checklist
├── .clasp.json                 — clasp config (scriptId, rootDir)
├── appsscript.json             — Apps Script manifest (timezone, runtime)
├── package.json                — npm scripts for clasp
└── README.md
```

> **Note:** `appsscript.json` in the root is not used. Only `src/appsscript.json` is pushed by clasp.

---

## Dev Workflow

**Install and authenticate:**

```bash
npm install      # install clasp locally
clasp login      # authenticate with Google
```

**Day-to-day:**

```bash
npm run push     # push src/ to Apps Script
npm run pull     # pull from Apps Script
npm run deploy   # create a new deployment version
```

---

## One-Time Setup

Run these from the Apps Script editor after the first `push`:

1. Run `runFullSetup()` — creates all 20 sheets, seeds departments and config defaults.
2. Run `seedFirstEmployee()` — creates `EMP-001` as the first `MGMT` user.
3. In the **Config** sheet, set `DEFAULT_MGMT_OVERSIGHT_EMP_ID = EMP-001`.
4. Run `setupTriggers()` — registers all 6 time-based triggers.
5. Deploy as Web App:
   - **Execute as:** User accessing the web app
   - **Access:** Anyone with a Google account

> For existing deployments upgrading to include CRM: run `createCrmSheets()` instead of `runFullSetup()` to add only the 3 new sheets without touching existing data.

---

## Build Status

| Phase | Description | Status |
|---|---|---|
| 1 | Infrastructure — sheets, config, seed data, triggers | ✅ Complete |
| 2 | Authentication and RBAC | ✅ Complete |
| 3 | Employee management | ✅ Complete |
| 4 | Client and project management | ✅ Complete |
| 5 | Task management and daily reporting | ✅ Complete |
| 6 | Issue tickets | ✅ Complete |
| 7 | Approval workflows | ✅ Complete |
| 8 | Cross-department requests (CDR) | ✅ Complete |
| 9 | Sprint planning | ✅ Complete |
| 10 | Dashboards | ✅ Complete |
| 11 | Notifications and email | ✅ Complete |
| 12 | Automation and scheduled triggers | ✅ Complete |
| 13 | CRM — milestones, financials, invoices | ✅ Complete |

---

## Notes

- `.clasp.json` is committed intentionally — single developer project, `scriptId` is needed for `clasp push/pull`.
- `.kiro/` and `tasks.json` are excluded via `.gitignore` (IDE internals, not project files).
