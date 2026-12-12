/**
 * CWMS — Dashboard.gs
 * Role-specific dashboard data aggregation.
 * Reads directly from sheets for correctness.
 * refreshDashboardCache() pre-computes summaries for the Cache sheet (called by trigger).
 *
 * Phase 10 — Dashboards
 */

// ---------------------------------------------------------------------------
// getEmployeeDashboard(sessionToken)
// Returns dashboard data for the authenticated employee.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @returns {{ my_tasks, today_report_submitted, overdue_tasks, open_tickets, pending_approvals }}
 */
function getEmployeeDashboard(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const today = getToday();

  // My tasks
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskData  = taskSheet.getDataRange().getValues();
  const taskHeaders = taskData.length > 0 ? taskData[0] : [];
  const assignedCol = taskHeaders.indexOf('assigned_emp_id');
  const statusCol   = taskHeaders.indexOf('status');
  const deadlineCol = taskHeaders.indexOf('deadline');

  const myTasks    = [];
  let overdueCount = 0;

  for (let i = 1; i < taskData.length; i++) {
    if (taskData[i][assignedCol] !== employee.emp_id) continue;
    const row    = _rowToObject(taskHeaders, taskData[i]);
    const status = row.status;
    if (status === TASK_STATUS.CANCELLED) continue;
    myTasks.push(row);

    // Overdue: deadline < today and not terminal
    if (![TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(status)) {
      const dl = row.deadline instanceof Date ? formatDate(row.deadline) : String(row.deadline || '').substring(0, 10);
      if (dl && dl < today) overdueCount++;
    }
  }

  // Today's report submitted?
  const rptSheet  = _getSheet(SHEET_NAMES.DAILY_REPORTS);
  const rptData   = rptSheet.getDataRange().getValues();
  const rptHeaders = rptData.length > 0 ? rptData[0] : [];
  const rptEmpCol  = rptHeaders.indexOf('emp_id');
  const rptDateCol = rptHeaders.indexOf('report_date');
  let reportSubmitted = false;

  for (let i = 1; i < rptData.length; i++) {
    if (rptData[i][rptEmpCol] !== employee.emp_id) continue;
    const rptDate = rptData[i][rptDateCol];
    const rptDateStr = rptDate instanceof Date ? formatDate(rptDate) : String(rptDate || '').substring(0, 10);
    if (rptDateStr === today) { reportSubmitted = true; break; }
  }

  // Open tickets raised by this employee
  const tktSheet  = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const tktData   = tktSheet.getDataRange().getValues();
  const tktHeaders = tktData.length > 0 ? tktData[0] : [];
  const tktRaiserCol = tktHeaders.indexOf('raised_by_emp_id');
  const tktStatusCol = tktHeaders.indexOf('ticket_status');
  let openTickets = 0;

  const openStatuses = [TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW];
  for (let i = 1; i < tktData.length; i++) {
    if (tktData[i][tktRaiserCol] === employee.emp_id && openStatuses.includes(tktData[i][tktStatusCol])) {
      openTickets++;
    }
  }

  // Pending approvals where this employee is the approver
  const aprSheet   = _getSheet(SHEET_NAMES.APPROVALS);
  const aprData    = aprSheet.getDataRange().getValues();
  const aprHeaders = aprData.length > 0 ? aprData[0] : [];
  const aprApproverCol = aprHeaders.indexOf('approver_emp_id');
  const aprStatusCol   = aprHeaders.indexOf('status');
  let pendingApprovals = 0;

  for (let i = 1; i < aprData.length; i++) {
    if (aprData[i][aprApproverCol] === employee.emp_id && aprData[i][aprStatusCol] === APPROVAL_STATUS.PENDING) {
      pendingApprovals++;
    }
  }

  return successResponse({
    my_tasks:              myTasks,
    today_report_submitted: reportSubmitted,
    overdue_tasks:         overdueCount,
    open_tickets:          openTickets,
    pending_approvals:     pendingApprovals
  });
}

// ---------------------------------------------------------------------------
// getDeptDashboard(sessionToken)
// Returns department-level dashboard data for a dept head (or MGMT).
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getDeptDashboard(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const today = getToday();
  const isMgmt = employee.role_code === ROLES.MANAGEMENT;

  // All tasks for this dept
  const taskSheet  = _getSheet(SHEET_NAMES.TASKS);
  const taskData   = taskSheet.getDataRange().getValues();
  const taskHeaders = taskData.length > 0 ? taskData[0] : [];
  const tDeptCol   = taskHeaders.indexOf('responsible_dept_id');
  const tStatusCol = taskHeaders.indexOf('status');
  const tDlCol     = taskHeaders.indexOf('deadline');

  const deptTasks = [];
  const summary   = { total: 0, not_started: 0, in_progress: 0, completed: 0, blocked: 0, on_hold: 0, overdue: 0 };

  for (let i = 1; i < taskData.length; i++) {
    const deptId = taskData[i][tDeptCol];
    if (!isMgmt && deptId !== employee.dept_id) continue;
    const row    = _rowToObject(taskHeaders, taskData[i]);
    const status = row.status;
    deptTasks.push(row);

    if (status === TASK_STATUS.CANCELLED) continue;
    summary.total++;
    if (status === TASK_STATUS.NOT_STARTED) summary.not_started++;
    if (status === TASK_STATUS.IN_PROGRESS)  summary.in_progress++;
    if (status === TASK_STATUS.COMPLETED)    summary.completed++;
    if (status === TASK_STATUS.BLOCKED)      summary.blocked++;
    if (status === TASK_STATUS.ON_HOLD)      summary.on_hold++;

    if (![TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(status)) {
      const dl = row.deadline instanceof Date ? formatDate(row.deadline) : String(row.deadline || '').substring(0, 10);
      if (dl && dl < today) summary.overdue++;
    }
  }

  // Active employees in dept and their report status today
  const empSheet  = _getSheet(SHEET_NAMES.EMPLOYEES);
  const empData   = empSheet.getDataRange().getValues();
  const empHeaders = empData.length > 0 ? empData[0] : [];
  const empDeptCol   = empHeaders.indexOf('dept_id');
  const empStatusCol = empHeaders.indexOf('employment_status');
  const empIdCol     = empHeaders.indexOf('emp_id');
  const empNameCol   = empHeaders.indexOf('full_name');

  const deptEmployeeIds = new Map(); // empId → name
  for (let i = 1; i < empData.length; i++) {
    if (!isMgmt && empData[i][empDeptCol] !== employee.dept_id) continue;
    if (empData[i][empStatusCol] !== EMPLOYMENT_STATUS.ACTIVE) continue;
    deptEmployeeIds.set(empData[i][empIdCol], empData[i][empNameCol]);
  }

  // Check which employees submitted reports today
  const rptSheet   = _getSheet(SHEET_NAMES.DAILY_REPORTS);
  const rptData    = rptSheet.getDataRange().getValues();
  const rptHeaders = rptData.length > 0 ? rptData[0] : [];
  const rptEmpCol  = rptHeaders.indexOf('emp_id');
  const rptDateCol = rptHeaders.indexOf('report_date');
  const submittedToday = new Set();

  for (let i = 1; i < rptData.length; i++) {
    const rptDate = rptData[i][rptDateCol];
    const rptDateStr = rptDate instanceof Date ? formatDate(rptDate) : String(rptDate || '').substring(0, 10);
    if (rptDateStr === today) submittedToday.add(rptData[i][rptEmpCol]);
  }

  const missingReports = [];
  for (const [empId, empName] of deptEmployeeIds) {
    if (!submittedToday.has(empId)) missingReports.push({ emp_id: empId, full_name: empName });
  }

  // Open tickets for dept
  const tktSheet   = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const tktData    = tktSheet.getDataRange().getValues();
  const tktHeaders = tktData.length > 0 ? tktData[0] : [];
  const tktDeptCol   = tktHeaders.indexOf('dept_id');
  const tktStatusCol = tktHeaders.indexOf('ticket_status');
  let openTickets = 0;

  for (let i = 1; i < tktData.length; i++) {
    if (!isMgmt && tktData[i][tktDeptCol] !== employee.dept_id) continue;
    if ([TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW].includes(tktData[i][tktStatusCol])) openTickets++;
  }

  // Pending CDRs directed at dept
  const cdrSheet   = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const cdrData    = cdrSheet.getDataRange().getValues();
  const cdrHeaders = cdrData.length > 0 ? cdrData[0] : [];
  const cdrRecvCol   = cdrHeaders.indexOf('receiving_dept_id');
  const cdrStatusCol = cdrHeaders.indexOf('status');
  let pendingCdrs = 0;

  for (let i = 1; i < cdrData.length; i++) {
    if (!isMgmt && cdrData[i][cdrRecvCol] !== employee.dept_id) continue;
    if (cdrData[i][cdrStatusCol] === 'Pending Acceptance') pendingCdrs++;
  }

  return successResponse({
    dept_tasks:          deptTasks,
    team_summary:        summary,
    missing_reports_today: missingReports,
    open_tickets:        openTickets,
    pending_cdrs:        pendingCdrs
  });
}

// ---------------------------------------------------------------------------
// getManagementDashboard(sessionToken)
// Company-wide overview. MGMT only.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getManagementDashboard(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_MGMT');
  if (!authResult.success) return authResult;

  const today     = getToday();
  const weekStart = _getWeekStart();

  // ---- Employee counts ----
  const empSheet  = _getSheet(SHEET_NAMES.EMPLOYEES);
  const empData   = empSheet.getDataRange().getValues();
  const empHeaders = empData.length > 0 ? empData[0] : [];
  const empStatusCol = empHeaders.indexOf('employment_status');
  const empDeptCol   = empHeaders.indexOf('dept_id');
  const empIdCol     = empHeaders.indexOf('emp_id');
  const empNameCol   = empHeaders.indexOf('full_name');
  let totalEmployees = 0;
  const deptEmployees = {}; // deptId → Set of emp_ids

  for (let i = 1; i < empData.length; i++) {
    if (empData[i][empStatusCol] !== EMPLOYMENT_STATUS.ACTIVE) continue;
    totalEmployees++;
    const deptId = empData[i][empDeptCol];
    if (!deptEmployees[deptId]) deptEmployees[deptId] = new Set();
    deptEmployees[deptId].add(empData[i][empIdCol]);
  }

  // ---- Task counts ----
  const taskSheet  = _getSheet(SHEET_NAMES.TASKS);
  const taskData   = taskSheet.getDataRange().getValues();
  const taskHeaders = taskData.length > 0 ? taskData[0] : [];
  const tStatusCol = taskHeaders.indexOf('status');
  const tDlCol     = taskHeaders.indexOf('deadline');
  const tDeptCol   = taskHeaders.indexOf('responsible_dept_id');
  const tCreatedCol = taskHeaders.indexOf('created_at');

  let totalTasks = 0, tasksOverdue = 0, tasksInProgress = 0, tasksCompletedThisWeek = 0;
  const deptTaskCounts = {}; // deptId → {total, completed, overdue}

  for (let i = 1; i < taskData.length; i++) {
    const status = taskData[i][tStatusCol];
    if (status === TASK_STATUS.CANCELLED) continue;
    totalTasks++;
    const deptId = taskData[i][tDeptCol];

    if (!deptTaskCounts[deptId]) deptTaskCounts[deptId] = { total: 0, completed: 0, overdue: 0 };
    deptTaskCounts[deptId].total++;

    if (status === TASK_STATUS.IN_PROGRESS) tasksInProgress++;

    if (status === TASK_STATUS.COMPLETED) {
      deptTaskCounts[deptId].completed++;
      // Completed this week?
      const updAtRaw = taskData[i][taskHeaders.indexOf('updated_at')];
      const updAt = updAtRaw instanceof Date ? formatDate(updAtRaw) : String(updAtRaw || '').substring(0, 10);
      if (updAt >= weekStart) tasksCompletedThisWeek++;
    }

    if (![TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(status)) {
      const dl = taskData[i][tDlCol];
      const dlStr = dl instanceof Date ? formatDate(dl) : String(dl || '').substring(0, 10);
      if (dlStr && dlStr < today) {
        tasksOverdue++;
        if (deptTaskCounts[deptId]) deptTaskCounts[deptId].overdue++;
      }
    }
  }

  // ---- Ticket counts ----
  const tktSheet  = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const tktData   = tktSheet.getDataRange().getValues();
  const tktHeaders = tktData.length > 0 ? tktData[0] : [];
  const tktStatusCol = tktHeaders.indexOf('ticket_status');
  let openTickets = 0;
  for (let i = 1; i < tktData.length; i++) {
    if ([TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW].includes(tktData[i][tktStatusCol])) openTickets++;
  }

  // ---- Approval counts ----
  const aprSheet  = _getSheet(SHEET_NAMES.APPROVALS);
  const aprData   = aprSheet.getDataRange().getValues();
  const aprHeaders = aprData.length > 0 ? aprData[0] : [];
  const aprStatusCol = aprHeaders.indexOf('status');
  let pendingApprovals = 0;
  for (let i = 1; i < aprData.length; i++) {
    if (aprData[i][aprStatusCol] === APPROVAL_STATUS.PENDING) pendingApprovals++;
  }

  // ---- CDR counts ----
  const cdrSheet  = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const cdrData   = cdrSheet.getDataRange().getValues();
  const cdrHeaders = cdrData.length > 0 ? cdrData[0] : [];
  const cdrStatusCol = cdrHeaders.indexOf('status');
  let pendingCdrs = 0;
  for (let i = 1; i < cdrData.length; i++) {
    if (cdrData[i][cdrStatusCol] === 'Pending Acceptance') pendingCdrs++;
  }

  // ---- Missing reports today ----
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

  const deptMissingCounts = {}; // deptId → count
  for (const [deptId, empIdSet] of Object.entries(deptEmployees)) {
    let missing = 0;
    for (const empId of empIdSet) {
      if (!submittedToday.has(empId)) missing++;
    }
    deptMissingCounts[deptId] = missing;
  }

  // ---- Department list ----
  const deptSheet  = _getSheet(SHEET_NAMES.DEPARTMENTS);
  const deptData   = deptSheet.getDataRange().getValues();
  const deptHeaders = deptData.length > 0 ? deptData[0] : [];
  const deptIdCol   = deptHeaders.indexOf('dept_id');
  const deptNameCol = deptHeaders.indexOf('dept_name');
  const deptBreakdown = [];

  for (let i = 1; i < deptData.length; i++) {
    const deptId   = deptData[i][deptIdCol];
    const counts   = deptTaskCounts[deptId] || { total: 0, completed: 0, overdue: 0 };
    deptBreakdown.push({
      dept_id:              deptId,
      dept_name:            deptData[i][deptNameCol],
      total_tasks:          counts.total,
      completed:            counts.completed,
      overdue:              counts.overdue,
      missing_reports_today: deptMissingCounts[deptId] || 0
    });
  }

  // ---- Urgent items: Blocked or Critical not Completed/Cancelled ----
  const urgentItems = [];
  for (let i = 1; i < taskData.length; i++) {
    const status   = taskData[i][tStatusCol];
    const priority = taskData[i][taskHeaders.indexOf('priority')];
    if ([TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(status)) continue;
    if (status === TASK_STATUS.BLOCKED || priority === PRIORITY.CRITICAL) {
      urgentItems.push(_rowToObject(taskHeaders, taskData[i]));
    }
  }
  urgentItems.sort((a, b) => {
    const da = a.deadline instanceof Date ? a.deadline : new Date(a.deadline || '9999');
    const db = b.deadline instanceof Date ? b.deadline : new Date(b.deadline || '9999');
    return da - db;
  });

  return successResponse({
    company_summary: {
      total_employees:          totalEmployees,
      total_tasks:              totalTasks,
      tasks_overdue:            tasksOverdue,
      tasks_in_progress:        tasksInProgress,
      tasks_completed_this_week: tasksCompletedThisWeek,
      open_tickets:             openTickets,
      pending_approvals:        pendingApprovals,
      pending_cdrs:             pendingCdrs
    },
    dept_breakdown: deptBreakdown,
    urgent_items:   urgentItems.slice(0, 20)
  });
}

// ---------------------------------------------------------------------------
// refreshDashboardCache()
// Pre-computes and caches company summary and dept stats.
// Called by the refreshDashboardCache trigger every 30 minutes.
// ---------------------------------------------------------------------------
function refreshDashboardCache() {
  try {
    const today   = getToday();
    const taskSheet  = _getSheet(SHEET_NAMES.TASKS);
    const taskData   = taskSheet.getDataRange().getValues();
    const taskHeaders = taskData.length > 0 ? taskData[0] : [];
    const tStatusCol = taskHeaders.indexOf('status');
    const tDeptCol   = taskHeaders.indexOf('responsible_dept_id');
    const tDlCol     = taskHeaders.indexOf('deadline');

    const companySummary = { total_tasks: 0, overdue: 0, in_progress: 0, completed: 0 };
    const deptStats = {};

    for (let i = 1; i < taskData.length; i++) {
      const status = taskData[i][tStatusCol];
      if (status === TASK_STATUS.CANCELLED) continue;

      companySummary.total_tasks++;
      if (status === TASK_STATUS.IN_PROGRESS) companySummary.in_progress++;
      if (status === TASK_STATUS.COMPLETED)   companySummary.completed++;

      const deptId = taskData[i][tDeptCol];
      if (!deptStats[deptId]) deptStats[deptId] = { total: 0, completed: 0, overdue: 0 };
      deptStats[deptId].total++;
      if (status === TASK_STATUS.COMPLETED) deptStats[deptId].completed++;

      if (![TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(status)) {
        const dl = taskData[i][tDlCol];
        const dlStr = dl instanceof Date ? formatDate(dl) : String(dl || '').substring(0, 10);
        if (dlStr && dlStr < today) {
          companySummary.overdue++;
          if (deptStats[deptId]) deptStats[deptId].overdue++;
        }
      }
    }

    setCacheEntry('company_summary', JSON.stringify(companySummary), 30);

    for (const [deptId, stats] of Object.entries(deptStats)) {
      setCacheEntry('dept_summary_' + deptId, JSON.stringify(stats), 30);
    }

    console.log('[Dashboard] Cache refreshed at ' + getNow());
  } catch (err) {
    console.error('[Dashboard] Cache refresh failed: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns the ISO date string for the most recent Monday (start of work week).
 * @returns {string} YYYY-MM-DD
 */
function _getWeekStart() {
  const today = new Date();
  const day   = today.getDay(); // 0=Sun, 1=Mon...6=Sat
  const diff  = day === 0 ? 6 : day - 1; // days since Monday
  const mon   = new Date(today);
  mon.setDate(today.getDate() - diff);
  return formatDate(mon);
}
