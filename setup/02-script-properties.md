# CWMS — Script Properties Reference

All sensitive config and environment-specific values are stored in Apps Script Script Properties, never in code.

**How to set:** Apps Script editor → Project Settings (gear icon) → Script Properties → Add script property.

---

## Required Properties

| Key | Description | Example Value | When to Set |
|-----|-------------|---------------|-------------|
| `SPREADSHEET_ID` | Master Google Spreadsheet ID | `1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo` | Phase 0 — before running seed |
| `GOOGLE_CLIENT_ID` | GIS OAuth Client ID for login | `7624272042-t5b6nu9pesu3hur8b60g802rg028gjbk.apps.googleusercontent.com` | Phase 1 — before deploying auth |

---

## Runtime-Managed Properties (set by the system itself)

| Key | Description | Managed By |
|-----|-------------|------------|
| `EMAIL_QUOTA_USED` | Number of emails sent today | Notifications.gs — incremented on each send |
| `EMAIL_QUOTA_DATE` | Date of current quota count (YYYY-MM-DD) | Notifications.gs — resets counter when date changes |
| `SYSTEM_VERSION` | Deployed version string | Updated on each deployment |

---

## Development vs Production

The only change between dev and production environments is the value of `SPREADSHEET_ID`.

- **Dev:** `1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo` (test spreadsheet)
- **Production:** Set only after explicit client approval — never use production ID in development scripts

---

## Notes

- Script Properties persist across deployments — you set them once per Apps Script project.
- If you create a new Apps Script project (e.g. for staging), set all Required Properties again.
- Never store these values in `.gs` files, `.html` files, or commit them to git.
