/**
 * CWMS — Setup.gs
 * One-time setup script. Run createAllSheets() from Apps Script editor ONCE.
 * Creates all 17 sheet tabs and sets their headers.
 * Safe to re-run — skips sheets that already exist.
 * DELETE this file after setup is confirmed complete.
 */

const SHEET_HEADERS = {
  Departments: [
    'dept_id','dept_name','dept_abbreviation','dept_head_emp_id','description','created_at'
  ],
  Employees: [
    'emp_id','full_name','google_email','google_sub','dept_id','designation',
    'dept_head_emp_id','role_code','employment_status','date_joined','notes','created_at','updated_at'
  ],
  Clients: [
    'cli_id','client_name','contact_person','contact_email','contact_phone',
    'business_description','services_provided','assigned_dept_ids','onboarding_date',
    'client_status','internal_notes','drive_folder_id','created_at','updated_at'
  ],
  Projects: [
    'prj_id','cli_id','project_name','description','start_date','expected_completion',
    'responsible_dept_ids','project_status','milestones','progress_pct',
    'remaining_deliverables','drive_folder_id','notes','created_by_emp_id','created_at','updated_at'
  ],
  ProjectDepartments: [
    'prj_id','dept_id','role_in_project','created_at'
  ],
  Tasks: [
    'tsk_id','title','description','task_type','cli_id','prj_id',
    'created_by_emp_id','assigned_emp_id','responsible_dept_id','mgmt_oversight_emp_id',
    'priority','start_date','deadline','status','progress_pct','approval_tier',
    'approval_status','current_approver_emp_id','is_cross_dept','parent_cdr_id',
    'dependencies','pending_reason','pending_reason_detail','created_at','updated_at'
  ],
  TaskUpdates: [
    'upd_id','tsk_id','update_date','updated_by_emp_id','work_completed_today',
    'progress_update','remaining_work','status_at_update','pending_reason','next_action','created_at'
  ],
  DailyReports: [
    'rpt_id','emp_id','report_date','planned_today','completed_today','remaining',
    'major_achievements','blockers','tomorrows_plan','submitted_at'
  ],
  IssueTickets: [
    'tkt_id','tsk_id','cli_id','raised_by_emp_id','dept_id','issue_category',
    'description','assigned_resolver_emp_id','mgmt_owner_emp_id','priority',
    'ticket_status','mgmt_remarks','action_taken','resolution','rejection_reason',
    'resolution_date','created_at','updated_at'
  ],
  Approvals: [
    'apr_id','tsk_id','requested_by_emp_id','approver_emp_id','approval_tier',
    'request_date','status','decision_date','comments'
  ],
  ApprovalHistory: [
    'aph_id','apr_id','action_by_emp_id','action','comments','timestamp'
  ],
  CrossDeptRequests: [
    'cdr_id','initiating_dept_id','receiving_dept_id','initiated_by_emp_id',
    'related_tsk_id','description','deadline','priority','status','child_tsk_id',
    'assigned_emp_id','accepted_by_emp_id','rejection_reason','created_at','updated_at'
  ],
  WeeklySprints: [
    'spr_id','dept_id','week_start_date','week_end_date','targets','status',
    'review_notes','created_by_emp_id','created_at'
  ],
  SprintTasks: [
    'spr_id','tsk_id','committed_by_emp_id','carry_forward','created_at'
  ],
  NotificationsQueue: [
    'ntf_id','recipient_emp_id','notification_type','subject','body','related_id',
    'priority','status','created_at','sent_at','failure_reason'
  ],
  Config: [
    'config_key','config_value','description','updated_at'
  ],
  Cache: [
    'cache_key','cache_value','computed_at','valid_until'
  ],
  ProjectMilestones: [
    'mst_id','prj_id','dept_id','title','description','weight_pct','status',
    'completed_by_emp_id','completed_at','created_by_emp_id','created_at','updated_at'
  ],
  ProjectFinancials: [
    'fin_id','prj_id','agreed_price','currency','expenses','notes',
    'created_by_emp_id','created_at','updated_at'
  ],
  Invoices: [
    'inv_id','prj_id','cli_id','raised_by_emp_id','approved_by_emp_id',
    'invoice_date','due_date','amount','description','milestones_included',
    'status','sent_at','payment_received_at','notes','created_at','updated_at'
  ]
};

/**
 * Creates only the 3 new CRM sheets.
 * Run this once after the initial 17 sheets already exist.
 */
