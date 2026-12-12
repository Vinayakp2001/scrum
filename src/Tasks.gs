/**
 * CWMS — Tasks.gs
 * Full task lifecycle management.
 *
 * Public entry points (called from client via google.script.run):
 *   createTask(sessionToken, taskData)
 *   getTaskById(sessionToken, taskId)
 *   getMyTasks(sessionToken)
 *   getDeptTasks(sessionToken)
 *   getAllTasks(sessionToken, filters)
 *   updateTask(sessionToken, taskId, updates)
 *   changeTaskStatus(sessionToken, taskId, newStatus, pendingReason, pendingReasonDetail)
 *   cancelTask(sessionToken, taskId, reason)
 *   reassignTask(sessionToken, taskId, newEmpId)
 *
 * Phase 4 — Task Management
 */

// ---------------------------------------------------------------------------
// Status transition map — valid next states from each current state
// Based on lifecycle in 03-functional-requirements.md
// ---------------------------------------------------------------------------
const TASK_TRANSITIONS = {
  [TASK_STATUS.NOT_STARTED]:  [TASK_STATUS.IN_PROGRESS, TASK_STATUS.CANCELLED],
  [TASK_STATUS.IN_PROGRESS]:  [TASK_STATUS.IN_REVIEW, TASK_STATUS.COMPLETED, TASK_STATUS.ON_HOLD, TASK_STATUS.BLOCKED, TASK_STATUS.CANCELLED],
  [TASK_STATUS.ON_HOLD]:      [TASK_STATUS.IN_PROGRESS, TASK_STATUS.CANCELLED],
  [TASK_STATUS.BLOCKED]:      [TASK_STATUS.IN_PROGRESS, TASK_STATUS.CANCELLED],
  [TASK_STATUS.IN_REVIEW]:    [TASK_STATUS.COMPLETED, TASK_STATUS.IN_PROGRESS, TASK_STATUS.CANCELLED],
  [TASK_STATUS.COMPLETED]:    [],   // terminal
  [TASK_STATUS.CANCELLED]:    []    // terminal
};

// Status values that require a pending_reason
const PENDING_REASON_REQUIRED = [TASK_STATUS.ON_HOLD, TASK_STATUS.BLOCKED];

// ---------------------------------------------------------------------------
// createTask(sessionToken, taskData)
// All roles can create tasks; scope rules govern assignment.
// ---------------------------------------------------------------------------
/**
 * Creates a new task. All four accountability fields are mandatory.
 *
 * @param {string} sessionToken
 * @param {Object} taskData - {
 *   title, description?, task_type,
 *   cli_id?, prj_id?,
 *   assigned_emp_id, responsible_dept_id, mgmt_oversight_emp_id?,
 *   priority, start_date, deadline,
 *   approval_tier?,
 *   is_cross_dept?, parent_cdr_id?,
 *   dependencies?, notes?
 * }
 */
