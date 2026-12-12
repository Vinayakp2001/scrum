/**
 * CWMS — CDR.gs
 * Cross-Department Requests — formal mechanism for one department to
 * request work from another. Accepted CDRs auto-create a child task.
 *
 * Public entry points (called from client via google.script.run):
 *   createCDR(sessionToken, cdrData)
 *   getOutgoingCDRs(sessionToken)
 *   getIncomingCDRs(sessionToken)
 *   getAllCDRs(sessionToken, filters)
 *   getCDRById(sessionToken, cdrId)
 *   acceptCDR(sessionToken, cdrId, assignedEmpId)
 *   rejectCDR(sessionToken, cdrId, reason)
 *   cancelCDR(sessionToken, cdrId, reason)
 *
 * Phase 8 — Cross-Department Requests
 */

// CDR status values (mirrors 05-database-schema.md)
const CDR_STATUS = {
  PENDING:    'Pending Acceptance',
  ACCEPTED:   'Accepted',
  REJECTED:   'Rejected',
  CANCELLED:  'Cancelled'
};

// ---------------------------------------------------------------------------
// createCDR(sessionToken, cdrData)
// DEPT_HEAD or MGMT only. Creates a CDR directed at another department.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} cdrData - {
 *   receiving_dept_id, related_tsk_id?, description,
 *   deadline, priority
 * }
 */