function createCrmSheets() {
  // Set all required Script Properties on this project
  PropertiesService.getScriptProperties().setProperties({
    'SPREADSHEET_ID': '1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo',
    'GOOGLE_CLIENT_ID': '7624272042-t5b6nu9pesu3hur8b60g802rg028gjbk.apps.googleusercontent.com'
  });
  console.log('[Fix] SPREADSHEET_ID set: ' + PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'));
  console.log('[Fix] GOOGLE_CLIENT_ID set: ' + PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID'));
  const ss = getSpreadsheet();
  const CRM_SHEETS = {
    ProjectMilestones: [
      'mst_id','prj_id','dept_id','title','description','weight_pct','status',
      'completed_by_emp_id','completed_at','created_by_emp_id','created_at','updated_at'
    ],
    ProjectFinancials: [
      'fin_id','prj_id','agreed_price','currency','expenses','notes',
      'created_by_emp_id','created_at','updated_at'
    ],
    Invoices: [
      'inv_id','prj_id','cli_id','raised_by_emp_id','approved_by_emp_id',
      'invoice_date','due_date','amount','description','milestones_included',
      'status','sent_at','payment_received_at','notes','created_at','updated_at'
    ]
  };

  for (const [sheetName, headers] of Object.entries(CRM_SHEETS)) {
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      console.log('[Setup] Created sheet: ' + sheetName);
    } else {
      console.log('[Setup] Sheet already exists, updating headers: ' + sheetName);
    }
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  console.log('[Setup] CRM sheets done. Total sheets: ' + ss.getSheets().length);
}

/**
 * MASTER SETUP FUNCTION — run this once from Apps Script editor.
 * Does everything: sets Script Property, creates all sheets, seeds data.
 */
function runFullSetup() {
  console.log('[Setup] Starting full Phase 0 setup...');
  setSpreadsheetId();
  createAllSheets();
  seedDepartments();
  seedConfigSheet();
  console.log('[Setup] Full Phase 0 setup complete.');
}

/**
 * Sets the SPREADSHEET_ID Script Property. Run once before anything else.
 */
function setSpreadsheetId() {
  PropertiesService.getScriptProperties().setProperty(
    'SPREADSHEET_ID',
    '1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo'
  );
  console.log('[Setup] SPREADSHEET_ID set successfully.');
}

/**
 * Creates all 17 sheets and sets headers. Run once from Apps Script editor.
 */
function createAllSheets() {
  const ss = getSpreadsheet();
  let created = 0;
  let skipped = 0;

  for (const [sheetName, headers] of Object.entries(SHEET_HEADERS)) {
    let sheet = ss.getSheetByName(sheetName);

    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      console.log(`[Setup] Created sheet: ${sheetName}`);
      created++;
    } else {
      console.log(`[Setup] Sheet already exists, updating headers: ${sheetName}`);
      skipped++;
    }

    // Set headers on row 1
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

    // Bold and freeze the header row
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  // Delete the default "Sheet1" if it exists and is empty
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
    console.log('[Setup] Deleted default Sheet1.');
  }

  console.log(`[Setup] Done. Created: ${created}, already existed: ${skipped}. Total sheets: ${ss.getSheets().length}`);
}

/**
 * TEMPORARY — run once to set SPREADSHEET_ID on this project, then this function can be ignored.
 */
function fixScriptProperty() {
  PropertiesService.getScriptProperties().setProperty(
    'SPREADSHEET_ID',
    '1Snd5dA4EXaaiMRAwpmpHBnx57V39XEiXiobIClHJ5Bo'
  );
  const val = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  console.log('[Fix] SPREADSHEET_ID is now: ' + val);
}
// ---------------------------------------------------------------------------
// finishSetup()
// FINAL SETUP — run this ONCE from the Apps Script editor as the owner.
//   1. Sets DEFAULT_MGMT_OVERSIGHT_EMP_ID = EMP-001 in the Config sheet.
//   2. Registers all 6 time-based triggers via setupTriggers().
//
// NOTE — spreadsheet sharing is intentionally NOT done here. Drive service would
// add the sensitive `drive` scope to the consent screen every visiting
// employee sees under USER_ACCESSING. Share the sheet once instead via the
// Cloud Shell curl block or the Drive UI (see .kiro/steering/12-session-handoff.md).
//
// IMPORTANT — before the first run: open Setup.gs in the Apps Script editor and
// press Ctrl+S once. Saves made in the editor refresh Apps Script's scope
// detection, so the authorization popup for this run includes the new
// `script.scriptapp` (triggers) permission. API/clasp pushes alone do not.
// ---------------------------------------------------------------------------
function finishSetup() {
  const results = [];

  // --- 1. Set default mgmt oversight employee ---
  try {
    setConfigValue('DEFAULT_MGMT_OVERSIGHT_EMP_ID', 'EMP-001');
    results.push('CONFIG DEFAULT_MGMT_OVERSIGHT_EMP_ID = EMP-001');
  } catch (err) {
    results.push('CONFIG STEP ERROR — ' + err.message);
  }

  // --- 2. Register triggers ---
  try {
    results.push(setupTriggers());
  } catch (err) {
    results.push('TRIGGER STEP ERROR — ' + err.message);
  }

  // --- 3. Sharing reminder (manual one-time step, see handoff doc) ---
  results.push('SHARE REMINDER — share the spreadsheet as Editor with: ' +
    'amahawar082@gmail.com, prajapatbijendra7@gmail.com, ' +
    'vinayakpsarthi@gmail.com, yaduveermahawer@gmail.com ' +
    '(Cloud Shell curl block or Drive UI).');

  console.log('[Setup] finishSetup results:\n' + results.join('\n'));
  return results.join('\n');
}