function createTask(sessionToken, taskData) {
  const authResult = _requireAuth(sessionToken, 'TASK_CREATE_SELF');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // --- Required fields ---
  try {
    validateRequired(taskData, ['title', 'task_type', 'assigned_emp_id', 'responsible_dept_id', 'priority', 'start_date', 'deadline']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  // --- task_type validation ---
  if (!['Client', 'Internal'].includes(taskData.task_type)) {
    return errorResponse('VALIDATION_ERROR', 'task_type must be Client or Internal.');
  }

  // --- Client tasks need cli_id ---
  if (taskData.task_type === 'Client' && !safeGet(taskData, 'cli_id', '')) {
    return errorResponse('VALIDATION_ERROR', 'cli_id is required for Client tasks.');
  }

  // --- priority validation ---
  if (!Object.values(PRIORITY).includes(taskData.priority)) {
    return errorResponse('VALIDATION_ERROR', `Invalid priority. Must be one of: ${Object.values(PRIORITY).join(', ')}`);
  }

  // --- Assignment scope check ---
  const targetEmpId = taskData.assigned_emp_id;

  if (employee.role_code === ROLES.EMPLOYEE && targetEmpId !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'Employees can only self-assign tasks.');
  }

  if (employee.role_code === ROLES.DEPT_HEAD) {
    // Dept head can assign within own dept
    const targetResult = _getActiveEmployee(targetEmpId);
    if (!targetResult) return errorResponse('NOT_FOUND', `Assigned employee "${targetEmpId}" not found or inactive.`);
    if (targetResult.dept_id !== employee.dept_id) {
      return errorResponse('FORBIDDEN', 'Dept Heads can only assign tasks within their own department.');
    }
  }

  // MGMT can assign to any dept — no additional check needed

  // --- Validate assigned employee is Active ---
  const assignedEmp = _getActiveEmployee(targetEmpId);
  if (!assignedEmp) {
    return errorResponse('VALIDATION_ERROR', `Assigned employee "${targetEmpId}" does not exist or is not Active.`);
  }

  // --- Validate responsible dept exists ---
  const deptSheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  if (!_findRowById(deptSheet, taskData.responsible_dept_id)) {
    return errorResponse('VALIDATION_ERROR', `Department "${taskData.responsible_dept_id}" does not exist.`);
  }

  // --- mgmt_oversight_emp_id: auto-fill from Config if not provided ---
  let mgmtOversightEmpId = safeGet(taskData, 'mgmt_oversight_emp_id', '') ||
                            getConfigValue('DEFAULT_MGMT_OVERSIGHT_EMP_ID') || '';

  // Validate mgmt oversight employee has MGMT role
  if (mgmtOversightEmpId) {
    const oversightEmp = _getActiveEmployee(mgmtOversightEmpId);
    if (!oversightEmp) {
      return errorResponse('VALIDATION_ERROR', `Management oversight employee "${mgmtOversightEmpId}" not found or inactive.`);
    }
    if (oversightEmp.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('VALIDATION_ERROR', `Management oversight must be assigned to an employee with the MGMT role.`);
    }
  }

  // --- Approval tier: auto-suggest if not provided ---
  const isMilestone = false; // milestones set at project level, not task
  let approvalTier = safeGet(taskData, 'approval_tier', '');
  if (!approvalTier || !Object.values(APPROVAL_TIER).includes(approvalTier)) {
    approvalTier = suggestApprovalTier(taskData.task_type, taskData.priority, isMilestone);
  }

  // Approval tier override rules
  if (taskData.approval_tier && taskData.approval_tier !== approvalTier) {
    const requestedTier = taskData.approval_tier;
    if (!Object.values(APPROVAL_TIER).includes(requestedTier)) {
      return errorResponse('VALIDATION_ERROR', `Invalid approval_tier. Must be one of: ${Object.values(APPROVAL_TIER).join(', ')}`);
    }
    // EMPLOYEE cannot change tier
    if (employee.role_code === ROLES.EMPLOYEE) {
      return errorResponse('FORBIDDEN', 'Employees cannot change the approval tier.');
    }
    // DEPT_HEAD can only raise tier
    if (employee.role_code === ROLES.DEPT_HEAD) {
      const tierOrder = { 'None': 0, 'Department': 1, 'Management': 2 };
      if ((tierOrder[requestedTier] || 0) < (tierOrder[approvalTier] || 0)) {
        return errorResponse('FORBIDDEN', 'Dept Heads can only raise the approval tier, not lower it.');
      }
    }
    approvalTier = requestedTier;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const taskId = generateId('TASKS');
    const now    = getNow();

    const sheet = _getSheet(SHEET_NAMES.TASKS);
    sheet.appendRow([
      taskId,                                           // A tsk_id
      taskData.title.trim(),                            // B title
      safeGet(taskData, 'description', ''),             // C description
      taskData.task_type,                               // D task_type
      safeGet(taskData, 'cli_id', ''),                  // E cli_id
      safeGet(taskData, 'prj_id', ''),                  // F prj_id
      employee.emp_id,                                  // G created_by_emp_id (auto, immutable)
      targetEmpId,                                      // H assigned_emp_id
      taskData.responsible_dept_id,                     // I responsible_dept_id
      mgmtOversightEmpId,                               // J mgmt_oversight_emp_id
      taskData.priority,                                // K priority
      taskData.start_date,                              // L start_date
      taskData.deadline,                                // M deadline
      TASK_STATUS.NOT_STARTED,                          // N status (always starts here)
      0,                                                // O progress_pct
      approvalTier,                                     // P approval_tier
      approvalTier === APPROVAL_TIER.NONE               // Q approval_status
        ? APPROVAL_STATUS.NA : APPROVAL_STATUS.NA,
      '',                                               // R current_approver_emp_id
      safeGet(taskData, 'is_cross_dept', false),        // S is_cross_dept
      safeGet(taskData, 'parent_cdr_id', ''),           // T parent_cdr_id
      safeGet(taskData, 'dependencies', ''),            // U dependencies
      '',                                               // V pending_reason
      '',                                               // W pending_reason_detail
      now,                                              // X created_at
      now                                               // Y updated_at
    ]);

    console.log('[Tasks] Created ' + taskId + ' — ' + taskData.title);

    // If linked to a project, recalculate progress (new task starts at 0)
    if (safeGet(taskData, 'prj_id', '')) {
      updateProjectProgress(taskData.prj_id);
    }

    return successResponse({ tsk_id: taskId, message: 'Task created successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getTaskById(sessionToken, taskId)
// Returns a task with scope check.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 */
function getTaskById(sessionToken, taskId) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const found = _findRowById(sheet, taskId);
  if (!found) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = found.obj;

  // Scope: employees see only their own tasks
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only view your own tasks.');
  }
  // Dept head sees own dept tasks
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  return successResponse(task);
}

// ---------------------------------------------------------------------------
// getMyTasks(sessionToken)
// Returns all tasks assigned to the authenticated employee.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getMyTasks(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const assignedCol = headers.indexOf('assigned_emp_id');
  const tasks       = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][assignedCol] === employee.emp_id) {
      tasks.push(_rowToObject(headers, data[i]));
    }
  }

  return successResponse(tasks);
}

