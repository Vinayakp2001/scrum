/**
 * CWMS — Sprints.gs
 * Weekly sprint planning and management.
 * One sprint per department per week (Monday–Friday).
 * On sprint completion, incomplete tasks are flagged carry_forward = TRUE.
 *
 * Public entry points (called from client via google.script.run):
 *   createSprint(sessionToken, deptId, weekStartDate, targets)
 *   getCurrentSprint(sessionToken, deptId)
 *   getSprintById(sessionToken, sprId)
 *   addTaskToSprint(sessionToken, sprId, taskId)
 *   removeTaskFromSprint(sessionToken, sprId, taskId)
 *   completeSprint(sessionToken, sprId, reviewNotes)
 *   getCarryForwardTasks(sessionToken, deptId)
 *   getAllSprintsSummary(sessionToken)
 *   getSprintTasks(sessionToken, sprId)
 *
 * Phase 9 — Weekly Sprint Management
 */

// Sprint status values
const SPRINT_STATUS = {
  PLANNING:  'Planning',
  ACTIVE:    'Active',
  REVIEW:    'Review',
  COMPLETED: 'Completed'
};

// ---------------------------------------------------------------------------
// createSprint(sessionToken, deptId, weekStartDate, targets)
// DEPT_HEAD (own dept) or MGMT only.
// weekStartDate must be a Monday (YYYY-MM-DD).
// One sprint per dept per week — duplicate rejected.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} deptId
 * @param {string} weekStartDate - YYYY-MM-DD, must be a Monday
 * @param {string} targets       - Sprint goals for the week
 */
