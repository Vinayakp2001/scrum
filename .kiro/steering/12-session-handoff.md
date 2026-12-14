---
inclusion: always
---

# CWMS — Session Handoff & Next Steps

> **Purpose:** This document is the first thing to read at the start of every new session.
> It tells you exactly where the project stands and what to do next.
> Update the "Current Status" and "Next Session Goal" sections at the end of every session.
>
> Last updated: Session 9

---

## Current Status

**Core system is complete and deployed. Session 9 delivered both planned features:**

1. ✅ **Mobile responsiveness** — `app.html` updated with hamburger button, sidebar overlay, and 768px CSS breakpoint. Desktop layout is unchanged.
2. ✅ **CRM module** — fully built and pushed:
   - `CRM.gs` — all backend functions (milestones, financials, invoices, HTML invoice email)
   - `project-financials.html` — dept head + MGMT view with milestones, expenses, invoice raise
   - `invoice-detail.html` — MGMT invoice list with approve / send / mark paid panel
   - `Config.gs` — 3 new sheet names, 3 new ID configs, `MILESTONE_STATUS`, `INVOICE_STATUS` constants, `PAYMENT_INSTRUCTIONS` config default
   - `Auth.gs` — 3 new RBAC permission codes (`CRM_VIEW_DEPT`, `CRM_EDIT_DEPT`, `CRM_MANAGE`)
   - `Setup.gs` — 3 new sheet headers (`ProjectMilestones`, `ProjectFinancials`, `Invoices`)
   - `Code.gs` — full `doGet()` + `getPageContent()` routing (replaces Phase 0 placeholder); CRM pages included
   - `app.html` — `Project Financials` nav item (Dept+MGMT) and `Invoices` nav item (MGMT)

**Next action after pushing to Apps Script:**
- Run `createAllSheets()` from Apps Script editor — it will skip the 17 existing sheets and create only the 3 new CRM sheets
- Redeploy the web app (new version) to pick up all changes

---

## Key URLs

| Resource | URL |
|----------|-----|
| Apps Script Editor | https://script.google.com/home/projects/128lOm3BH4O33gBg26nVYvQS_REgW4hy9Z0yamGGAT03kFsCKe8cHTct2/edit |
| Spreadsheet | https://docs.google.com/spreadsheets/d/1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo/edit |
| Web App (production, @15) | https://script.google.com/macros/s/AKfycbwsVlbaZbMPEsWSJHtzB8iRfpAhH68slfkNaGOuJCJTwCLZU75_HtjgFP64H-qTN-XI9Q/exec |

---

## Pending Setup (still needs to be done in browser)

Steps 1–3 were confirmed done. Steps 4–8 still pending:

| Step | Action | Status |
|------|--------|--------|
| 1 | Run `runFullSetup()` | ✅ Done |
| 2 | Run `seedFirstEmployee()` | ✅ Done |
| 3 | Sign-in confirmed as MGMT | ✅ Done |
| 4 | Set `DEFAULT_MGMT_OVERSIGHT_EMP_ID = EMP-001` in Config sheet | ⬜ Pending |
| 5 | Run `setupTriggers()` from Apps Script editor | ⬜ Pending |
| 6 | Add all employees via Employee Management page | ⬜ Pending |
| 7 | Share web app URL with the team | ⬜ Pending |

---

## Next Session — Task 1: Mobile Responsiveness

### Problem
`app.html` has a fixed 220px sidebar always visible. On a phone (360–390px wide) this eats more than half the screen before content starts. Pages load in an iframe next to it — cramped and unusable on small screens.

### Fix — only `app.html` changes
CSS: add a breakpoint at 768px that hides the sidebar off-screen by default on mobile.
JS: add a hamburger button in the topbar that toggles the sidebar open/closed as an overlay.
On desktop/tablet (768px+): nothing changes — sidebar stays permanent as it is.

### Exact changes needed in `app.html`

