/**
 * CWMS — Config.gs
 * Central configuration constants and Script Properties access.
 * All sheet names, role codes, status values, and system constants live here.
 * Never hardcode these values anywhere else in the codebase.
 */

// ---------------------------------------------------------------------------
// SHEET NAMES — exact tab names in the Google Spreadsheet
// ---------------------------------------------------------------------------
const SHEET_NAMES = {
  DEPARTMENTS:          'Departments',
  EMPLOYEES:            'Employees',
  CLIENTS:              'Clients',
  PROJECTS:             'Projects',
  PROJECT_DEPARTMENTS:  'ProjectDepartments',
  TASKS:                'Tasks',
  TASK_UPDATES:         'TaskUpdates',
  DAILY_REPORTS:        'DailyReports',
  ISSUE_TICKETS:        'IssueTickets',
  APPROVALS:            'Approvals',
  APPROVAL_HISTORY:     'ApprovalHistory',
  CROSS_DEPT_REQUESTS:  'CrossDeptRequests',
  WEEKLY_SPRINTS:       'WeeklySprints',
  SPRINT_TASKS:         'SprintTasks',
  NOTIFICATIONS_QUEUE:  'NotificationsQueue',
  CONFIG:               'Config',
  CACHE:                'Cache',
  PROJECT_MILESTONES:   'ProjectMilestones',
  PROJECT_FINANCIALS:   'ProjectFinancials',
  INVOICES:             'Invoices'
};

// ---------------------------------------------------------------------------
// SCRIPT PROPERTY KEYS — all keys stored in Apps Script Script Properties
// ---------------------------------------------------------------------------
const SCRIPT_PROPERTY_KEYS = {
  SPREADSHEET_ID:   'SPREADSHEET_ID',
  GOOGLE_CLIENT_ID: 'GOOGLE_CLIENT_ID',
  SYSTEM_VERSION:   'SYSTEM_VERSION',
  EMAIL_QUOTA_USED: 'EMAIL_QUOTA_USED',   // tracked daily
  EMAIL_QUOTA_DATE: 'EMAIL_QUOTA_DATE'    // date of last quota reset
};

// ---------------------------------------------------------------------------
// ROLE CODES — must match role_code values in Employees sheet exactly
// ---------------------------------------------------------------------------
const ROLES = {
  MANAGEMENT: 'MGMT',
  DEPT_HEAD:  'DEPT_HEAD',
  EMPLOYEE:   'EMPLOYEE'
};

// ---------------------------------------------------------------------------
// TASK STATUS VALUES — must match status values in Tasks sheet exactly
// ---------------------------------------------------------------------------
const TASK_STATUS = {
  NOT_STARTED:  'Not Started',
  IN_PROGRESS:  'In Progress',
  ON_HOLD:      'On Hold',
  BLOCKED:      'Blocked',
  IN_REVIEW:    'In Review',
  COMPLETED:    'Completed',
  CANCELLED:    'Cancelled'
};

// ---------------------------------------------------------------------------
// TASK PRIORITY VALUES
// ---------------------------------------------------------------------------
const PRIORITY = {
  CRITICAL: 'Critical',
  HIGH:     'High',
  MEDIUM:   'Medium',
  LOW:      'Low'
};

// ---------------------------------------------------------------------------
// APPROVAL TIER VALUES
// ---------------------------------------------------------------------------
const APPROVAL_TIER = {
  NONE:       'None',
  DEPARTMENT: 'Department',
  MANAGEMENT: 'Management'
};

// ---------------------------------------------------------------------------
// APPROVAL STATUS VALUES
// ---------------------------------------------------------------------------
const APPROVAL_STATUS = {
  NA:               'N/A',
  PENDING:          'Pending',
  APPROVED:         'Approved',
  CHANGES_REQUIRED: 'Changes Required',
  REJECTED:         'Rejected'
};

// ---------------------------------------------------------------------------
// EMPLOYMENT STATUS VALUES
// ---------------------------------------------------------------------------
const EMPLOYMENT_STATUS = {
  ACTIVE:   'Active',
  INACTIVE: 'Inactive',
  ON_LEAVE: 'On Leave'
};

// ---------------------------------------------------------------------------
// TICKET STATUS VALUES
// ---------------------------------------------------------------------------
const TICKET_STATUS = {
  OPEN:         'Open',
  UNDER_REVIEW: 'Under Review',
  ACTION_TAKEN: 'Action Taken',
  RESOLVED:     'Resolved',
  REJECTED:     'Rejected'
};