// ---------------------------------------------------------------------------
// getDeptTasks(sessionToken)
// Returns all tasks in the authenticated dept head's department.
// DEPT_HEAD and MGMT only.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getDeptTasks(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const deptCol  = headers.indexOf('responsible_dept_id');
  const tasks    = [];

  for (let i = 1; i < data.length; i++) {
    const taskDept = data[i][deptCol];
    // DEPT_HEAD: own dept only; MGMT: all
    if (employee.role_code === ROLES.MANAGEMENT || taskDept === employee.dept_id) {
      tasks.push(_rowToObject(headers, data[i]));
    }
  }

  return successResponse(tasks);
}

// ---------------------------------------------------------------------------
// getAllTasks(sessionToken, filters)
// MGMT only. Optional filters: { status, priority, assigned_emp_id,
//   responsible_dept_id, cli_id, prj_id }
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} [filters]
 */
function getAllTasks(sessionToken, filters) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_ANY');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const f       = filters || {};
  const tasks   = [];

  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (f.status           && row.status            !== f.status)            continue;
    if (f.priority         && row.priority           !== f.priority)          continue;
    if (f.assigned_emp_id  && row.assigned_emp_id    !== f.assigned_emp_id)   continue;
    if (f.responsible_dept_id && row.responsible_dept_id !== f.responsible_dept_id) continue;
    if (f.cli_id           && row.cli_id             !== f.cli_id)            continue;
    if (f.prj_id           && row.prj_id             !== f.prj_id)            continue;
    tasks.push(row);
  }

  return successResponse(tasks);
}

// ---------------------------------------------------------------------------
// updateTask(sessionToken, taskId, updates)
// Field-level permission control. progress_pct only by assigned employee.
// mgmt_oversight_emp_id only by MGMT.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 * @param {Object} updates
 */