**In CSS — add:**
```css
/* Hamburger button — hidden on desktop */
.btn-hamburger {
  display: none;
  background: none;
  border: none;
  font-size: 20px;
  cursor: pointer;
  padding: 4px 8px;
  color: var(--text);
  flex-shrink: 0;
}

/* Mobile breakpoint */
@media (max-width: 768px) {
  .btn-hamburger { display: block; }

  .sidebar {
    position: fixed;
    top: 56px;           /* below topbar */
    left: 0;
    height: calc(100% - 56px);
    z-index: 200;
    transform: translateX(-100%);
    transition: transform 0.2s ease;
    box-shadow: 2px 0 8px rgba(0,0,0,0.15);
  }

  .sidebar.open {
    transform: translateX(0);
  }

  /* Dim overlay behind open sidebar */
  .sidebar-overlay {
    display: none;
    position: fixed;
    inset: 56px 0 0 0;
    background: rgba(0,0,0,0.3);
    z-index: 199;
  }

  .sidebar-overlay.show { display: block; }
}
```

**In HTML topbar — add hamburger button before the logo:**
```html
<button class="btn-hamburger" onclick="toggleSidebar()" id="hamburgerBtn">☰</button>
```

**Add overlay div just before `<nav class="sidebar">`:**
```html
<div class="sidebar-overlay" id="sidebarOverlay" onclick="closeSidebar()"></div>
```

**In JS — add these two functions:**
```js
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('show');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('show');
}
```

**In the existing `navigate()` function — add `closeSidebar()` at the top:**
```js
function navigate(item) {
  closeSidebar(); // close sidebar on mobile after nav tap
  // ... rest of existing code unchanged
}
```

### After this change
- Desktop/tablet: identical to current, no visual difference
- Mobile: hamburger icon in topbar, sidebar hidden by default, tap to open, tap nav item or dim overlay to close
- No backend changes, no other files touched
- Push and redeploy after this change

---

## Next Session — Task 2: CRM Module

### What we're building
A financial and milestone tracking layer on top of the existing Client + Project system. Everything lives per-project. Department heads can manage their own project's data; Management sees everything and raises invoices.

### Business rules agreed
- Invoices: raised by Management. Department Heads can raise with Management permission (same `APPROVAL_APPROVE_MGMT` pattern — if dept head raises, it goes pending until MGMT confirms).
- Invoice format: HTML email (same as existing notification system). Also stored as a record in the system.
- Expenses: tracked per project as line items (category, description, amount). Both planned and actual.
- Milestones/checkpoints: optional per project. Department creates them dynamically if they want. Each milestone has a name, % weight, and completion status. Project `progress_pct` auto-calculates from completed milestone weights when milestones exist.
- Payment: tracked as installments per project. Each installment has an amount, expected date, status (Pending / Received / Overdue), and received date.
- Department-wise clients: clients are already assignable to departments. CRM data is scoped — dept heads see financials for projects in their department only.

### New sheets to add (3 sheets)