// ---------------------------------------------------------------------------
// NOTIFICATION TYPES
// ---------------------------------------------------------------------------
const NOTIFICATION_TYPE = {
  TASK_ASSIGNED:        'TASK_ASSIGNED',
  TASK_OVERDUE:         'TASK_OVERDUE',
  TICKET_RAISED:        'TICKET_RAISED',
  TICKET_RESOLVED:      'TICKET_RESOLVED',
  APPROVAL_NEEDED:      'APPROVAL_NEEDED',
  APPROVAL_DECISION:    'APPROVAL_DECISION',
  CDR_RECEIVED:         'CDR_RECEIVED',
  CDR_DECISION:         'CDR_DECISION',
  REPORT_REMINDER:      'REPORT_REMINDER',
  WEEKLY_SUMMARY:       'WEEKLY_SUMMARY'
};

// ---------------------------------------------------------------------------
// NOTIFICATION STATUS VALUES
// ---------------------------------------------------------------------------
const NOTIFICATION_STATUS = {
  PENDING:        'Pending',
  SENT:           'Sent',
  FAILED:         'Failed',
  QUOTA_FALLBACK: 'QuotaFallback'
};

// ---------------------------------------------------------------------------
// ID PREFIXES AND DIGIT WIDTHS — used by generateId() in Utils.gs
// ---------------------------------------------------------------------------
const ID_CONFIG = {
  DEPARTMENTS:         { prefix: 'DEPT-', digits: 2 },
  EMPLOYEES:           { prefix: 'EMP-',  digits: 3 },
  CLIENTS:             { prefix: 'CLI-',  digits: 3 },
  PROJECTS:            { prefix: 'PRJ-',  digits: 3 },
  TASKS:               { prefix: 'TSK-',  digits: 4 },
  TASK_UPDATES:        { prefix: 'UPD-',  digits: 4 },
  DAILY_REPORTS:       { prefix: 'RPT-',  digits: 4 },
  ISSUE_TICKETS:       { prefix: 'TKT-',  digits: 3 },
  APPROVALS:           { prefix: 'APR-',  digits: 3 },
  APPROVAL_HISTORY:    { prefix: 'APH-',  digits: 4 },
  CROSS_DEPT_REQUESTS: { prefix: 'CDR-',  digits: 3 },
  WEEKLY_SPRINTS:      { prefix: 'SPR-',  digits: 3 },
  NOTIFICATIONS_QUEUE: { prefix: 'NTF-',  digits: 4 },
  PROJECT_MILESTONES:  { prefix: 'MST-',  digits: 3 },
  PROJECT_FINANCIALS:  { prefix: 'FIN-',  digits: 3 },
  INVOICES:            { prefix: 'INV-',  digits: 3 }
};

// ---------------------------------------------------------------------------
// MILESTONE STATUS VALUES
// ---------------------------------------------------------------------------
const MILESTONE_STATUS = {
  PENDING:     'Pending',
  IN_PROGRESS: 'In Progress',
  COMPLETED:   'Completed'
};

// ---------------------------------------------------------------------------
// INVOICE STATUS VALUES
// ---------------------------------------------------------------------------
const INVOICE_STATUS = {
  DRAFT:            'Draft',
  PENDING_APPROVAL: 'Pending Approval',
  SENT:             'Sent',
  PAID:             'Paid',
  OVERDUE:          'Overdue'
};

// ---------------------------------------------------------------------------
// CONFIG SHEET DEFAULTS — seeded into the Config sheet by Seed.gs
// ---------------------------------------------------------------------------
const CONFIG_DEFAULTS = [
  { key: 'WORK_WEEK_START',                value: 'Monday',                              description: 'First day of work week' },
  { key: 'WORK_WEEK_END',                  value: 'Friday',                              description: 'Last day of work week' },
  { key: 'TIMEZONE',                       value: 'Asia/Kolkata',                        description: 'System timezone for all triggers' },
  { key: 'DAILY_REPORT_DEADLINE_TIME',     value: '17:30',                               description: '5:30 PM IST — reminder fires after this' },
  { key: 'WEEKLY_SUMMARY_DAY',             value: 'Friday',                              description: 'Day for weekly management summary email' },
  { key: 'WEEKLY_SUMMARY_TIME',            value: '18:00',                               description: '6:00 PM IST — weekly summary send time' },
  { key: 'NOTIFICATION_BATCH_INTERVAL_MINS', value: '60',                                description: 'How often the notification trigger runs (minutes)' },
  { key: 'DEFAULT_MGMT_OVERSIGHT_EMP_ID',  value: '',                                    description: 'Default management owner for new tasks — set after first MGMT employee is created' },
  { key: 'CDR_RESPONSE_DEADLINE_HOURS',    value: '24',                                  description: 'Hours to respond to a cross-dept request' },
  { key: 'SESSION_EXPIRY_HOURS',           value: '8',                                   description: 'Session token lifetime in hours' },
  { key: 'GOOGLE_CLIENT_ID',               value: '7624272042-t5b6nu9pesu3hur8b60g802rg028gjbk.apps.googleusercontent.com', description: 'GIS OAuth Client ID' },
  { key: 'SYSTEM_VERSION',                 value: '1.0.0',                               description: 'Deployed system version' },
  { key: 'PAYMENT_INSTRUCTIONS',          value: 'Please transfer payment to the account details shared separately. Reference your invoice number in the transfer description.', description: 'Static payment instructions shown on invoice emails' },
  { key: 'APPROVAL_TIER_RULES',            value: JSON.stringify([
      { condition: 'task_type=Internal AND priority=Low',      tier: 'None' },
      { condition: 'task_type=Internal AND priority=Medium',   tier: 'None' },
      { condition: 'task_type=Internal AND priority=High',     tier: 'Department' },
      { condition: 'task_type=Internal AND priority=Critical', tier: 'Department' },
      { condition: 'task_type=Client AND priority=Low',        tier: 'Department' },
      { condition: 'task_type=Client AND priority=Medium',     tier: 'Department' },
      { condition: 'task_type=Client AND priority=High',       tier: 'Management' },
      { condition: 'task_type=Client AND priority=Critical',   tier: 'Management' },
      { condition: 'is_milestone=true',                        tier: 'Management' }
    ]),
    description: 'JSON rules for auto-suggesting approval tier at task creation'
  }
];

