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
