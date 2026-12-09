# CWMS — Dev Environment Setup Guide

Follow these steps in order. Do them once. After this, all development happens via `clasp push`.

---

## Step 1 — Install clasp

```bash
npm install -g @google/clasp
```

Verify:
```bash
clasp --version
```

---

## Step 2 — Login to clasp

```bash
clasp login
```

This opens a browser. Sign in with the **system owner Gmail account** (`radhvi.in@gmail.com`).

---

## Step 3 — Create the Apps Script project

```bash
clasp create --type standalone --title "CWMS"
```

This creates a new standalone Apps Script project and prints a `scriptId`.

**Copy the scriptId.** Open `.clasp.json` in this repo and replace `REPLACE_WITH_YOUR_SCRIPT_ID` with it.

---

## Step 4 — Set Script Properties

1. Open the Apps Script project: https://script.google.com
2. Find the CWMS project you just created
3. Click **Project Settings** (gear icon, left sidebar)
4. Scroll to **Script Properties** → click **Add script property**
5. Add this property:

| Property | Value |
|----------|-------|
| `SPREADSHEET_ID` | `1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo` |

---

## Step 5 — Create the spreadsheet sheets

Open the development spreadsheet:
https://docs.google.com/spreadsheets/d/1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo/edit

Create the following 17 sheet tabs with **exactly these names** (case-sensitive):

1. `Departments`
2. `Employees`
3. `Clients`
4. `Projects`
5. `ProjectDepartments`
6. `Tasks`
7. `TaskUpdates`
8. `DailyReports`
9. `IssueTickets`
10. `Approvals`
11. `ApprovalHistory`
12. `CrossDeptRequests`
13. `WeeklySprints`
14. `SprintTasks`
15. `NotificationsQueue`
16. `Config`
17. `Cache`

Then add headers to each sheet per `01-sheet-headers.md`.

---

## Step 6 — Push code to Apps Script

From the project root:
```bash
npm run push
```

This uploads all `.gs` files from the `src/` folder and `appsscript.json` to the Apps Script project.

---

## Step 7 — Run the seed function

1. Open the Apps Script editor: https://script.google.com
2. Open the CWMS project
3. In the function dropdown at the top, select `runPhase0Setup`
4. Click **Run**
5. Grant permissions if prompted

**Expected output in Execution Log:**
```
[Seed] Starting Phase 0 setup...
[Seed] Departments seeded: DEPT-01 through DEPT-04.
[Seed] Config sheet seeded with 13 default config entries.
[Seed] Phase 0 setup complete.
```

---

## Step 8 — Verify Phase 0

Check the spreadsheet:

- [ ] `Departments` sheet has 4 rows (DEPT-01 through DEPT-04) with correct headers
- [ ] `Config` sheet has 13 rows of default config values
- [ ] All other 15 sheets exist with their headers and are otherwise empty
- [ ] No errors in the Apps Script execution log

---

## Day-to-day development workflow

```bash
# After making code changes in src/:
npm run push

# To pull latest from Apps Script (if you edited online):
npm run pull

# To view recent logs:
npm run logs
```