// ---------------------------------------------------------------------------
// getSpreadsheet() — opens the master spreadsheet from Script Properties
// Call this once per execution and pass the spreadsheet around; don't re-open.
// ---------------------------------------------------------------------------
function getSpreadsheet() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty(SCRIPT_PROPERTY_KEYS.SPREADSHEET_ID);
  if (!spreadsheetId) {
    throw new Error('SPREADSHEET_ID Script Property is not set. Run setup first.');
  }
  return SpreadsheetApp.openById(spreadsheetId);
}

// ---------------------------------------------------------------------------
// getConfigValue(key) — reads a single value from the Config sheet
// Returns null if the key is not found.
// ---------------------------------------------------------------------------
function getConfigValue(key) {
  const sheet = _getSheet(SHEET_NAMES.CONFIG);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === key) return data[i][1];
  }
  return null;
}

// ---------------------------------------------------------------------------
// suggestApprovalTier(taskType, priority, isMilestone)
// Reads APPROVAL_TIER_RULES from Config sheet and returns the matching tier.
// Returns 'None' if no rule matches.
// ---------------------------------------------------------------------------
function suggestApprovalTier(taskType, priority, isMilestone) {
  if (isMilestone) return APPROVAL_TIER.MANAGEMENT;

  const rulesJson = getConfigValue('APPROVAL_TIER_RULES');
  if (!rulesJson) return APPROVAL_TIER.NONE;

  let rules;
  try {
    rules = JSON.parse(rulesJson);
  } catch (e) {
    console.error('[Config] Failed to parse APPROVAL_TIER_RULES: ' + e.message);
    return APPROVAL_TIER.NONE;
  }

  for (const rule of rules) {
    const cond = rule.condition;
    const typeMatch  = cond.includes('task_type=' + taskType);
    const prioMatch  = cond.includes('priority=' + priority);
    const milestoneRule = cond.includes('is_milestone=true');

    if (milestoneRule) continue; // already handled above

    if (typeMatch && prioMatch) return rule.tier;
  }

  return APPROVAL_TIER.NONE;
}
// ---------------------------------------------------------------------------
// setConfigValue(key, value)
// Upserts a key/value row in the Config sheet (used by finishSetup()).
// ---------------------------------------------------------------------------
function setConfigValue(key, value) {
  const sheet = _getSheet(SHEET_NAMES.CONFIG);
  const data  = sheet.getDataRange().getValues();
  const headers = data[0] || [];
  const keyCol = headers.indexOf('config_key');
  const valCol = headers.indexOf('config_value');
  const updCol = headers.indexOf('updated_at');

  for (let i = 1; i < data.length; i++) {
    if (data[i][keyCol === -1 ? 0 : keyCol] === key) {
      const row = i + 1;
      sheet.getRange(row, (valCol === -1 ? 1 : valCol) + 1).setValue(value);
      if (updCol !== -1) sheet.getRange(row, updCol + 1).setValue(getNow());
      console.log('[Config] Updated ' + key + ' = ' + value);
      return;
    }
  }

  // Key not present — append a new row
  const newRow = [];
  for (let c = 0; c < headers.length; c++) newRow.push('');
  newRow[keyCol === -1 ? 0 : keyCol]     = key;
  newRow[valCol === -1 ? 1 : valCol]     = value;
  newRow[updCol === -1 ? headers.length - 1 : updCol] = getNow();
  sheet.appendRow(newRow);
  console.log('[Config] Appended ' + key + ' = ' + value);
}