function updateTask(sessionToken, taskId, updates) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const found = _findRowById(sheet, taskId);
  if (!found) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = found.obj;

  // Scope check
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only update your own tasks.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  // --- Field-level permission enforcement ---
  // created_by_emp_id: immutable — never updatable
  if (updates.created_by_emp_id !== undefined) {
    return errorResponse('FORBIDDEN', 'created_by_emp_id is immutable and cannot be changed.');
  }

  // assigned_emp_id: only DEPT_HEAD (own dept) or MGMT
  if (updates.assigned_emp_id !== undefined && employee.role_code === ROLES.EMPLOYEE) {
    return errorResponse('FORBIDDEN', 'Employees cannot reassign tasks.');
  }

  // mgmt_oversight_emp_id: MGMT only
  if (updates.mgmt_oversight_emp_id !== undefined && employee.role_code !== ROLES.MANAGEMENT) {
    return errorResponse('FORBIDDEN', 'Only Management can change the management oversight assignment.');
  }

  // progress_pct: only the assigned employee
  if (updates.progress_pct !== undefined && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'Only the assigned employee can update progress percentage.');
  }

  // Validate progress_pct range
  if (updates.progress_pct !== undefined) {
    const pct = parseInt(updates.progress_pct, 10);
    if (isNaN(pct) || pct < 0 || pct > 100) {
      return errorResponse('VALIDATION_ERROR', 'progress_pct must be an integer between 0 and 100.');
    }
    updates.progress_pct = pct;
  }

  // Validate new assigned_emp_id if changing
  if (updates.assigned_emp_id) {
    const newEmp = _getActiveEmployee(updates.assigned_emp_id);
    if (!newEmp) return errorResponse('VALIDATION_ERROR', `Assigned employee "${updates.assigned_emp_id}" not found or inactive.`);
    if (employee.role_code === ROLES.DEPT_HEAD && newEmp.dept_id !== employee.dept_id) {
      return errorResponse('FORBIDDEN', 'Dept Heads can only assign within their department.');
    }
  }

  // Validate new mgmt_oversight_emp_id if changing
  if (updates.mgmt_oversight_emp_id) {
    const newOversight = _getActiveEmployee(updates.mgmt_oversight_emp_id);
    if (!newOversight) return errorResponse('VALIDATION_ERROR', `Management oversight employee "${updates.mgmt_oversight_emp_id}" not found or inactive.`);
    if (newOversight.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('VALIDATION_ERROR', 'Management oversight must be a MGMT role employee.');
    }
  }

  // --- Allowed fields (status changed via changeTaskStatus, not here) ---
  const ALLOWED = [
    'title', 'description', 'task_type', 'cli_id', 'prj_id',
    'assigned_emp_id', 'responsible_dept_id', 'mgmt_oversight_emp_id',
    'priority', 'start_date', 'deadline',
    'progress_pct', 'approval_tier', 'is_cross_dept',
    'parent_cdr_id', 'dependencies'
  ];

  const sanitized = {};
  for (const f of ALLOWED) {
    if (updates[f] !== undefined) sanitized[f] = updates[f];
  }
  if (Object.keys(sanitized).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No updatable fields provided.');
  }

  sanitized.updated_at = getNow();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, sanitized);
    console.log('[Tasks] Updated ' + taskId + ' — fields: ' + Object.keys(sanitized).join(', '));

    // Recalculate project progress if progress_pct changed
    const prjId = sanitized.prj_id || task.prj_id;
    if (sanitized.progress_pct !== undefined && prjId) {
      updateProjectProgress(prjId);
    }

    return successResponse({ tsk_id: taskId, message: 'Task updated successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// changeTaskStatus(sessionToken, taskId, newStatus, pendingReason, pendingReasonDetail)
// Enforces the lifecycle from 03-functional-requirements.md.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 * @param {string} newStatus       - Target status
 * @param {string} [pendingReason] - Required when newStatus = On Hold or Blocked
 * @param {string} [pendingReasonDetail] - Required when pendingReason = 'Other'
 */
function changeTaskStatus(sessionToken, taskId, newStatus, pendingReason, pendingReasonDetail) {
  const authResult = _requireAuth(sessionToken, 'TASK_STATUS_CHANGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Cancelled handled exclusively by cancelTask()
  if (newStatus === TASK_STATUS.CANCELLED) {
    return errorResponse('FORBIDDEN', 'Use cancelTask() to cancel a task.');
  }

  if (!Object.values(TASK_STATUS).includes(newStatus)) {
    return errorResponse('VALIDATION_ERROR', `Invalid status "${newStatus}".`);
  }

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const found = _findRowById(sheet, taskId);
  if (!found) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = found.obj;

  // Scope check
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only update your own tasks.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  // Lifecycle transition check
  const allowedNext = TASK_TRANSITIONS[task.status] || [];
  if (!allowedNext.includes(newStatus)) {
    return errorResponse('VALIDATION_ERROR',
      `Cannot transition from "${task.status}" to "${newStatus}". ` +
      `Allowed: ${allowedNext.filter(s => s !== TASK_STATUS.CANCELLED).join(', ') || 'none'}.`
    );
  }

  // pending_reason required for On Hold and Blocked
  if (PENDING_REASON_REQUIRED.includes(newStatus)) {
    if (!pendingReason || String(pendingReason).trim() === '') {
      return errorResponse('VALIDATION_ERROR', `A pending reason is required when setting status to "${newStatus}".`);
    }
    if (pendingReason === 'Other' && (!pendingReasonDetail || String(pendingReasonDetail).trim() === '')) {
      return errorResponse('VALIDATION_ERROR', 'A detail explanation is required when pending reason is "Other".');
    }
  }

  // Cannot complete a task with an open/under-review ticket
  if (newStatus === TASK_STATUS.COMPLETED) {
    if (_hasOpenTicket(taskId)) {
      return errorResponse('CONFLICT', 'This task has an open or under-review issue ticket. Resolve the ticket before completing the task.');
    }
  }

  const updates = {
    status:     newStatus,
    updated_at: getNow()
  };

  if (PENDING_REASON_REQUIRED.includes(newStatus)) {
    updates.pending_reason        = pendingReason;
    updates.pending_reason_detail = pendingReasonDetail || '';
  } else {
    // Clear pending reason when leaving On Hold / Blocked
    updates.pending_reason        = '';
    updates.pending_reason_detail = '';
  }

  // If task is now Completed, set progress to 100
  if (newStatus === TASK_STATUS.COMPLETED) {
    updates.progress_pct = 100;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, updates);
    console.log('[Tasks] Status change for ' + taskId + ': ' + task.status + ' → ' + newStatus);

    // Recalculate project progress on status changes that affect progress
    const prjId = task.prj_id;
    if (prjId) updateProjectProgress(prjId);

    return successResponse({ tsk_id: taskId, old_status: task.status, new_status: newStatus, message: 'Task status updated.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// cancelTask(sessionToken, taskId, reason)
// MGMT only. Soft-cancels a task (never deleted).
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 * @param {string} reason - Required cancellation reason
 */
function cancelTask(sessionToken, taskId, reason) {
  const authResult = _requireAuth(sessionToken, 'TASK_CANCEL');
  if (!authResult.success) return authResult;

  if (!reason || String(reason).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'A cancellation reason is required.');
  }

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const found = _findRowById(sheet, taskId);
  if (!found) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = found.obj;

  if (task.status === TASK_STATUS.CANCELLED) {
    return errorResponse('CONFLICT', 'Task is already cancelled.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, {
      status:               TASK_STATUS.CANCELLED,
      pending_reason:       reason.trim(),
      pending_reason_detail: '',
      updated_at:           getNow()
    });
    console.log('[Tasks] Cancelled ' + taskId);

    if (task.prj_id) updateProjectProgress(task.prj_id);

    return successResponse({ tsk_id: taskId, message: 'Task cancelled.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// reassignTask(sessionToken, taskId, newEmpId)
// DEPT_HEAD (own dept) or MGMT.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 * @param {string} newEmpId
 */
function reassignTask(sessionToken, taskId, newEmpId) {
  const authResult = _requireAuth(sessionToken, 'TASK_CREATE_ASSIGN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const found = _findRowById(sheet, taskId);
  if (!found) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = found.obj;

  // Dept head scope
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  const newEmp = _getActiveEmployee(newEmpId);
  if (!newEmp) return errorResponse('NOT_FOUND', `Employee "${newEmpId}" not found or inactive.`);

  if (employee.role_code === ROLES.DEPT_HEAD && newEmp.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'Dept Heads can only reassign within their department.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, {
      assigned_emp_id: newEmpId,
      updated_at:      getNow()
    });
    console.log('[Tasks] Reassigned ' + taskId + ' to ' + newEmpId);
    return successResponse({ tsk_id: taskId, assigned_emp_id: newEmpId, message: 'Task reassigned.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns a live active employee object or null.
 * Used for validation checks — does NOT require a session token.
 */
function _getActiveEmployee(empId) {
  if (!empId) return null;
  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const found = _findRowById(sheet, empId);
  if (!found) return null;
  if (found.obj.employment_status !== EMPLOYMENT_STATUS.ACTIVE) return null;
  return found.obj;
}

/**
 * Returns true if the task has at least one open or under-review ticket.
 */
function _hasOpenTicket(taskId) {
  const sheet = _getSheet(SHEET_NAMES.ISSUE_TICKETS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return false;
  const headers    = data[0];
  const tskIdCol   = headers.indexOf('tsk_id');
  const statusCol  = headers.indexOf('ticket_status');
  if (tskIdCol === -1 || statusCol === -1) return false;

  const openStatuses = [TICKET_STATUS.OPEN, TICKET_STATUS.UNDER_REVIEW];
  for (let i = 1; i < data.length; i++) {
    if (data[i][tskIdCol] === taskId && openStatuses.includes(data[i][statusCol])) {
      return true;
    }
  }
  return false;
}
