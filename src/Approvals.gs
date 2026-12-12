/**
 * CWMS — Approvals.gs
 * Approval Workflows — tasks requiring sign-off move through a tiered review flow.
 *
 * Public entry points (called from client via google.script.run):
 *   requestApproval(sessionToken, taskId)
 *   getMyPendingApprovals(sessionToken)
 *   getApprovalsByTask(sessionToken, taskId)
 *   approveTask(sessionToken, aprId, comments)
 *   requestChanges(sessionToken, aprId, comments)
 *   rejectApproval(sessionToken, aprId, reason)
 *   getApprovalsQueue(sessionToken)
 *
 * Phase 7 — Approval Workflows
 */

// ---------------------------------------------------------------------------
// APR STATUS TRANSITION MAP
// ---------------------------------------------------------------------------
const APR_STATUS = {
  PENDING:          'Pending',
  APPROVED:         'Approved',
  CHANGES_REQUIRED: 'Changes Required',
  REJECTED:         'Rejected'
};

// ---------------------------------------------------------------------------
// requestApproval(sessionToken, taskId)
// Submits a task for approval. Changes task status to In Review.
// Creates an Approvals row and logs a "Submitted" ApprovalHistory entry.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 */
function requestApproval(sessionToken, taskId) {
  const authResult = _requireAuth(sessionToken, 'APPROVAL_REQUEST');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskFound = _findRowById(taskSheet, taskId);
  if (!taskFound) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = taskFound.obj;

  // Scope: employees submit only their own tasks; dept head own dept
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only submit your own tasks for approval.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  // Task must be in a submittable state
  const submittableStatuses = [TASK_STATUS.IN_PROGRESS, TASK_STATUS.NOT_STARTED];
  if (!submittableStatuses.includes(task.status)) {
    return errorResponse('CONFLICT',
      `Task cannot be submitted for approval from status "${task.status}". ` +
      `Task must be In Progress or Not Started.`
    );
  }

  // Approval tier must not be None
  if (!task.approval_tier || task.approval_tier === APPROVAL_TIER.NONE) {
    return errorResponse('CONFLICT', 'This task has no approval tier set. Update the approval tier before submitting.');
  }

  // Determine the approver based on tier
  // Department tier: the dept head of the responsible dept (or any MGMT employee)
  // Management tier: any MGMT employee
  // We use mgmt_oversight_emp_id for Management tier; for Dept tier, the dept head.
  let approverEmpId = '';
  if (task.approval_tier === APPROVAL_TIER.MANAGEMENT) {
    // Use mgmt_oversight_emp_id if set
    approverEmpId = task.mgmt_oversight_emp_id || '';
    if (!approverEmpId) {
      // Fall back to config default
      approverEmpId = getConfigValue('DEFAULT_MGMT_OVERSIGHT_EMP_ID') || '';
    }
  } else if (task.approval_tier === APPROVAL_TIER.DEPARTMENT) {
    // Find the dept head of the responsible department
    const deptSheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
    const deptFound = _findRowById(deptSheet, task.responsible_dept_id);
    if (deptFound && deptFound.obj.dept_head_emp_id) {
      approverEmpId = deptFound.obj.dept_head_emp_id;
    }
    // Fallback: use mgmt oversight
    if (!approverEmpId) approverEmpId = task.mgmt_oversight_emp_id || '';
  }

  // Self-approval prevention
  if (approverEmpId && approverEmpId === employee.emp_id) {
    return errorResponse('CONFLICT', 'You cannot approve your own task. The approver and submitter must be different employees.');
  }

  // Validate approver exists and has correct role
  if (approverEmpId) {
    const approver = _getActiveEmployee(approverEmpId);
    if (!approver) {
      return errorResponse('VALIDATION_ERROR', `Designated approver "${approverEmpId}" is not found or inactive.`);
    }
    if (task.approval_tier === APPROVAL_TIER.MANAGEMENT && approver.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('VALIDATION_ERROR', 'Management-tier tasks can only be approved by an employee with MGMT role.');
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aprId = generateId('APPROVALS');
    const now   = getNow();

    // Insert into Approvals sheet
    const aprSheet = _getSheet(SHEET_NAMES.APPROVALS);
    aprSheet.appendRow([
      aprId,
      taskId,
      employee.emp_id,     // requested_by_emp_id
      approverEmpId,        // approver_emp_id
      task.approval_tier,   // approval_tier
      now,                  // request_date
      APR_STATUS.PENDING,   // status
      '',                   // decision_date
      ''                    // comments
    ]);

    // Update task: status → In Review, approval_status → Pending, current_approver → approverEmpId
    _updateRow(taskSheet, taskFound.rowIndex, taskFound.headers, {
      status:                  TASK_STATUS.IN_REVIEW,
      approval_status:         APPROVAL_STATUS.PENDING,
      current_approver_emp_id: approverEmpId,
      updated_at:              now
    });

    // Log to ApprovalHistory
    _logApprovalHistory(aprId, employee.emp_id, 'Submitted', '');

    console.log('[Approvals] ' + aprId + ' submitted for task ' + taskId + ' by ' + employee.emp_id);
    return successResponse({ apr_id: aprId, approver_emp_id: approverEmpId, message: 'Task submitted for approval.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getMyPendingApprovals(sessionToken)
// Returns all pending approvals where the caller is the designated approver.
// DEPT_HEAD and MGMT only.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getMyPendingApprovals(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'APPROVAL_APPROVE_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet   = _getSheet(SHEET_NAMES.APPROVALS);
  const data    = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const approverCol = headers.indexOf('approver_emp_id');
  const statusCol   = headers.indexOf('status');
  const approvals   = [];

  for (let i = 1; i < data.length; i++) {
    if (
      data[i][approverCol] === employee.emp_id &&
      data[i][statusCol]   === APR_STATUS.PENDING
    ) {
      approvals.push(_rowToObject(headers, data[i]));
    }
  }

  // Enrich with task details
  const enriched = approvals.map(apr => _enrichApproval(apr));
  enriched.sort((a, b) => new Date(b.request_date) - new Date(a.request_date));
  return successResponse(enriched);
}

// ---------------------------------------------------------------------------
// getApprovalsQueue(sessionToken)
// DEPT_HEAD: pending approvals in their dept.
// MGMT: all pending approvals + recent decisions.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} [filters] - { status, approval_tier }
 */
function getApprovalsQueue(sessionToken, filters) {
  const authResult = _requireAuth(sessionToken, 'APPROVAL_APPROVE_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.APPROVALS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const f       = filters || {};
  const rows    = [];

  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);

    // DEPT_HEAD: only approvals they are the approver for, or approvals for their dept tasks
    if (employee.role_code === ROLES.DEPT_HEAD) {
      const isTheirApproval = row.approver_emp_id === employee.emp_id;
      if (!isTheirApproval) {
        // Also show dept-scoped pending approvals where task is in their dept
        const task = _getTaskById(row.tsk_id);
        if (!task || task.responsible_dept_id !== employee.dept_id) continue;
      }
    }

    if (f.status        && row.status        !== f.status)        continue;
    if (f.approval_tier && row.approval_tier !== f.approval_tier) continue;

    rows.push(_enrichApproval(row));
  }

  rows.sort((a, b) => new Date(b.request_date) - new Date(a.request_date));
  return successResponse(rows);
}

// ---------------------------------------------------------------------------
// getApprovalsByTask(sessionToken, taskId)
// Returns all approval records for a given task (full history).
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 */
function getApprovalsByTask(sessionToken, taskId) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Scope check on the task
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskFound = _findRowById(taskSheet, taskId);
  if (!taskFound) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = taskFound.obj;
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only view approvals for your own tasks.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  const sheet   = _getSheet(SHEET_NAMES.APPROVALS);
  const data    = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const tskIdCol = headers.indexOf('tsk_id');
  const approvals = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][tskIdCol] === taskId) {
      approvals.push(_rowToObject(headers, data[i]));
    }
  }

  approvals.sort((a, b) => new Date(b.request_date) - new Date(a.request_date));
  return successResponse(approvals);
}

