/**
 * CWMS — Tickets.gs
 * Blocker & Issue Ticketing — formal escalation tied to a blocked task.
 *
 * Public entry points (called from client via google.script.run):
 *   raiseTicket(sessionToken, ticketData)
 *   getTicketById(sessionToken, tktId)
 *   getMyTickets(sessionToken)
 *   getDeptTickets(sessionToken)
 *   getAllTickets(sessionToken, filters)
 *   updateTicketStatus(sessionToken, tktId, newStatus, remarks)
 *   resolveTicket(sessionToken, tktId, resolution)
 *   rejectTicket(sessionToken, tktId, reason)
 *
 * Phase 6 — Blocker & Issue Ticketing
 */

// Ticket status lifecycle transitions
const TICKET_TRANSITIONS = {
  [TICKET_STATUS.OPEN]:         [TICKET_STATUS.UNDER_REVIEW, TICKET_STATUS.REJECTED],
  [TICKET_STATUS.UNDER_REVIEW]: [TICKET_STATUS.ACTION_TAKEN, TICKET_STATUS.REJECTED],
  [TICKET_STATUS.ACTION_TAKEN]: [TICKET_STATUS.RESOLVED],
  [TICKET_STATUS.RESOLVED]:     [],  // terminal
  [TICKET_STATUS.REJECTED]:     []   // terminal
};

// Issue category list (matches 03-functional-requirements.md)
const ISSUE_CATEGORIES = [
  'Technical Blocker',
  'Client Dependency',
  'Resource Unavailability',
  'Unclear Requirements',
  'Cross-Department Dependency',
  'Tool / Access Issue',
  'Process Gap',
  'Other'
];

// ---------------------------------------------------------------------------
// raiseTicket(sessionToken, ticketData)
// Creates a new issue ticket. Any authenticated role can raise.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} ticketData - {
 *   tsk_id, issue_category, description,
 *   priority, cli_id?,
 *   assigned_resolver_emp_id?, mgmt_owner_emp_id?
 * }
 */
function raiseTicket(sessionToken, ticketData) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RAISE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  try {
    validateRequired(ticketData, ['tsk_id', 'issue_category', 'description', 'priority']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  // Validate priority
  if (!Object.values(PRIORITY).includes(ticketData.priority)) {
    return errorResponse('VALIDATION_ERROR', `Invalid priority. Must be one of: ${Object.values(PRIORITY).join(', ')}`);
  }

  // Validate issue category
  if (!ISSUE_CATEGORIES.includes(ticketData.issue_category)) {
    return errorResponse('VALIDATION_ERROR', `Invalid issue_category. Must be one of: ${ISSUE_CATEGORIES.join(', ')}`);
  }

  // Validate linked task exists and is accessible
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskFound = _findRowById(taskSheet, ticketData.tsk_id);
  if (!taskFound) return errorResponse('NOT_FOUND', `Task "${ticketData.tsk_id}" not found.`);

  const task = taskFound.obj;

  // Scope: employees can only raise tickets on their own tasks
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only raise tickets on tasks assigned to you.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  // Validate assigned resolver if provided
  const resolverEmpId = safeGet(ticketData, 'assigned_resolver_emp_id', '');
  if (resolverEmpId) {
    const resolver = _getActiveEmployee(resolverEmpId);
    if (!resolver) return errorResponse('VALIDATION_ERROR', `Resolver employee "${resolverEmpId}" not found or inactive.`);
  }

  // Validate mgmt owner if provided — must be MGMT role
  const mgmtOwnerEmpId = safeGet(ticketData, 'mgmt_owner_emp_id', '') ||
                          task.mgmt_oversight_emp_id || '';
  if (mgmtOwnerEmpId) {
    const owner = _getActiveEmployee(mgmtOwnerEmpId);
    if (owner && owner.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('VALIDATION_ERROR', 'mgmt_owner_emp_id must reference a MGMT role employee.');
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const tktId = generateId('ISSUE_TICKETS');
    const now   = getNow();

    const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
    sheet.appendRow([
      tktId,
      ticketData.tsk_id,
      safeGet(ticketData, 'cli_id', task.cli_id || ''),
      employee.emp_id,                              // raised_by_emp_id
      task.responsible_dept_id,                     // dept_id from task
      ticketData.issue_category,
      ticketData.description.trim(),
      resolverEmpId,
      mgmtOwnerEmpId,
      ticketData.priority,
      TICKET_STATUS.OPEN,                           // initial status
      '',                                           // mgmt_remarks
      '',                                           // action_taken
      '',                                           // resolution
      '',                                           // rejection_reason
      '',                                           // resolution_date
      now,
      now
    ]);

    console.log('[Tickets] Raised ' + tktId + ' on task ' + ticketData.tsk_id + ' by ' + employee.emp_id);
    return successResponse({ tkt_id: tktId, message: 'Ticket raised successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getTicketById(sessionToken, tktId)
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} tktId
 */
function getTicketById(sessionToken, tktId) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RAISE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const found = _findRowById(sheet, tktId);
  if (!found) return errorResponse('NOT_FOUND', `Ticket "${tktId}" not found.`);

  const ticket = found.obj;

  // Scope check
  if (employee.role_code === ROLES.EMPLOYEE && ticket.raised_by_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only view tickets you raised.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && ticket.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This ticket is outside your department.');
  }

  return successResponse(ticket);
}

// ---------------------------------------------------------------------------
// getMyTickets(sessionToken)
// Returns tickets raised by the authenticated employee.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getMyTickets(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RAISE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet   = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const data    = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const raisedByCol = headers.indexOf('raised_by_emp_id');
  const tickets     = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][raisedByCol] === employee.emp_id) {
      tickets.push(_rowToObject(headers, data[i]));
    }
  }

  tickets.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(tickets);
}

