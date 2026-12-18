/**
 * CWMS — Seed.gs
 * Seeds initial data into the spreadsheet after Phase 0 sheet structure is created.
 *
 * Run runPhase0Setup() once from the Apps Script editor after:
 *   1. All 17 sheets have been created with correct headers
 *   2. SPREADSHEET_ID Script Property is set
 *
 * Safe to re-run only if sheets are empty — it checks before inserting.
 */

// ---------------------------------------------------------------------------
// runPhase0Setup()
// Master Phase 0 setup function. Run this once from Apps Script editor.
// ---------------------------------------------------------------------------
function runPhase0Setup() {
  console.log('[Seed] Starting Phase 0 setup...');

  try {
    seedDepartments();
    seedConfigSheet();
    console.log('[Seed] Phase 0 setup complete. All sheets seeded successfully.');
  } catch (e) {
    console.error('[Seed] Phase 0 setup failed: ' + e.message);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// seedDepartments()
// Inserts the 4 initial departments into the Departments sheet.
// Field order matches 05-database-schema.md exactly:
// dept_id | dept_name | dept_abbreviation | dept_head_emp_id | description | created_at
// ---------------------------------------------------------------------------
function seedDepartments() {
  const sheet = _getSheet(SHEET_NAMES.DEPARTMENTS);

  // Check if already seeded
  const existing = sheet.getLastRow();
  if (existing > 1) {
    console.log('[Seed] Departments sheet already has data — skipping seed.');
    return;
  }

  const now = getNow();

  const departments = [
    ['DEPT-01', 'Management',   'MGMT', '', 'Company leadership, strategy, and oversight', now],
    ['DEPT-02', 'Development',  'DEV',  '', 'Software and technical product development',  now],
    ['DEPT-03', 'Design',       'DES',  '', 'UI/UX, graphics, and creative assets',        now],
    ['DEPT-04', 'Operations',   'OPS',  '', 'Day-to-day operations, support, and delivery', now]
  ];

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet.getRange(2, 1, departments.length, departments[0].length).setValues(departments);
    console.log('[Seed] Departments seeded: DEPT-01 through DEPT-04.');
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// diagnoseDepartments()
// Self-contained diagnostic — bypasses all helpers, reports what's wrong.
// Run this FIRST if resetDepartments() throws "An unknown error".
// ---------------------------------------------------------------------------
function diagnoseDepartments() {
  const results = [];

  // 1. Check SPREADSHEET_ID Script Property
  try {
    const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    results.push('SPREADSHEET_ID = ' + (id || '*** NOT SET ***'));
  } catch (e) {
    results.push('SPREADSHEET_ID check failed: ' + e.message);
  }

  // 2. Try opening the spreadsheet
  let ss;
  try {
    const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!id) {
      results.push('Cannot open spreadsheet — SPREADSHEET_ID is blank.');
    } else {
      ss = SpreadsheetApp.openById(id);
      results.push('Spreadsheet opened OK: ' + ss.getName());
    }
  } catch (e) {
    results.push('SpreadsheetApp.openById failed: ' + e.message);
  }

  // 3. List all sheet tab names
  if (ss) {
    try {
      const names = ss.getSheets().map(s => s.getName());
      results.push('Sheets found (' + names.length + '): ' + names.join(', '));
    } catch (e) {
      results.push('Could not list sheets: ' + e.message);
    }
  }

  // 4. Try accessing the Departments sheet directly
  if (ss) {
    try {
      const sheet = ss.getSheetByName('Departments');
      if (!sheet) {
        results.push('Departments sheet: *** NOT FOUND — check tab name ***');
      } else {
        const lastRow = sheet.getLastRow();
        results.push('Departments sheet found. Rows (incl header): ' + lastRow);
        if (lastRow > 1) {
          const data = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
          data.forEach((row, i) => results.push('  Row ' + (i + 2) + ': ' + row.join(' | ')));
        }
      }
    } catch (e) {
      results.push('Departments sheet access failed: ' + e.message);
    }
  }

  const output = results.join('\n');
  console.log('[Diag]\n' + output);
  return output;
}

// ---------------------------------------------------------------------------
// setScriptProperties()
// Sets all required Script Properties. Run once from terminal: clasp run setScriptProperties
// ---------------------------------------------------------------------------
function setScriptProperties() {
  PropertiesService.getScriptProperties().setProperties({
    'SPREADSHEET_ID':   '1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo',
    'GOOGLE_CLIENT_ID': '7624272042-t5b6nu9pesu3hur8b60g802rg028gjbk.apps.googleusercontent.com'
  });
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  console.log('[Setup] SPREADSHEET_ID = ' + id);
  return 'Script Properties set OK. SPREADSHEET_ID = ' + id;
}

// ---------------------------------------------------------------------------
// resetDepartments()
// Clears the Departments sheet and writes the correct 4 departments.
// Run ONCE from the Apps Script editor when the wrong departments are present.
// Field order: dept_id | dept_name | dept_abbreviation | dept_head_emp_id | description | created_at
// ---------------------------------------------------------------------------
function resetDepartments() {
  const sheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  const lastRow = sheet.getLastRow();

  // Clear all data rows (keep header row 1)
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
    console.log('[Seed] Cleared ' + (lastRow - 1) + ' existing department row(s).');
  }

  const now = getNow();

  const departments = [
    ['DEPT-01', 'Digital Growth',    'DG',   '', 'Social media management, content planning, digital marketing, campaign execution', now],
    ['DEPT-02', 'Client Operations', 'CO',   '', 'Sales, lead management, client acquisition, client communication, account operations', now],
    ['DEPT-03', 'Tech',              'TECH', '', 'Website development, technical implementation, maintenance, bug fixing, technical support', now],
    ['DEPT-04', 'Creative',          'CR',   '', 'Graphic design, social media posters, banners, advertisements, creative assets', now]
  ];

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet.getRange(2, 1, departments.length, departments[0].length).setValues(departments);
    console.log('[Seed] Departments reset: DEPT-01 Digital Growth, DEPT-02 Client Operations, DEPT-03 Tech, DEPT-04 Creative.');
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// seedConfigSheet()
// Inserts default config key-value pairs into the Config sheet.
// Field order: config_key | config_value | description | updated_at
// ---------------------------------------------------------------------------
function seedConfigSheet() {
  const sheet = _getSheet(SHEET_NAMES.CONFIG);

  // Check if already seeded
  const existing = sheet.getLastRow();
  if (existing > 1) {
    console.log('[Seed] Config sheet already has data — skipping seed.');
    return;
  }

  const now = getNow();

  const rows = CONFIG_DEFAULTS.map(item => [item.key, item.value, item.description, now]);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    console.log(`[Seed] Config sheet seeded with ${rows.length} default config entries.`);
  } finally {
    lock.releaseLock();
  }
}