function createSprint(sessionToken, deptId, weekStartDate, targets) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!deptId || !weekStartDate || !targets) {
    return errorResponse('VALIDATION_ERROR', 'deptId, weekStartDate, and targets are required.');
  }

  // Scope: DEPT_HEAD can only create for own dept
  if (employee.role_code === ROLES.DEPT_HEAD && deptId !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'Dept Heads can only create sprints for their own department.');
  }

  // Validate department exists
  const deptSheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  if (!_findRowById(deptSheet, deptId)) {
    return errorResponse('NOT_FOUND', `Department "${deptId}" does not exist.`);
  }

  // Validate weekStartDate is a Monday
  const startDate = new Date(weekStartDate);
  if (isNaN(startDate.getTime())) {
    return errorResponse('VALIDATION_ERROR', 'Invalid weekStartDate format. Use YYYY-MM-DD.');
  }
  if (startDate.getDay() !== 1) {
    return errorResponse('VALIDATION_ERROR', 'weekStartDate must be a Monday.');
  }

  // Calculate week_end_date (Friday = start + 4 days)
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + 4);
  const weekEndDate = formatDate(endDate);

  // Enforce one sprint per dept per week
  const sprintSheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const data = sprintSheet.getDataRange().getValues();
  if (data.length > 1) {
    const headers    = data[0];
    const deptCol    = headers.indexOf('dept_id');
    const startCol   = headers.indexOf('week_start_date');
    for (let i = 1; i < data.length; i++) {
      const rowDept  = data[i][deptCol];
      const rowStart = data[i][startCol];
      const rowStartStr = rowStart instanceof Date ? formatDate(rowStart) : String(rowStart);
      if (rowDept === deptId && rowStartStr === weekStartDate) {
        return errorResponse('CONFLICT', `A sprint already exists for department "${deptId}" on week starting "${weekStartDate}".`);
      }
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sprId = generateId('WEEKLY_SPRINTS');
    const now   = getNow();

    sprintSheet.appendRow([
      sprId,                   // A spr_id
      deptId,                  // B dept_id
      weekStartDate,           // C week_start_date
      weekEndDate,             // D week_end_date
      targets.trim(),          // E targets
      SPRINT_STATUS.PLANNING,  // F status
      '',                      // G review_notes
      employee.emp_id,         // H created_by_emp_id
      now                      // I created_at
    ]);

    console.log('[Sprints] Created ' + sprId + ' for dept ' + deptId + ' week ' + weekStartDate);
    return successResponse({ spr_id: sprId, message: 'Sprint created successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getCurrentSprint(sessionToken, deptId)
// Returns the most recent non-Completed sprint for a department.
// DEPT_HEAD (own dept) or MGMT.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} deptId
 */
function getCurrentSprint(sessionToken, deptId) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (employee.role_code === ROLES.DEPT_HEAD && deptId !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'You can only view sprints for your own department.');
  }

  const sheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse(null);

  const headers  = data[0];
  const deptCol  = headers.indexOf('dept_id');
  const statCol  = headers.indexOf('status');
  const startCol = headers.indexOf('week_start_date');

  let current = null;
  let latestStart = null;

  for (let i = 1; i < data.length; i++) {
    if (data[i][deptCol] !== deptId) continue;
    if (data[i][statCol] === SPRINT_STATUS.COMPLETED) continue;

    const rowStart = data[i][startCol];
    const rowStartStr = rowStart instanceof Date ? formatDate(rowStart) : String(rowStart);
    if (!latestStart || rowStartStr > latestStart) {
      latestStart = rowStartStr;
      current = _rowToObject(headers, data[i]);
    }
  }

  return successResponse(current);
}

// ---------------------------------------------------------------------------
// getSprintById(sessionToken, sprId)
// Returns a sprint by ID with scope check.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} sprId
 */
function getSprintById(sessionToken, sprId) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const found = _findRowById(sheet, sprId);
  if (!found) return errorResponse('NOT_FOUND', `Sprint "${sprId}" not found.`);

  const sprint = found.obj;

  if (employee.role_code === ROLES.DEPT_HEAD && sprint.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This sprint is outside your department.');
  }

  return successResponse(sprint);
}

// ---------------------------------------------------------------------------
// addTaskToSprint(sessionToken, sprId, taskId)
// Commits a task to a sprint. DEPT_HEAD (own dept) or MGMT.
// Task must belong to the sprint's responsible dept.
// Rejects if task already in this sprint.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} sprId
 * @param {string} taskId
 */
function addTaskToSprint(sessionToken, sprId, taskId) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Validate sprint
  const sprintSheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const sprintFound = _findRowById(sprintSheet, sprId);
  if (!sprintFound) return errorResponse('NOT_FOUND', `Sprint "${sprId}" not found.`);

  const sprint = sprintFound.obj;

  if (employee.role_code === ROLES.DEPT_HEAD && sprint.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This sprint is outside your department.');
  }

  if (sprint.status === SPRINT_STATUS.COMPLETED) {
    return errorResponse('CONFLICT', 'Cannot add tasks to a completed sprint.');
  }

  // Validate task exists and belongs to sprint's dept
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const taskFound = _findRowById(taskSheet, taskId);
  if (!taskFound) return errorResponse('NOT_FOUND', `Task "${taskId}" not found.`);

  const task = taskFound.obj;
  if (task.responsible_dept_id !== sprint.dept_id) {
    return errorResponse('VALIDATION_ERROR',
      `Task "${taskId}" belongs to department "${task.responsible_dept_id}", not "${sprint.dept_id}".`
    );
  }

  // Check for duplicate: task already committed to this sprint
  const stSheet = _getSheet(SHEET_NAMES.SPRINT_TASKS);
  const stData  = stSheet.getDataRange().getValues();
  if (stData.length > 1) {
    const stHeaders = stData[0];
    const sprCol    = stHeaders.indexOf('spr_id');
    const tskCol    = stHeaders.indexOf('tsk_id');
    for (let i = 1; i < stData.length; i++) {
      if (stData[i][sprCol] === sprId && stData[i][tskCol] === taskId) {
        return errorResponse('CONFLICT', `Task "${taskId}" is already committed to sprint "${sprId}".`);
      }
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    stSheet.appendRow([
      sprId,            // A spr_id
      taskId,           // B tsk_id
      employee.emp_id,  // C committed_by_emp_id
      false,            // D carry_forward
      getNow()          // E created_at
    ]);
    console.log('[Sprints] Added task ' + taskId + ' to sprint ' + sprId);
    return successResponse({ spr_id: sprId, tsk_id: taskId, message: 'Task added to sprint.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// removeTaskFromSprint(sessionToken, sprId, taskId)
// Removes a task from a sprint. DEPT_HEAD (own dept) or MGMT.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} sprId
 * @param {string} taskId
 */
function removeTaskFromSprint(sessionToken, sprId, taskId) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sprintSheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const sprintFound = _findRowById(sprintSheet, sprId);
  if (!sprintFound) return errorResponse('NOT_FOUND', `Sprint "${sprId}" not found.`);

  const sprint = sprintFound.obj;

  if (employee.role_code === ROLES.DEPT_HEAD && sprint.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This sprint is outside your department.');
  }

  if (sprint.status === SPRINT_STATUS.COMPLETED) {
    return errorResponse('CONFLICT', 'Cannot modify a completed sprint.');
  }

  const stSheet = _getSheet(SHEET_NAMES.SPRINT_TASKS);
  const stData  = stSheet.getDataRange().getValues();
  if (stData.length < 2) {
    return errorResponse('NOT_FOUND', `Task "${taskId}" is not in sprint "${sprId}".`);
  }

  const stHeaders = stData[0];
  const sprCol    = stHeaders.indexOf('spr_id');
  const tskCol    = stHeaders.indexOf('tsk_id');

  let rowToDelete = -1;
  for (let i = 1; i < stData.length; i++) {
    if (stData[i][sprCol] === sprId && stData[i][tskCol] === taskId) {
      rowToDelete = i + 1; // 1-based
      break;
    }
  }

  if (rowToDelete === -1) {
    return errorResponse('NOT_FOUND', `Task "${taskId}" is not in sprint "${sprId}".`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    stSheet.deleteRow(rowToDelete);
    console.log('[Sprints] Removed task ' + taskId + ' from sprint ' + sprId);
    return successResponse({ spr_id: sprId, tsk_id: taskId, message: 'Task removed from sprint.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// completeSprint(sessionToken, sprId, reviewNotes)
// Marks sprint complete. Flags all incomplete tasks as carry_forward = TRUE.
// DEPT_HEAD (own dept) or MGMT. reviewNotes required.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} sprId
 * @param {string} reviewNotes
 */
function completeSprint(sessionToken, sprId, reviewNotes) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (!reviewNotes || String(reviewNotes).trim() === '') {
    return errorResponse('VALIDATION_ERROR', 'Review notes are required to complete a sprint.');
  }

  const sprintSheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const sprintFound = _findRowById(sprintSheet, sprId);
  if (!sprintFound) return errorResponse('NOT_FOUND', `Sprint "${sprId}" not found.`);

  const sprint = sprintFound.obj;

  if (employee.role_code === ROLES.DEPT_HEAD && sprint.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This sprint is outside your department.');
  }

  if (![SPRINT_STATUS.ACTIVE, SPRINT_STATUS.REVIEW].includes(sprint.status)) {
    return errorResponse('CONFLICT',
      `Sprint must be in Active or Review status to complete. Current status: "${sprint.status}".`
    );
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // Mark sprint complete
    _updateRow(sprintSheet, sprintFound.rowIndex, sprintFound.headers, {
      status:       SPRINT_STATUS.COMPLETED,
      review_notes: reviewNotes.trim()
    });

    // Flag incomplete sprint tasks as carry_forward
    const stSheet  = _getSheet(SHEET_NAMES.SPRINT_TASKS);
    const stData   = stSheet.getDataRange().getValues();
    const taskSheet = _getSheet(SHEET_NAMES.TASKS);

    let carryCount = 0;
    if (stData.length > 1) {
      const stHeaders = stData[0];
      const sprCol    = stHeaders.indexOf('spr_id');
      const tskCol    = stHeaders.indexOf('tsk_id');
      const cfCol     = stHeaders.indexOf('carry_forward');

      for (let i = 1; i < stData.length; i++) {
        if (stData[i][sprCol] !== sprId) continue;

        const taskId   = stData[i][tskCol];
        const taskFound = _findRowById(taskSheet, taskId);
        if (!taskFound) continue;

        const taskStatus = taskFound.obj.status;
        const isTerminal = [TASK_STATUS.COMPLETED, TASK_STATUS.CANCELLED].includes(taskStatus);

        if (!isTerminal) {
          // Set carry_forward = TRUE for this SprintTasks row
          stSheet.getRange(i + 1, cfCol + 1).setValue(true);
          carryCount++;
        }
      }
    }

    console.log('[Sprints] Completed ' + sprId + ' — ' + carryCount + ' tasks flagged carry-forward');
    return successResponse({
      spr_id:        sprId,
      carry_forward: carryCount,
      message:       `Sprint completed. ${carryCount} task(s) flagged as carry-forward.`
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getCarryForwardTasks(sessionToken, deptId)
// Returns all SprintTasks rows for a dept where carry_forward = true,
// joined with basic task details.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} deptId
 */
function getCarryForwardTasks(sessionToken, deptId) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  if (employee.role_code === ROLES.DEPT_HEAD && deptId !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'You can only view carry-forward tasks for your own department.');
  }

  // Get all sprint IDs for this dept
  const sprintSheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const spData      = sprintSheet.getDataRange().getValues();
  if (spData.length < 2) return successResponse([]);

  const spHeaders = spData[0];
  const spDeptCol = spHeaders.indexOf('dept_id');
  const spIdCol   = spHeaders.indexOf('spr_id');
  const deptSprintIds = new Set();

  for (let i = 1; i < spData.length; i++) {
    if (spData[i][spDeptCol] === deptId) {
      deptSprintIds.add(spData[i][spIdCol]);
    }
  }

  if (deptSprintIds.size === 0) return successResponse([]);

  // Scan SprintTasks for carry_forward rows
  const stSheet  = _getSheet(SHEET_NAMES.SPRINT_TASKS);
  const stData   = stSheet.getDataRange().getValues();
  if (stData.length < 2) return successResponse([]);

  const stHeaders  = stData[0];
  const stSprCol   = stHeaders.indexOf('spr_id');
  const stTskCol   = stHeaders.indexOf('tsk_id');
  const stCfCol    = stHeaders.indexOf('carry_forward');

  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const results   = [];

  for (let i = 1; i < stData.length; i++) {
    if (!deptSprintIds.has(stData[i][stSprCol])) continue;

    const cfVal = stData[i][stCfCol];
    const isCf  = cfVal === true || cfVal === 'TRUE' || cfVal === 'true';
    if (!isCf) continue;

    const stRow  = _rowToObject(stHeaders, stData[i]);
    const taskFd = _findRowById(taskSheet, stRow.tsk_id);
    if (taskFd) {
      stRow.task = taskFd.obj;
    }
    results.push(stRow);
  }

  return successResponse(results);
}

// ---------------------------------------------------------------------------
// getAllSprintsSummary(sessionToken)
// MGMT only. Returns all sprints sorted by created_at desc.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getAllSprintsSummary(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_MGMT');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const sprints = [];
  for (let i = 1; i < data.length; i++) {
    sprints.push(_rowToObject(headers, data[i]));
  }

  sprints.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(sprints);
}

// ---------------------------------------------------------------------------
// getSprintTasks(sessionToken, sprId)
// Returns all SprintTasks rows for a sprint, joined with task info.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} sprId
 */
function getSprintTasks(sessionToken, sprId) {
  const authResult = _requireAuth(sessionToken, 'SPRINT_MANAGE');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sprintSheet = _getSheet(SHEET_NAMES.WEEKLY_SPRINTS);
  const sprintFound = _findRowById(sprintSheet, sprId);
  if (!sprintFound) return errorResponse('NOT_FOUND', `Sprint "${sprId}" not found.`);

  const sprint = sprintFound.obj;
  if (employee.role_code === ROLES.DEPT_HEAD && sprint.dept_id !== employee.dept_id) {
    return errorResponse('FORBIDDEN', 'This sprint is outside your department.');
  }

  const stSheet  = _getSheet(SHEET_NAMES.SPRINT_TASKS);
  const stData   = stSheet.getDataRange().getValues();
  if (stData.length < 2) return successResponse([]);

  const stHeaders = stData[0];
  const sprCol    = stHeaders.indexOf('spr_id');
  const taskSheet = _getSheet(SHEET_NAMES.TASKS);
  const results   = [];

  for (let i = 1; i < stData.length; i++) {
    if (stData[i][sprCol] !== sprId) continue;

    const stRow  = _rowToObject(stHeaders, stData[i]);
    const taskFd = _findRowById(taskSheet, stRow.tsk_id);
    if (taskFd) {
      const t = taskFd.obj;
      stRow.task_title       = t.title;
      stRow.task_status      = t.status;
      stRow.task_priority    = t.priority;
      stRow.assigned_emp_id  = t.assigned_emp_id;
      stRow.deadline         = t.deadline;
      stRow.progress_pct     = t.progress_pct;
    }
    results.push(stRow);
  }

  return successResponse(results);
}