// ---------------------------------------------------------------------------
// getDeptTickets(sessionToken)
// DEPT_HEAD: own dept tickets. MGMT: all.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getDeptTickets(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RESOLVE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const deptCol = headers.indexOf('dept_id');
  const tickets = [];

  for (let i = 1; i < data.length; i++) {
    if (employee.role_code === ROLES.MANAGEMENT || data[i][deptCol] === employee.dept_id) {
      tickets.push(_rowToObject(headers, data[i]));
    }
  }

  tickets.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(tickets);
}

// ---------------------------------------------------------------------------
// getAllTickets(sessionToken, filters)
// MGMT only. Optional filters: { ticket_status, priority, dept_id, tsk_id }
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} [filters]
 */
function getAllTickets(sessionToken, filters) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_MGMT');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const f       = filters || {};
  const tickets = [];

  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (f.ticket_status && row.ticket_status !== f.ticket_status) continue;
    if (f.priority      && row.priority       !== f.priority)      continue;
    if (f.dept_id       && row.dept_id        !== f.dept_id)       continue;
    if (f.tsk_id        && row.tsk_id         !== f.tsk_id)        continue;
    tickets.push(row);
  }

  tickets.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(tickets);
}

// ---------------------------------------------------------------------------
// updateTicketStatus(sessionToken, tktId, newStatus, remarks)
// DEPT_HEAD or MGMT. Enforces lifecycle transitions.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} tktId
 * @param {string} newStatus
 * @param {string} [remarks]
 */
