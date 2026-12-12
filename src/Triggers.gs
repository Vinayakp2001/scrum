/**
 * CWMS — Triggers.gs
 * All time-based trigger handler functions.
 *
 * Register triggers by running setupTriggers() once from the Apps Script editor.
 * Trigger schedule (Asia/Kolkata timezone — set in appsscript.json):
 *
 *   runNotificationBatch          — every 60 min (everyHours(1))
 *   checkOverdueAndDeadlines      — daily at 8:00 AM IST  (atHour(8))
 *   checkMissingReports           — daily at 6:00–7:00 PM IST (atHour(18))
 *   compileWeeklySummary          — every Friday 6:00 PM IST (atHour(18), onWeekDay FRIDAY)
 *   triggerRefreshDashboardCache  — every 30 min (everyMinutes(30))
 *   archiveOldData                — 1st of each month at 2:00 AM IST (onMonthDay(1), atHour(2))
 *
 * Total: 6 triggers — within the 20-trigger limit.
 * Estimated daily trigger runtime: ~20 min — within the 90-min/day budget.
 *
 * Phase 11 — Notifications & Automation
 */

// ---------------------------------------------------------------------------
// runNotificationBatch()
// Processes pending notifications from the NotificationsQueue sheet.
// Called every 60 minutes.
// ---------------------------------------------------------------------------
function runNotificationBatch() {
  try {
    console.log('[Triggers] runNotificationBatch started at ' + getNow());
    processPendingNotifications();
    console.log('[Triggers] runNotificationBatch completed.');
  } catch (err) {
    console.error('[Triggers] runNotificationBatch error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// checkOverdueAndDeadlines()
// Flags overdue tasks and queues TASK_OVERDUE notifications.
// Called daily at 8:00 AM IST.
// ---------------------------------------------------------------------------
function checkOverdueAndDeadlines() {
  console.log('[Triggers] checkOverdueAndDeadlines started at ' + getNow());

  try {
    const today   = getToday();
    const taskSheet  = _getSheet(SHEET_NAMES.TASKS);
    const taskData   = taskSheet.getDataRange().getValues();
    if (taskData.length < 2) return;

    const taskHeaders    = taskData[0];
    const tskIdCol       = taskHeaders.indexOf('tsk_id');
    const titleCol       = taskHeaders.indexOf('title');
    const statusCol      = taskHeaders.indexOf('status');
    const deadlineCol    = taskHeaders.indexOf('deadline');
    const assignedCol    = taskHeaders.indexOf('assigned_emp_id');
    const priorityCol    = taskHeaders.indexOf('priority');
    const mgmtCol        = taskHeaders.indexOf('mgmt_oversight_emp_id');

    // Load today's existing TASK_OVERDUE notifications to avoid duplicates
    const ntfSheet  = _getSheet(SHEET_NAMES.NOTIFICATIONS_QUEUE);
    const ntfData   = ntfSheet.getDataRange().getValues();
    const ntfHeaders = ntfData.length > 0 ? ntfData[0] : [];
    const ntfTypeCol    = ntfHeaders.indexOf('notification_type');
    const ntfRelatedCol = ntfHeaders.indexOf('related_id');
    const ntfCreatedCol = ntfHeaders.indexOf('created_at');

    const alreadyQueued = new Set();
    for (let i = 1; i < ntfData.length; i++) {
      if (ntfData[i][ntfTypeCol] !== NOTIFICATION_TYPE.TASK_OVERDUE) continue;
      const createdRaw = ntfData[i][ntfCreatedCol];
      const createdStr = createdRaw instanceof Date
        ? formatDate(createdRaw)
        : String(createdRaw || '').substring(0, 10);
      if (createdStr === today) {
        alreadyQueued.add(ntfData[i][ntfRelatedCol]);
      }
    }

    let queuedCount = 0;

    for (let i = 1; i < taskData.length; i++) {
      const status = taskData[i][statusCol];
      if ([TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(status)) continue;

      const dl    = taskData[i][deadlineCol];
      const dlStr = dl instanceof Date ? formatDate(dl) : String(dl || '').substring(0, 10);
      if (!dlStr || dlStr >= today) continue;

      const taskId   = taskData[i][tskIdCol];
      const title    = taskData[i][titleCol];
      const empId    = taskData[i][assignedCol];
      const priority = taskData[i][priorityCol];
      const mgmtId   = taskData[i][mgmtCol];

      if (alreadyQueued.has(taskId)) continue;

      const today_d = new Date(today);
      const dl_d    = new Date(dlStr);
      const daysOverdue = Math.floor((today_d - dl_d) / (1000 * 60 * 60 * 24));

      const subject = 'Overdue Task: ' + title;
      const body    = `<p>Your task <strong>"${title}"</strong> (${taskId}) was due on ${dlStr} — <strong>${daysOverdue} day(s) overdue</strong>.</p><p>Please update your task status or contact your manager.</p>`;

      queueNotification(NOTIFICATION_TYPE.TASK_OVERDUE, empId, subject, body, taskId, 'Normal');
      queuedCount++;

      // Also notify mgmt oversight for Critical/High priority overdue tasks
      if (mgmtId && (priority === PRIORITY.CRITICAL || priority === PRIORITY.HIGH)) {
        const mgmtSubject = 'Overdue Alert — ' + title + ' (' + priority + ')';
        const mgmtBody    = `<p>A <strong>${priority}</strong> priority task is overdue.</p><p><strong>Task:</strong> ${title} (${taskId})<br><strong>Assigned to:</strong> ${empId}<br><strong>Due:</strong> ${dlStr} (${daysOverdue} day(s) overdue)</p>`;
        queueNotification(NOTIFICATION_TYPE.TASK_OVERDUE, mgmtId, mgmtSubject, mgmtBody, taskId, 'Normal');
      }
    }

    console.log('[Triggers] Overdue check: ' + queuedCount + ' notifications queued.');
  } catch (err) {
    console.error('[Triggers] checkOverdueAndDeadlines error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// checkMissingReports()
// Queues REPORT_REMINDER for employees who haven't submitted today's report.
// Called daily at atHour(18) IST — fires 6:00–7:00 PM (after 5:30 PM deadline).
// ---------------------------------------------------------------------------
function checkMissingReports() {
  console.log('[Triggers] checkMissingReports started at ' + getNow());

  try {
    const today = getToday();

    // Get all active employees
    const empSheet  = _getSheet(SHEET_NAMES.EMPLOYEES);
    const empData   = empSheet.getDataRange().getValues();
    const empHeaders = empData.length > 0 ? empData[0] : [];
    const empIdCol     = empHeaders.indexOf('emp_id');
    const empNameCol   = empHeaders.indexOf('full_name');
    const empStatusCol = empHeaders.indexOf('employment_status');

    const activeEmployees = [];
    for (let i = 1; i < empData.length; i++) {
      if (empData[i][empStatusCol] === EMPLOYMENT_STATUS.ACTIVE) {
        activeEmployees.push({
          emp_id:    empData[i][empIdCol],
          full_name: empData[i][empNameCol]
        });
      }
    }

    // Get today's report submissions
    const rptSheet  = _getSheet(SHEET_NAMES.DAILY_REPORTS);
    const rptData   = rptSheet.getDataRange().getValues();
    const rptHeaders = rptData.length > 0 ? rptData[0] : [];
    const rptEmpCol  = rptHeaders.indexOf('emp_id');
    const rptDateCol = rptHeaders.indexOf('report_date');
    const submittedToday = new Set();

    for (let i = 1; i < rptData.length; i++) {
      const rptDate = rptData[i][rptDateCol];
      const rptDateStr = rptDate instanceof Date ? formatDate(rptDate) : String(rptDate || '').substring(0, 10);
      if (rptDateStr === today) submittedToday.add(rptData[i][rptEmpCol]);
    }

    let reminderCount = 0;
    for (const emp of activeEmployees) {
      if (submittedToday.has(emp.emp_id)) continue;

      const tmpl = _emailTemplate_reportReminder(emp.full_name || emp.emp_id);
      queueNotification(
        NOTIFICATION_TYPE.REPORT_REMINDER,
        emp.emp_id,
        tmpl.subject,
        tmpl.body,
        '',
        'Normal'
      );
      reminderCount++;
    }

    console.log('[Triggers] Report reminder: ' + reminderCount + ' employees notified.');
  } catch (err) {
    console.error('[Triggers] checkMissingReports error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// compileWeeklySummary()
// Sends a weekly management summary every Friday at 6:00 PM IST.
// ---------------------------------------------------------------------------
function compileWeeklySummary() {
  // Guard: only run on Fridays (day === 5)
  if (new Date().getDay() !== 5) {
    console.log('[Triggers] compileWeeklySummary: not Friday, skipping.');
    return;
  }

  console.log('[Triggers] compileWeeklySummary started at ' + getNow());

  try {
    const today   = getToday();
    const weekStart = _getWeekStartDate();

    // Task stats for this week
    const taskSheet  = _getSheet(SHEET_NAMES.TASKS);
    const taskData   = taskSheet.getDataRange().getValues();
    const taskHeaders = taskData.length > 0 ? taskData[0] : [];
    const tStatusCol  = taskHeaders.indexOf('status');
    const tCreatedCol = taskHeaders.indexOf('created_at');
    const tUpdatedCol = taskHeaders.indexOf('updated_at');

    let completedThisWeek = 0, createdThisWeek = 0;
    for (let i = 1; i < taskData.length; i++) {
      const status = taskData[i][tStatusCol];
      const created = taskData[i][tCreatedCol];
      const updated = taskData[i][tUpdatedCol];

      const createdStr = created instanceof Date ? formatDate(created) : String(created || '').substring(0, 10);
      const updatedStr = updated instanceof Date ? formatDate(updated) : String(updated || '').substring(0, 10);

      if (createdStr >= weekStart) createdThisWeek++;
      if (status === TASK_STATUS.COMPLETED && updatedStr >= weekStart) completedThisWeek++;
    }

    // Open tickets
    const tktSheet  = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
    const tktData   = tktSheet.getDataRange().getValues();
    const tktHeaders = tktData.length > 0 ? tktData[0] : [];
    const tktStatusCol = tktHeaders.indexOf('ticket_status');
    let openTickets = 0;
    for (let i = 1; i < tktData.length; i++) {
      if ([TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW].includes(tktData[i][tktStatusCol])) openTickets++;
    }

    // Pending approvals
    const aprSheet  = _getSheet(SHEET_NAMES.APPROVALS);
    const aprData   = aprSheet.getDataRange().getValues();
    const aprHeaders = aprData.length > 0 ? aprData[0] : [];
    const aprStatusCol = aprHeaders.indexOf('status');
    let pendingApprovals = 0;
    for (let i = 1; i < aprData.length; i++) {
      if (aprData[i][aprStatusCol] === APPROVAL_STATUS.PENDING) pendingApprovals++;
    }

    // Build email body
    const subject = 'CWMS Weekly Summary — Week of ' + weekStart;
    const body    = `<h2 style="font-family:sans-serif">CWMS Weekly Summary</h2>
      <p style="font-family:sans-serif">Here is the summary for the week of <strong>${weekStart}</strong>:</p>
      <table style="font-family:sans-serif;border-collapse:collapse;width:100%;max-width:400px">
        <tr><td style="padding:8px;border-bottom:1px solid #eee">Tasks Created This Week</td><td style="padding:8px;border-bottom:1px solid #eee;font-weight:600">${createdThisWeek}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #eee">Tasks Completed This Week</td><td style="padding:8px;border-bottom:1px solid #eee;font-weight:600;color:#188038">${completedThisWeek}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #eee">Open Tickets</td><td style="padding:8px;border-bottom:1px solid #eee;font-weight:600;color:${openTickets > 0 ? '#d93025' : '#188038'}">${openTickets}</td></tr>
        <tr><td style="padding:8px">Pending Approvals</td><td style="padding:8px;font-weight:600">${pendingApprovals}</td></tr>
      </table>
      <p style="font-family:sans-serif;margin-top:16px">Log in to CWMS for the full management dashboard.</p>`;

    // Send to all MGMT employees
    const empSheet  = _getSheet(SHEET_NAMES.EMPLOYEES);
    const empData   = empSheet.getDataRange().getValues();
    const empHeaders = empData.length > 0 ? empData[0] : [];
    const empRoleCol   = empHeaders.indexOf('role_code');
    const empStatusCol = empHeaders.indexOf('employment_status');
    const empIdCol     = empHeaders.indexOf('emp_id');

    let mgmtCount = 0;
    for (let i = 1; i < empData.length; i++) {
      if (empData[i][empRoleCol] !== ROLES.MANAGEMENT) continue;
      if (empData[i][empStatusCol] !== EMPLOYMENT_STATUS.ACTIVE) continue;
      queueNotification(NOTIFICATION_TYPE.WEEKLY_SUMMARY, empData[i][empIdCol], subject, body, '', 'Normal');
      mgmtCount++;
    }

    console.log('[Triggers] Weekly summary queued for ' + mgmtCount + ' management users.');
  } catch (err) {
    console.error('[Triggers] compileWeeklySummary error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// triggerRefreshDashboardCache()
// Calls Dashboard.gs refreshDashboardCache() every 30 minutes.
// NOTE: Register THIS function as the trigger, not refreshDashboardCache directly.
// ---------------------------------------------------------------------------
function triggerRefreshDashboardCache() {
  try {
    refreshDashboardCache();
  } catch (err) {
    console.error('[Triggers] triggerRefreshDashboardCache error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// archiveOldData()
// Runs on the 1st of each month. Moves records older than 90 days to archive sheets.
// Archives: TaskUpdates → TaskUpdates_Archive, DailyReports → DailyReports_Archive
// ---------------------------------------------------------------------------
function archiveOldData() {
  // Guard: only run on the 1st of the month
  if (new Date().getDate() !== 1) {
    console.log('[Triggers] archiveOldData: not the 1st, skipping.');
    return;
  }

  console.log('[Triggers] archiveOldData started at ' + getNow());

  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffStr = formatDate(cutoff);

    const updCount = _archiveSheet(SHEET_NAMES.TASK_UPDATES,  'TaskUpdates_Archive',  'created_at',   cutoffStr);
    const rptCount = _archiveSheet(SHEET_NAMES.DAILY_REPORTS, 'DailyReports_Archive', 'submitted_at', cutoffStr);

    console.log('[Triggers] Archive: moved ' + updCount + ' task updates, ' + rptCount + ' daily reports.');
  } catch (err) {
    console.error('[Triggers] archiveOldData error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// setupTriggers()
// One-time setup. Run from Apps Script editor to register all 6 triggers.
// Deletes existing triggers with the same function name before creating new ones.
// ---------------------------------------------------------------------------
function setupTriggers() {
  const triggerFunctions = [
    'runNotificationBatch',
    'checkOverdueAndDeadlines',
    'checkMissingReports',
    'compileWeeklySummary',
    'triggerRefreshDashboardCache',
    'archiveOldData'
  ];

  // Delete any existing triggers for these functions
  const existing = ScriptApp.getProjectTriggers();
  for (const trigger of existing) {
    if (triggerFunctions.includes(trigger.getHandlerFunction())) {
      ScriptApp.deleteTrigger(trigger);
      console.log('[Triggers] Deleted existing trigger: ' + trigger.getHandlerFunction());
    }
  }

  // runNotificationBatch — every 60 minutes
  ScriptApp.newTrigger('runNotificationBatch')
    .timeBased()
    .everyHours(1)
    .create();

  // checkOverdueAndDeadlines — daily at 8:00–9:00 AM
  ScriptApp.newTrigger('checkOverdueAndDeadlines')
    .timeBased()
    .everyDays(1)
    .atHour(8)
    .create();

  // checkMissingReports — daily at 6:00–7:00 PM (after 5:30 PM deadline)
  ScriptApp.newTrigger('checkMissingReports')
    .timeBased()
    .everyDays(1)
    .atHour(18)
    .create();

  // compileWeeklySummary — every Friday at 6:00–7:00 PM
  ScriptApp.newTrigger('compileWeeklySummary')
    .timeBased()
    .everyWeeks(1)
    .onWeekDay(ScriptApp.WeekDay.FRIDAY)
    .atHour(18)
    .create();

  // triggerRefreshDashboardCache — every 30 minutes
  ScriptApp.newTrigger('triggerRefreshDashboardCache')
    .timeBased()
    .everyMinutes(30)
    .create();

  // archiveOldData — 1st of each month at 2:00–3:00 AM
  ScriptApp.newTrigger('archiveOldData')
    .timeBased()
    .onMonthDay(1)
    .atHour(2)
    .create();

  console.log('[Triggers] All 6 triggers created successfully.');
  return 'Triggers setup complete. Verify in Apps Script project → Triggers.';
}

// ---------------------------------------------------------------------------
// deleteTriggers()
// Removes all project triggers. Use for cleanup during development.
// ---------------------------------------------------------------------------
function deleteTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(t => ScriptApp.deleteTrigger(t));
  console.log('[Triggers] All ' + triggers.length + ' triggers deleted.');
  return 'Deleted ' + triggers.length + ' triggers.';
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns the ISO date string for the most recent Monday.
 * @returns {string} YYYY-MM-DD
 */
function _getWeekStartDate() {
  const today = new Date();
  const day   = today.getDay(); // 0=Sun, 1=Mon...
  const diff  = day === 0 ? 6 : day - 1;
  const mon   = new Date(today);
  mon.setDate(today.getDate() - diff);
  return formatDate(mon);
}

/**
 * Archives rows from a source sheet to a named archive sheet.
 * Rows where dateField < cutoffStr are moved (appended to archive, deleted from source).
 * Deletes in reverse order to preserve row indices.
 *
 * @param {string} sourceSheetName
 * @param {string} archiveSheetName
 * @param {string} dateField        - Column name containing the date to compare
 * @param {string} cutoffStr        - YYYY-MM-DD cutoff date
 * @returns {number} number of rows archived
 */
function _archiveSheet(sourceSheetName, archiveSheetName, dateField, cutoffStr) {
  const ss          = getSpreadsheet();
  const sourceSheet = _getSheet(sourceSheetName);
  const data        = sourceSheet.getDataRange().getValues();

  if (data.length < 2) return 0;

  const headers = data[0];
  const dateCol = headers.indexOf(dateField);
  if (dateCol === -1) return 0;

  // Get or create archive sheet
  let archiveSheet = ss.getSheetByName(archiveSheetName);
  if (!archiveSheet) {
    archiveSheet = ss.insertSheet(archiveSheetName);
    archiveSheet.appendRow(headers); // copy headers
  }

  const rowsToArchive = []; // { rowIndex (1-based in source), rowData }
  for (let i = 1; i < data.length; i++) {
    const dateVal = data[i][dateCol];
    const dateStr = dateVal instanceof Date ? formatDate(dateVal) : String(dateVal || '').substring(0, 10);
    if (dateStr && dateStr < cutoffStr) {
      rowsToArchive.push({ rowIndex: i + 1, rowData: data[i] });
    }
  }

  if (rowsToArchive.length === 0) return 0;

  // Append to archive in forward order
  for (const row of rowsToArchive) {
    archiveSheet.appendRow(row.rowData);
  }

  // Delete from source in reverse order (highest row index first) to preserve indices
  for (let j = rowsToArchive.length - 1; j >= 0; j--) {
    sourceSheet.deleteRow(rowsToArchive[j].rowIndex);
  }

  return rowsToArchive.length;
}
