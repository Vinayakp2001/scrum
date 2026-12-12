/**
 * CWMS — Reports.gs
 * Employee daily summary reports — one per employee per day.
 *
 * Public entry points (called from client via google.script.run):
 *   submitDailyReport(sessionToken, reportData)
 *   getMyDailyReport(sessionToken, date)
 *   getDeptReportStatus(sessionToken)
 *   getAllDailyReports(sessionToken, date)
 *
 * Phase 5 — Daily Reporting
 */

// ---------------------------------------------------------------------------
// submitDailyReport(sessionToken, reportData)
// One per employee per day. Rejects duplicates.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} reportData - {
 *   planned_today, completed_today, remaining,
 *   major_achievements?, blockers?, tomorrows_plan?
 * }
 */
function submitDailyReport(sessionToken, reportData) {
  const authResult = _requireAuth(sessionToken, 'REPORT_SUBMIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  try {
    validateRequired(reportData, ['planned_today', 'completed_today', 'remaining']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  const today = getToday();
  const sheet = _getSheet(SHEET_NAMES.DAILY_REPORTS);

  // Enforce one report per employee per day
  if (_reportExistsToday(sheet, employee.emp_id, today)) {
    return errorResponse('CONFLICT', `You have already submitted a daily report for today (${today}).`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rptId = generateId('DAILY_REPORTS');
    const now   = getNow();

    sheet.appendRow([
      rptId,
      employee.emp_id,
      today,
      reportData.planned_today.trim(),
      reportData.completed_today.trim(),
      reportData.remaining.trim(),
      safeGet(reportData, 'major_achievements', ''),
      safeGet(reportData, 'blockers', ''),
      safeGet(reportData, 'tomorrows_plan', ''),
      now    // submitted_at
    ]);

    console.log('[Reports] ' + rptId + ' submitted by ' + employee.emp_id + ' for ' + today);
    return successResponse({ rpt_id: rptId, report_date: today, message: 'Daily report submitted.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getMyDailyReport(sessionToken, date)
// Returns the authenticated employee's report for a given date.
// date defaults to today if not supplied.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} [date] - YYYY-MM-DD (defaults to today)
 */
function getMyDailyReport(sessionToken, date) {
  const authResult = _requireAuth(sessionToken, 'REPORT_SUBMIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const targetDate = date ? String(date).slice(0, 10) : getToday();
  const sheet      = _getSheet(SHEET_NAMES.DAILY_REPORTS);
  const data       = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse(null);

  const headers  = data[0];
  const empCol   = headers.indexOf('emp_id');
  const dateCol  = headers.indexOf('report_date');

  for (let i = 1; i < data.length; i++) {
    if (
      data[i][empCol]  === employee.emp_id &&
      String(data[i][dateCol]).slice(0, 10) === targetDate
    ) {
      return successResponse(_rowToObject(headers, data[i]));
    }
  }

  return successResponse(null); // not submitted yet
}

// ---------------------------------------------------------------------------
// getDeptReportStatus(sessionToken)
// DEPT_HEAD or MGMT — returns today's submission status for the department.
// Returns array of { emp_id, full_name, submitted: bool, rpt_id? }
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getDeptReportStatus(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const today = getToday();

  // Get employees in dept
  const empSheet  = _getSheet(SHEET_NAMES.EMPLOYEES);
  const empData   = empSheet.getDataRange().getValues();
  if (empData.length < 2) return successResponse([]);

  const empHeaders = empData[0];
  const deptTeam   = [];
  for (let i = 1; i < empData.length; i++) {
    const e = _rowToObject(empHeaders, empData[i]);
    if (e.employment_status !== EMPLOYMENT_STATUS.ACTIVE) continue;
    // DEPT_HEAD: own dept; MGMT: all
    if (employee.role_code === ROLES.DEPT_HEAD && e.dept_id !== employee.dept_id) continue;
    deptTeam.push({ emp_id: e.emp_id, full_name: e.full_name, dept_id: e.dept_id });
  }

  // Build a map of who has submitted today
  const rptSheet = _getSheet(SHEET_NAMES.DAILY_REPORTS);
  const rptData  = rptSheet.getDataRange().getValues();
  const submitted = {}; // emp_id → rpt_id

  if (rptData.length > 1) {
    const rptH    = rptData[0];
    const rEmpCol = rptH.indexOf('emp_id');
    const rDateCol= rptH.indexOf('report_date');
    const rIdCol  = rptH.indexOf('rpt_id');
    for (let i = 1; i < rptData.length; i++) {
      if (String(rptData[i][rDateCol]).slice(0, 10) === today) {
        submitted[rptData[i][rEmpCol]] = rptData[i][rIdCol];
      }
    }
  }

  const result = deptTeam.map(e => ({
    emp_id:    e.emp_id,
    full_name: e.full_name,
    dept_id:   e.dept_id,
    submitted: !!submitted[e.emp_id],
    rpt_id:    submitted[e.emp_id] || null
  }));

  return successResponse(result);
}

// ---------------------------------------------------------------------------
// getAllDailyReports(sessionToken, date)
// MGMT only — all employees' reports for a given date.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} [date] - YYYY-MM-DD (defaults to today)
 */
function getAllDailyReports(sessionToken, date) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_MGMT');
  if (!authResult.success) return authResult;

  const targetDate = date ? String(date).slice(0, 10) : getToday();
  const sheet      = _getSheet(SHEET_NAMES.DAILY_REPORTS);
  const data       = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const dateCol = headers.indexOf('report_date');
  const reports = [];

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][dateCol]).slice(0, 10) === targetDate) {
      reports.push(_rowToObject(headers, data[i]));
    }
  }

  return successResponse(reports);
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

function _reportExistsToday(sheet, empId, today) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return false;
  const headers = data[0];
  const empCol  = headers.indexOf('emp_id');
  const dateCol = headers.indexOf('report_date');
  for (let i = 1; i < data.length; i++) {
    if (data[i][empCol] === empId && String(data[i][dateCol]).slice(0, 10) === today) {
      return true;
    }
  }
  return false;
}
