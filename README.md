# CWMS — Company Work Management System

An internal work management platform built on Google Apps Script and Google Sheets. It tracks employees, clients, projects, tasks, daily reports, issue tickets, approvals, cross-department requests, and weekly sprints — all accessible via a role-scoped web app with Google account authentication.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Database | Google Sheets (17 sheets, one master spreadsheet) |
| Backend | Google Apps Script (V8 runtime) |
| Frontend | Apps Script HTML Service |
| Auth | Google Identity Services (GIS) JWT |
| File Storage | Google Drive (per-client folders) |
| Email | MailApp (with quota management) |
| Scheduled Jobs | Apps Script Time-based Triggers |

---

## Folder Structure

```
cwms/
├── src/                    # All Apps Script .gs files and HTML templates
│   ├── Code.gs             # Web app entry point (doGet)
│   ├── Config.gs           # Constants, sheet names, role codes
│   ├── Utils.gs            # ID generation, validators, date helpers
│   ├── Seed.gs             # Phase 0 seed data (departments, config defaults)
│   └── ...                 # Added phase by phase
├── setup/
│   ├── 00-dev-environment.md   # One-time dev environment setup guide
│   ├── 01-sheet-headers.md     # Headers for all 17 Sheets tabs
│   └── 02-script-properties.md # Script Properties reference
├── .kiro/steering/         # Architecture and planning documents
├── .clasp.json             # clasp config (scriptId + rootDir)
├── appsscript.json         # Apps Script manifest
├── package.json            # npm scripts for clasp
└── README.md               # This file
```

---

## Setup

See [`setup/00-dev-environment.md`](setup/00-dev-environment.md) for the full step-by-step guide.

Short version:
1. `npm install -g @google/clasp` then `clasp login`
2. `clasp create --type standalone --title "CWMS"` — copy the scriptId into `.clasp.json`
3. Set `SPREADSHEET_ID` Script Property in the Apps Script project
4. Create 17 sheet tabs per `setup/01-sheet-headers.md`
5. `npm run push` to upload code
6. Run `runPhase0Setup()` from Apps Script editor to seed data

---

## Development Workflow

```bash
npm run push    # Push local src/ changes to Apps Script
npm run pull    # Pull latest from Apps Script
npm run logs    # View execution logs
```

---

## Build Status

| Phase | Name | Status |
|-------|------|--------|
| 0 | Foundation & Infrastructure | 🔄 In Progress |
| 1 | Authentication & Sessions | 🔲 Not Started |
| 2 | Employee & Department Management | 🔲 Not Started |
| 3 | Client & Project Management | 🔲 Not Started |
| 4 | Task Management | 🔲 Not Started |
| 5–12 | ... | 🔲 Not Started |

---

## Key Reference Values

| Item | Value |
|------|-------|
| System Gmail | radhvi.in@gmail.com |
| Dev Spreadsheet | [Open](https://docs.google.com/spreadsheets/d/1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo/edit) |
| OAuth Client ID | `7624272042-t5b6nu9pesu3hur8b60g802rg028gjbk.apps.googleusercontent.com` |
