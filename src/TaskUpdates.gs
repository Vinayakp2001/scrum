/**
 * CWMS — TaskUpdates.gs
 * Task update log — append-only daily entries per task per employee.
 *
 * Public entry points (called from client via google.script.run):
 *   postTaskUpdate(sessionToken, taskId, updateData)
 *   getTaskUpdates(sessionToken, taskId)
 *   getTodaysTaskUpdates(sessionToken)
 *
 * Phase 5 — Daily Reporting
 */

// ---------------------------------------------------------------------------
// postTaskUpdate(sessionToken, taskId, updateData)
// Appends one update entry. One per task per employee per day.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 * @param {Object} updateData - {
 *   work_completed_today, progress_update, remaining_work,
 *   next_action, pending_reason?
 * }
 */
function postTaskUpdate(sessionToken, taskId, updateData) {
  const authResult = _requireAuth(sessionToken, 'TASK_UPDATE_POST');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Validate required fields
  try {
    validateRequired(updateData, ['work_completed_today', 'progress_update', 'remaining_work', 'next_action']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  // Verify task exists and is accessible to this employee
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskFound = _findRowById(taskSheet, taskId);
  if (!taskFound) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = taskFound.obj;

  // Only assigned employee (or DEPT_HEAD of same dept, or MGMT) can post updates
  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only post updates for tasks assigned to you.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  // Completed or Cancelled tasks cannot receive new updates
  if (task.status === TASK_STATUS.COMPLETED || task.status === TASK_STATUS.CANCELLED) {
    return errorResponse('CONFLICT', `Cannot post an update on a ${task.status} task.`);
  }

  const today = getToday();

  // Enforce one update per task per employee per day
  const updSheet = _getSheet(SHEET_NAMES.TASK_UPDATES);
  if (_updateExistsToday(updSheet, taskId, employee.emp_id, today)) {
    return errorResponse('CONFLICT', `You have already posted an update for task "${taskId}" today.`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const updId = generateId('TASK_UPDATES');
    const now   = getNow();

    updSheet.appendRow([
      updId,
      taskId,
      today,
      employee.emp_id,
      updateData.work_completed_today.trim(),
      updateData.progress_update.trim(),
      updateData.remaining_work.trim(),
      task.status,                                      // snapshot status at time of update
      safeGet(updateData, 'pending_reason', ''),
      updateData.next_action.trim(),
      now
    ]);

    console.log('[TaskUpdates] Posted ' + updId + ' for task ' + taskId + ' by ' + employee.emp_id);
    return successResponse({ upd_id: updId, message: 'Update posted successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getTaskUpdates(sessionToken, taskId)
// Returns all update entries for a task in reverse-chronological order.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} taskId
 */
function getTaskUpdates(sessionToken, taskId) {
  const authResult = _requireAuth(sessionToken, 'TASK_UPDATE_POST');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Verify task exists and is in scope
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskFound = _findRowById(taskSheet, taskId);
  if (!taskFound) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = taskFound.obj;

  if (employee.role_code === ROLES.EMPLOYEE && task.assigned_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'You can only view updates for your own tasks.');
  }
  if (employee.role_code === ROLES.DEPT_HEAD && task.responsible_dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This task is outside your department.');
  }

  const updSheet = _getSheet(SHEET_NAMES.TASK_UPDATES);
  const data     = updSheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const tskIdCol = headers.indexOf('tsk_id');
  const updates  = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][tskIdCol] === taskId) {
      updates.push(_rowToObject(headers, data[i]));
    }
  }

  // Reverse-chronological
  updates.sort((a, b) => {
    const da = new Date(a.created_at || a.update_date);
    const db = new Date(b.created_at || b.update_date);
    return db - da;
  });

  return successResponse(updates);
}

// ---------------------------------------------------------------------------
// getTodaysTaskUpdates(sessionToken)
// Returns updates the authenticated employee has posted today.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getTodaysTaskUpdates(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TASK_UPDATE_POST');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const today    = getToday();
  const updSheet = _getSheet(SHEET_NAMES.TASK_UPDATES);
  const data     = updSheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const empCol      = headers.indexOf('updated_by_emp_id');
  const dateCol     = headers.indexOf('update_date');
  const updates     = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][empCol] === employee.emp_id && String(data[i][dateCol]).slice(0, 10) === today) {
      updates.push(_rowToObject(headers, data[i]));
    }
  }

  return successResponse(updates);
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns true if an update already exists for this task + employee + date.
 */
function _updateExistsToday(sheet, taskId, empId, today) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return false;
  const headers  = data[0];
  const tskCol   = headers.indexOf('tsk_id');
  const empCol   = headers.indexOf('updated_by_emp_id');
  const dateCol  = headers.indexOf('update_date');
  for (let i = 1; i < data.length; i++) {
    if (
      data[i][tskCol]  === taskId &&
      data[i][empCol]  === empId  &&
      String(data[i][dateCol]).slice(0, 10) === today
    ) return true;
  }
  return false;
}