function updateTicketStatus(sessionToken, tktId, newStatus, remarks) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RESOLVE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!Object.values(TICKET_STATUS).includes(newStatus)) {
    return errorResponse('VALIDATION_ERROR', `Invalid ticket status "${newStatus}".`);
  }

  // Use specific resolve / reject functions for terminal statuses
  if (newStatus === TICKET_STATUS.RESOLVED) {
    return errorResponse('VALIDATION_ERROR', 'Use resolveTicket() to resolve a ticket.');
  }
  if (newStatus === TICKET_STATUS.REJECTED) {
    return errorResponse('VALIDATION_ERROR', 'Use rejectTicket() to reject a ticket.');
  }

  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const found = _findRowById(sheet, tktId);
  if (!found) return errorResponse('NOT_FOUND', `Ticket "${tktId}" not found.`);

  const ticket = found.obj;

  // Scope
  if (employee.role_code === ROLES.DEPT_HEAD && ticket.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This ticket is outside your department.');
  }

  // Lifecycle check
  const allowed = TICKET_TRANSITIONS[ticket.ticket_status] || [];
  if (!allowed.includes(newStatus)) {
    return errorResponse('VALIDATION_ERROR',
      `Cannot transition from "${ticket.ticket_status}" to "${newStatus}". Allowed: ${allowed.join(', ') || 'none'}.`
    );
  }

  const updates = {
    ticket_status: newStatus,
    updated_at:    getNow()
  };
  if (remarks) updates.mgmt_remarks = remarks.trim();
  if (newStatus === TICKET_STATUS.ACTION_TAKEN && remarks) updates.action_taken = remarks.trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, updates);
    console.log('[Tickets] Status for ' + tktId + ': ' + ticket.ticket_status + ' → ' + newStatus);
    return successResponse({ tkt_id: tktId, new_status: newStatus, message: 'Ticket status updated.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// resolveTicket(sessionToken, tktId, resolution)
// DEPT_HEAD or MGMT. Raiser cannot resolve their own ticket.
// Requires a resolution description.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} tktId
 * @param {string} resolution - Required description of resolution
 */
function resolveTicket(sessionToken, tktId, resolution) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RESOLVE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!resolution || String(resolution).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'A resolution description is required.');
  }

  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const found = _findRowById(sheet, tktId);
  if (!found) return errorResponse('NOT_FOUND', `Ticket "${tktId}" not found.`);

  const ticket = found.obj;

  // Raiser cannot resolve their own ticket
  if (ticket.raised_by_emp_id === employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You cannot resolve a ticket you raised.');
  }

  // Dept head scope
  if (employee.role_code === ROLES.DEPT_HEAD && ticket.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This ticket is outside your department.');
  }

  // Can resolve from Open, Under Review, or Action Taken
  const resolvableFrom = [TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW, TICKET_STATUS.ACTION_TAKEN];
  if (!resolvableFrom.includes(ticket.ticket_status)) {
    return errorResponse('CONFLICT', `Ticket is already ${ticket.ticket_status}.`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, {
      ticket_status:   TICKET_STATUS.RESOLVED,
      resolution:      resolution.trim(),
      resolution_date: getToday(),
      updated_at:      getNow()
    });
    console.log('[Tickets] Resolved ' + tktId + ' by ' + employee.emp_id);
    return successResponse({ tkt_id: tktId, message: 'Ticket resolved.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// rejectTicket(sessionToken, tktId, reason)
// MGMT or DEPT_HEAD. Requires rejection reason.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} tktId
 * @param {string} reason - Required rejection reason
 */
function rejectTicket(sessionToken, tktId, reason) {
  const authResult = _requireAuth(sessionToken, 'TICKET_RESOLVE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!reason || String(reason).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'A rejection reason is required.');
  }

  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const found = _findRowById(sheet, tktId);
  if (!found) return errorResponse('NOT_FOUND', `Ticket "${tktId}" not found.`);

  const ticket = found.obj;

  if (employee.role_code === ROLES.DEPT_HEAD && ticket.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This ticket is outside your department.');
  }

  const rejectableFrom = [TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW];
  if (!rejectableFrom.includes(ticket.ticket_status)) {
    return errorResponse('CONFLICT', `Cannot reject a ticket with status "${ticket.ticket_status}".`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, {
      ticket_status:    TICKET_STATUS.REJECTED,
      rejection_reason: reason.trim(),
      updated_at:       getNow()
    });
    console.log('[Tickets] Rejected ' + tktId + ' by ' + employee.emp_id);
    return successResponse({ tkt_id: tktId, message: 'Ticket rejected.' });
  } finally {
    lock.releaseLock();
  }
}