function createCDR(sessionToken, cdrData) {
  const authResult = _requireAuth(sessionToken, 'CDR_CREATE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  try {
    validateRequired(cdrData, ['receiving_dept_id', 'description', 'deadline', 'priority']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  // Cannot send a CDR to your own department
  if (cdrData.receiving_dept_id === employee.dept_id) {
    return errorResponse('VALIDATION_ERROR', 'You cannot send a cross-department request to your own department.');
  }

  // Validate receiving department exists
  const deptSheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  if (!_findRowById(deptSheet, cdrData.receiving_dept_id)) {
    return errorResponse('NOT_FOUND', `Receiving department "${cdrData.receiving_dept_id}" does not exist.`);
  }

  // Validate priority
  if (!Object.values(PRIORITY).includes(cdrData.priority)) {
    return errorResponse('VALIDATION_ERROR', `Invalid priority. Must be one of: ${Object.values(PRIORITY).join(', ')}`);
  }

  // Validate related task if provided
  const relatedTskId = safeGet(cdrData, 'related_tsk_id', '');
  if (relatedTskId) {
    const taskSheet = _getSheet(SHEET_NAMES.TASKS);
    if (!_findRowById(taskSheet, relatedTskId)) {
      return errorResponse('NOT_FOUND', `Related task "${relatedTskId}" does not exist.`);
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cdrId = generateId('CROSS_DEPT_REQUESTS');
    const now   = getNow();

    const sheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
    sheet.appendRow([
      cdrId,
      employee.dept_id,                              // A initiating_dept_id
      cdrData.receiving_dept_id,                     // B receiving_dept_id
      employee.emp_id,                               // C initiated_by_emp_id
      relatedTskId,                                  // D related_tsk_id
      cdrData.description.trim(),                    // E description
      cdrData.deadline,                              // F deadline
      cdrData.priority,                              // G priority
      CDR_STATUS.PENDING,                            // H status
      '',                                            // I child_tsk_id
      '',                                            // J assigned_emp_id
      '',                                            // K accepted_by_emp_id
      '',                                            // L rejection_reason
      now,                                           // M created_at
      now                                            // N updated_at
    ]);

    console.log('[CDR] Created ' + cdrId + ' from ' + employee.dept_id + ' → ' + cdrData.receiving_dept_id);
    return successResponse({ cdr_id: cdrId, message: 'Cross-department request created.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getOutgoingCDRs(sessionToken)
// Returns CDRs initiated by the caller's department.
// MGMT sees all outgoing; DEPT_HEAD sees own dept.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getOutgoingCDRs(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'CDR_CREATE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const initDeptCol = headers.indexOf('initiating_dept_id');
  const cdrs        = [];

  for (let i = 1; i < data.length; i++) {
    if (
      employee.role_code === ROLES.MANAGEMENT ||
      data[i][initDeptCol] === employee.dept_id
    ) {
      cdrs.push(_rowToObject(headers, data[i]));
    }
  }

  cdrs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(cdrs);
}

// ---------------------------------------------------------------------------
// getIncomingCDRs(sessionToken)
// Returns CDRs directed at the caller's department.
// MGMT sees all incoming; DEPT_HEAD sees own dept.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getIncomingCDRs(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'CDR_ACCEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const recvDeptCol = headers.indexOf('receiving_dept_id');
  const cdrs        = [];

  for (let i = 1; i < data.length; i++) {
    if (
      employee.role_code === ROLES.MANAGEMENT ||
      data[i][recvDeptCol] === employee.dept_id
    ) {
      cdrs.push(_rowToObject(headers, data[i]));
    }
  }

  cdrs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(cdrs);
}

// ---------------------------------------------------------------------------
// getAllCDRs(sessionToken, filters)
// MGMT only. Optional filters: { status, initiating_dept_id, receiving_dept_id, priority }
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} [filters]
 */
function getAllCDRs(sessionToken, filters) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_MGMT');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const f       = filters || {};
  const cdrs    = [];

  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (f.status            && row.status            !== f.status)            continue;
    if (f.initiating_dept_id && row.initiating_dept_id !== f.initiating_dept_id) continue;
    if (f.receiving_dept_id && row.receiving_dept_id  !== f.receiving_dept_id)  continue;
    if (f.priority          && row.priority           !== f.priority)           continue;
    cdrs.push(row);
  }

  cdrs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(cdrs);
}

// ---------------------------------------------------------------------------
// getCDRById(sessionToken, cdrId)
// Returns a single CDR with scope check.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cdrId
 */
function getCDRById(sessionToken, cdrId) {
  const authResult = _requireAuth(sessionToken, 'CDR_CREATE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const found = _findRowById(sheet, cdrId);
  if (!found) return errorResponse('NOT_FOUND', `CDR "${cdrId}" not found.`);

  const cdr = found.obj;

  // Scope: must be in initiating or receiving dept (or MGMT)
  if (
    employee.role_code !== ROLES.MANAGEMENT &&
    cdr.initiating_dept_id !== employee.dept_id &&
    cdr.receiving_dept_id  !== employee.dept_id
  ) {
    return errorResponse('FORBIDDEN', 'This CDR is not related to your department.');
  }

  return successResponse(cdr);
}

// ---------------------------------------------------------------------------
// acceptCDR(sessionToken, cdrId, assignedEmpId)
// Receiving DEPT_HEAD or MGMT accepts the CDR.
// Creates a child task in the receiving department. CDR status → Accepted.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cdrId
 * @param {string} assignedEmpId - Employee in receiving dept who will execute the work
 */
function acceptCDR(sessionToken, cdrId, assignedEmpId) {
  const authResult = _requireAuth(sessionToken, 'CDR_ACCEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!assignedEmpId || String(assignedEmpId).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'assignedEmpId is required to accept a CDR.');
  }

  const cdrSheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const cdrFound = _findRowById(cdrSheet, cdrId);
  if (!cdrFound) return errorResponse('NOT_FOUND', `CDR "${cdrId}" not found.`);

  const cdr = cdrFound.obj;

  if (cdr.status !== CDR_STATUS.PENDING) {
    return errorResponse('CONFLICT', `CDR is already "${cdr.status}" and cannot be accepted.`);
  }

  // Only the receiving dept head (or MGMT) can accept
  if (
    employee.role_code === ROLES.DEPT_HEAD &&
    cdr.receiving_dept_id !== employee.dept_id
  ) {
    return errorResponse('FORBIDDEN', 'Only the receiving department head can accept this CDR.');
  }

  // Validate assigned employee exists, is active, and belongs to the receiving dept
  const assignedEmp = _getActiveEmployee(assignedEmpId);
  if (!assignedEmp) {
    return errorResponse('NOT_FOUND', `Employee "${assignedEmpId}" not found or inactive.`);
  }
  if (assignedEmp.dept_id !== cdr.receiving_dept_id) {
    return errorResponse('VALIDATION_ERROR',
      `Assigned employee "${assignedEmpId}" must belong to the receiving department "${cdr.receiving_dept_id}".`
    );
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // Create the child task in the receiving department
    const childTaskId = _createTaskFromCDR(cdr, assignedEmpId, employee.emp_id);
    const now         = getNow();

    // Update CDR row
    _updateRow(cdrSheet, cdrFound.rowIndex, cdrFound.headers, {
      status:           CDR_STATUS.ACCEPTED,
      child_tsk_id:     childTaskId,
      assigned_emp_id:  assignedEmpId,
      accepted_by_emp_id: employee.emp_id,
      updated_at:       now
    });

    console.log('[CDR] Accepted ' + cdrId + ' → child task ' + childTaskId + ' assigned to ' + assignedEmpId);
    return successResponse({
      cdr_id:       cdrId,
      child_tsk_id: childTaskId,
      message:      'CDR accepted. Child task created: ' + childTaskId
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// rejectCDR(sessionToken, cdrId, reason)
// Receiving DEPT_HEAD or MGMT rejects the CDR. Reason required.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cdrId
 * @param {string} reason - Required rejection reason
 */
function rejectCDR(sessionToken, cdrId, reason) {
  const authResult = _requireAuth(sessionToken, 'CDR_ACCEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!reason || String(reason).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'A rejection reason is required.');
  }

  const cdrSheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const cdrFound = _findRowById(cdrSheet, cdrId);
  if (!cdrFound) return errorResponse('NOT_FOUND', `CDR "${cdrId}" not found.`);

  const cdr = cdrFound.obj;

  if (cdr.status !== CDR_STATUS.PENDING) {
    return errorResponse('CONFLICT', `CDR is already "${cdr.status}" and cannot be rejected.`);
  }

  if (
    employee.role_code === ROLES.DEPT_HEAD &&
    cdr.receiving_dept_id !== employee.dept_id
  ) {
    return errorResponse('FORBIDDEN', 'Only the receiving department head can reject this CDR.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(cdrSheet, cdrFound.rowIndex, cdrFound.headers, {
      status:           CDR_STATUS.REJECTED,
      rejection_reason: reason.trim(),
      updated_at:       getNow()
    });
    console.log('[CDR] Rejected ' + cdrId + ' by ' + employee.emp_id);
    return successResponse({ cdr_id: cdrId, message: 'CDR rejected.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// cancelCDR(sessionToken, cdrId, reason)
// Initiating DEPT_HEAD or MGMT cancels their own CDR. Only from Pending.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cdrId
 * @param {string} reason
 */
function cancelCDR(sessionToken, cdrId, reason) {
  const authResult = _requireAuth(sessionToken, 'CDR_CREATE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!reason || String(reason).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'A cancellation reason is required.');
  }

  const cdrSheet = _getSheet(SHEET_NAMES.CROSS_DEPT_REQUESTS);
  const cdrFound = _findRowById(cdrSheet, cdrId);
  if (!cdrFound) return errorResponse('NOT_FOUND', `CDR "${cdrId}" not found.`);

  const cdr = cdrFound.obj;

  if (cdr.status !== CDR_STATUS.PENDING) {
    return errorResponse('CONFLICT', `CDR is already "${cdr.status}" and cannot be cancelled.`);
  }

  // Only the initiating dept (or MGMT) can cancel
  if (
    employee.role_code === ROLES.DEPT_HEAD &&
    cdr.initiating_dept_id !== employee.dept_id
  ) {
    return errorResponse('FORBIDDEN', 'Only the initiating department head can cancel this CDR.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(cdrSheet, cdrFound.rowIndex, cdrFound.headers, {
      status:           CDR_STATUS.CANCELLED,
      rejection_reason: reason.trim(),   // reuse field for cancellation note
      updated_at:       getNow()
    });
    console.log('[CDR] Cancelled ' + cdrId + ' by ' + employee.emp_id);
    return successResponse({ cdr_id: cdrId, message: 'CDR cancelled.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Creates a child task in the receiving department from an accepted CDR.
 * The child task inherits description and deadline from the CDR.
 * Sets is_cross_dept = true and parent_cdr_id.
 *
 * Returns the new task ID.
 *
 * @param {Object} cdr            - CDR row object
 * @param {string} assignedEmpId  - Employee assigned in receiving dept
 * @param {string} acceptedByEmpId - Accepting employee (created_by)
 * @returns {string} newTaskId
 */
function _createTaskFromCDR(cdr, assignedEmpId, acceptedByEmpId) {
  const taskId = generateId('TASKS');
  const now    = getNow();

  // Determine mgmt oversight from config default
  const mgmtOversightEmpId = getConfigValue('DEFAULT_MGMT_OVERSIGHT_EMP_ID') || '';

  // Approval tier: use suggestApprovalTier for Internal task at Medium priority by default
  const approvalTier = suggestApprovalTier('Internal', 'Medium', false);

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  sheet.appendRow([
    taskId,                              // A tsk_id
    '[CDR] ' + (cdr.description || '').substring(0, 100).trim(), // B title — prefixed for clarity
    cdr.description || '',              // C description
    'Internal',                          // D task_type (CDR tasks are internal work)
    '',                                  // E cli_id
    '',                                  // F prj_id
    acceptedByEmpId,                     // G created_by_emp_id
    assignedEmpId,                       // H assigned_emp_id
    cdr.receiving_dept_id,               // I responsible_dept_id
    mgmtOversightEmpId,                  // J mgmt_oversight_emp_id
    cdr.priority || PRIORITY.MEDIUM,     // K priority (inherited from CDR)
    getToday(),                          // L start_date
    cdr.deadline || '',                  // M deadline
    TASK_STATUS.NOT_STARTED,             // N status
    0,                                   // O progress_pct
    approvalTier,                        // P approval_tier
    APPROVAL_STATUS.NA,                  // Q approval_status
    '',                                  // R current_approver_emp_id
    true,                                // S is_cross_dept
    cdr.cdr_id,                          // T parent_cdr_id
    '',                                  // U dependencies
    '',                                  // V pending_reason
    '',                                  // W pending_reason_detail
    now,                                 // X created_at
    now                                  // Y updated_at
  ]);

  console.log('[CDR] Created child task ' + taskId + ' for CDR ' + cdr.cdr_id);
  return taskId;
}