// ---------------------------------------------------------------------------
// approveTask(sessionToken, aprId, comments)
// Approver marks the approval as Approved. Task → Completed.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} aprId
 * @param {string} [comments]
 */
function approveTask(sessionToken, aprId, comments) {
  const authResult = _requireAuth(sessionToken, 'APPROVAL_APPROVE_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const aprSheet = _getSheet(SHEET_NAMES.APPROVALS);
  const aprFound = _findRowById(aprSheet, aprId);
  if (!aprFound) return errorResponse('NOT_FOUND', `Approval record "${aprId}" not found.`);

  const apr = aprFound.obj;

  if (apr.status !== APR_STATUS.PENDING) {
    return errorResponse('CONFLICT', `This approval is already "${apr.status}" and cannot be actioned.`);
  }

  // Self-approval prevention
  if (apr.requested_by_emp_id === employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You cannot approve a task you submitted for approval.');
  }

  // Role check for Management-tier approvals
  if (apr.approval_tier === APPROVAL_TIER.MANAGEMENT && employee.role_code !== ROLES.MANAGEMENT) {
    return errorResponse('FORBIDDEN', 'Management-tier approvals can only be actioned by employees with MGMT role.');
  }

  // The designated approver must be the one acting (or MGMT can override for dept-tier)
  if (apr.approver_emp_id && apr.approver_emp_id !== employee.emp_id) {
    if (employee.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('FORBIDDEN', 'Only the designated approver or a Management employee can action this approval.');
    }
  }

  // Check open tickets block completion
  if (_hasOpenTicket(apr.tsk_id)) {
    return errorResponse('CONFLICT', 'The task has an open issue ticket. Resolve it before approving.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const now = getNow();

    // Update Approvals row
    _updateRow(aprSheet, aprFound.rowIndex, aprFound.headers, {
      status:        APR_STATUS.APPROVED,
      decision_date: now,
      comments:      comments ? comments.trim() : ''
    });

    // Update task: Completed, approval_status = Approved
    const taskSheet = _getSheet(SHEET_NAMES.TASKS);
    const taskFound = _findRowById(taskSheet, apr.tsk_id);
    if (taskFound) {
      _updateRow(taskSheet, taskFound.rowIndex, taskFound.headers, {
        status:                  TASK_STATUS.COMPLETED,
        approval_status:         APPROVAL_STATUS.APPROVED,
        current_approver_emp_id: '',
        progress_pct:            100,
        updated_at:              now
      });
      // Recalculate project progress
      if (taskFound.obj.prj_id) updateProjectProgress(taskFound.obj.prj_id);
    }

    // Log to ApprovalHistory
    _logApprovalHistory(aprId, employee.emp_id, 'Approved', comments || '');

    console.log('[Approvals] ' + aprId + ' APPROVED by ' + employee.emp_id);
    return successResponse({ apr_id: aprId, tsk_id: apr.tsk_id, message: 'Task approved and marked Completed.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// requestChanges(sessionToken, aprId, comments)
// Approver requests changes. Task → In Progress. Approval stays open for resubmission.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} aprId
 * @param {string} comments - Required feedback
 */
function requestChanges(sessionToken, aprId, comments) {
  const authResult = _requireAuth(sessionToken, 'APPROVAL_APPROVE_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!comments || String(comments).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'Comments are required when requesting changes.');
  }

  const aprSheet = _getSheet(SHEET_NAMES.APPROVALS);
  const aprFound = _findRowById(aprSheet, aprId);
  if (!aprFound) return errorResponse('NOT_FOUND', `Approval record "${aprId}" not found.`);

  const apr = aprFound.obj;

  if (apr.status !== APR_STATUS.PENDING) {
    return errorResponse('CONFLICT', `This approval is already "${apr.status}" and cannot be actioned.`);
  }

  if (apr.requested_by_emp_id === employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You cannot action a task you submitted for approval.');
  }

  if (apr.approval_tier === APPROVAL_TIER.MANAGEMENT && employee.role_code !== ROLES.MANAGEMENT) {
    return errorResponse('FORBIDDEN', 'Management-tier approvals can only be actioned by employees with MGMT role.');
  }

  if (apr.approver_emp_id && apr.approver_emp_id !== employee.emp_id) {
    if (employee.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('FORBIDDEN', 'Only the designated approver or a Management employee can action this approval.');
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const now = getNow();

    // Update Approvals row to Changes Required
    _updateRow(aprSheet, aprFound.rowIndex, aprFound.headers, {
      status:        APR_STATUS.CHANGES_REQUIRED,
      decision_date: now,
      comments:      comments.trim()
    });

    // Update task: In Progress, approval_status = Changes Required
    const taskSheet = _getSheet(SHEET_NAMES.TASKS);
    const taskFound = _findRowById(taskSheet, apr.tsk_id);
    if (taskFound) {
      _updateRow(taskSheet, taskFound.rowIndex, taskFound.headers, {
        status:                  TASK_STATUS.IN_PROGRESS,
        approval_status:         APPROVAL_STATUS.CHANGES_REQUIRED,
        current_approver_emp_id: '',
        updated_at:              now
      });
    }

    // Log to ApprovalHistory
    _logApprovalHistory(aprId, employee.emp_id, 'Changes Requested', comments);

    console.log('[Approvals] ' + aprId + ' CHANGES REQUESTED by ' + employee.emp_id);
    return successResponse({ apr_id: aprId, tsk_id: apr.tsk_id, message: 'Changes requested. Task returned to In Progress.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// rejectApproval(sessionToken, aprId, reason)
// Terminal rejection. Task → In Progress with approval_status = Rejected.
// A fresh requestApproval can be submitted after rejection.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} aprId
 * @param {string} reason - Required rejection reason
 */
function rejectApproval(sessionToken, aprId, reason) {
  const authResult = _requireAuth(sessionToken, 'APPROVAL_APPROVE_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!reason || String(reason).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'A rejection reason is required.');
  }

  const aprSheet = _getSheet(SHEET_NAMES.APPROVALS);
  const aprFound = _findRowById(aprSheet, aprId);
  if (!aprFound) return errorResponse('NOT_FOUND', `Approval record "${aprId}" not found.`);

  const apr = aprFound.obj;

  if (apr.status !== APR_STATUS.PENDING) {
    return errorResponse('CONFLICT', `This approval is already "${apr.status}" and cannot be actioned.`);
  }

  if (apr.requested_by_emp_id === employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You cannot action a task you submitted for approval.');
  }

  if (apr.approval_tier === APPROVAL_TIER.MANAGEMENT && employee.role_code !== ROLES.MANAGEMENT) {
    return errorResponse('FORBIDDEN', 'Management-tier approvals can only be actioned by employees with MGMT role.');
  }

  if (apr.approver_emp_id && apr.approver_emp_id !== employee.emp_id) {
    if (employee.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('FORBIDDEN', 'Only the designated approver or a Management employee can action this approval.');
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const now = getNow();

    // Update Approvals row
    _updateRow(aprSheet, aprFound.rowIndex, aprFound.headers, {
      status:        APR_STATUS.REJECTED,
      decision_date: now,
      comments:      reason.trim()
    });

    // Update task: back to In Progress, approval_status = Rejected
    const taskSheet = _getSheet(SHEET_NAMES.TASKS);
    const taskFound = _findRowById(taskSheet, apr.tsk_id);
    if (taskFound) {
      _updateRow(taskSheet, taskFound.rowIndex, taskFound.headers, {
        status:                  TASK_STATUS.IN_PROGRESS,
        approval_status:         APPROVAL_STATUS.REJECTED,
        current_approver_emp_id: '',
        updated_at:              now
      });
    }

    // Log to ApprovalHistory
    _logApprovalHistory(aprId, employee.emp_id, 'Rejected', reason);

    console.log('[Approvals] ' + aprId + ' REJECTED by ' + employee.emp_id);
    return successResponse({ apr_id: aprId, tsk_id: apr.tsk_id, message: 'Approval rejected. Task returned to In Progress.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Appends an immutable entry to ApprovalHistory.
 * Called on every approval action — never modify existing rows in this sheet.
 * @param {string} aprId
 * @param {string} actionByEmpId
 * @param {string} action - 'Submitted' | 'Approved' | 'Changes Requested' | 'Rejected' | 'Resubmitted'
 * @param {string} comments
 */
function _logApprovalHistory(aprId, actionByEmpId, action, comments) {
  const sheet = _getSheet(SHEET_NAMES.APPROVAL_HISTORY);
  const aphId = generateId('APPROVAL_HISTORY');
  sheet.appendRow([
    aphId,
    aprId,
    actionByEmpId,
    action,
    comments || '',
    getNow()
  ]);
}

/**
 * Fetches a task by ID without auth (internal use only).
 * @param {string} taskId
 * @returns {Object|null}
 */
function _getTaskById(taskId) {
  if (!taskId) return null;
  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const found = _findRowById(sheet, taskId);
  return found ? found.obj : null;
}

/**
 * Enriches an approval object with task details for display.
 * @param {Object} apr
 * @returns {Object}
 */
function _enrichApproval(apr) {
  const task = _getTaskById(apr.tsk_id);
  if (task) {
    apr._task_title        = task.title;
    apr._task_status       = task.status;
    apr._task_priority     = task.priority;
    apr._task_deadline     = task.deadline;
    apr._task_dept_id      = task.responsible_dept_id;
    apr._assigned_emp_id   = task.assigned_emp_id;
  }
  return apr;
}