**`ProjectMilestones`**
```
mst_id | prj_id | dept_id | title | description | weight_pct | status | completed_by_emp_id | completed_at | created_by_emp_id | created_at | updated_at
```
- `weight_pct`: what % of the project this milestone represents (all milestones for a project should sum to 100 but system won't enforce — just display)
- `status`: `Pending` / `In Progress` / `Completed`

**`ProjectFinancials`**
```
fin_id | prj_id | agreed_price | currency | expenses | notes | created_by_emp_id | created_at | updated_at
```
- `agreed_price`: total contract value
- `currency`: default INR
- `expenses`: JSON array of expense line items — `[{category, description, amount, date, added_by_emp_id}]`
- Net margin is computed on read: `agreed_price - sum(expenses.amount)`

**`Invoices`**
```
inv_id | prj_id | cli_id | raised_by_emp_id | approved_by_emp_id | invoice_date | due_date | amount | description | milestones_included | status | sent_at | payment_received_at | notes | created_at | updated_at
```
- `status`: `Draft` / `Pending Approval` / `Sent` / `Paid` / `Overdue`
- `milestones_included`: JSON array of `mst_id` values included in this invoice
- `approved_by_emp_id`: populated when MGMT approves a dept-head-raised invoice

### New .gs file
**`CRM.gs`** — all CRM backend functions:

```
// Milestones
createMilestone(sessionToken, prjId, title, description, weightPct)
updateMilestone(sessionToken, mstId, updates)
completeMilestone(sessionToken, mstId)
getProjectMilestones(sessionToken, prjId)
deleteMilestone(sessionToken, mstId)   // only if Pending, by creator or MGMT

// Financials
setProjectFinancials(sessionToken, prjId, agreedPrice, currency, notes)
addExpense(sessionToken, prjId, category, description, amount, date)
removeExpense(sessionToken, prjId, expenseIndex)
getProjectFinancials(sessionToken, prjId)   // returns financials + computed net margin

// Invoices
createInvoice(sessionToken, prjId, amount, description, dueDate, milestoneIds)
approveInvoice(sessionToken, invId)         // MGMT only
sendInvoice(sessionToken, invId)            // sends HTML email to client contact
markInvoicePaid(sessionToken, invId, receivedDate)
getProjectInvoices(sessionToken, prjId)
getAllInvoices(sessionToken)                 // MGMT only — all invoices across projects
```

### New .html pages (2 pages)

**`project-financials.html`** — accessible to DEPT_HEAD (own dept) and MGMT
- Project header: name, client, status, agreed price, total expenses, net margin (big numbers at top)
- Milestones section: list with progress bar, add/complete/delete buttons
- Expenses section: line item table, add expense form
- Invoices section: list of invoices with status badges, raise invoice button

**`invoice-detail.html`** — accessible to MGMT (approve/send) and DEPT_HEAD (view own)
- Invoice header: client name, project, amount, status, dates
- Milestone breakdown: which milestones are covered
- Action buttons: Approve (MGMT), Send (MGMT), Mark Paid (MGMT)
- HTML preview of the invoice email before sending

### RBAC — new action codes to add to `Auth.gs` PERMISSIONS
```js
CRM_VIEW_DEPT:    ['DEPT_HEAD', 'MGMT'],   // view financials for own dept projects
CRM_EDIT_DEPT:    ['DEPT_HEAD', 'MGMT'],   // add milestones, expenses for own dept
CRM_MANAGE:       ['MGMT'],                // approve invoices, view all, set agreed price
```

### Page routing — add to `Code.gs`
```js
// DEPT_PAGES (add):
'project-financials': 'project-financials'

// MGMT_PAGES (add):
'invoice-detail': 'invoice-detail'
```

### Sidebar nav — add to `app.html` NAV array

Under the "Department" section (DEPT_HEAD + MGMT):
```js
{ id: 'project-financials', label: 'Project Financials', icon: '💰', page: 'project-financials', roles: ['DEPT_HEAD','MGMT'] }
```

Under the "Management" section (MGMT only):
```js
{ id: 'invoices', label: 'Invoices', icon: '🧾', page: 'invoice-detail', roles: ['MGMT'] }
```

### Setup changes
Add 3 new sheet headers to `Setup.gs` `SHEET_HEADERS` object and add them to `SHEET_NAMES` in `Config.gs`.

New `ID_CONFIG` entries in `Config.gs`:
```js
PROJECT_MILESTONES: { prefix: 'MST-', digits: 3 },
PROJECT_FINANCIALS: { prefix: 'FIN-', digits: 3 },
INVOICES:           { prefix: 'INV-', digits: 3 }
```

Run `createAllSheets()` again after pushing — it skips existing sheets and only creates the 3 new ones.

### Invoice email template
HTML invoice sent to `client.contact_email`. Shows:
- Company name / logo placeholder
- Invoice number, date, due date
- Client name and contact
- Project name
- Line: milestones covered (names + weight %)
- Amount due
- Payment instructions (static text from Config sheet — add `PAYMENT_INSTRUCTIONS` config key)
- Footer

---

## Architecture Reminder

- **Auth model**: Apps Script `USER_ACCESSING`. No OAuth client ID needed.
- **Session model**: UUID token in `CacheService` (8h TTL), embedded in `app.html`.
- **Page routing**: `getPageContent(pageName, sessionToken)` in `Code.gs`. EMPLOYEE → public pages. DEPT_HEAD → + dept pages. MGMT → + mgmt pages.
- **Response envelope**: always `{ success: true, data: ... }` or `{ success: false, error: '...', message: '...' }`.
- **ID generation**: `generateId(sheetKey)` with `LockService` — always wrap writes in `LockService.getScriptLock()`.
- **Never** use `SpreadsheetApp.getActiveSpreadsheet()` — always `getSpreadsheet()` from `Config.gs`.
