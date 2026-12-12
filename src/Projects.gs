/**
 * CWMS — Projects.gs
 * Project management operations.
 *
 * Public entry points (called from client via google.script.run):
 *   getProjectsByClient(sessionToken, cliId)
 *   getAllActiveProjects(sessionToken)
 *   getProjectById(sessionToken, prjId)
 *   createProject(sessionToken, projectData)
 *   updateProject(sessionToken, prjId, updates)
 *
 * Internal:
 *   updateProjectProgress(prjId)  — called by Tasks.gs on task save
 *
 * Phase 3 — Client & Project Management
 */

// ---------------------------------------------------------------------------
// getProjectsByClient(sessionToken, cliId)
// Returns all projects for a given client. Same scope rules as Clients.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cliId
 */
function getProjectsByClient(sessionToken, cliId) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_VIEW_ASSIGNED');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Verify requestor can see this client first
  const clientCheck = getClientById(sessionToken, cliId);
  if (!clientCheck.success) return clientCheck;

  const sheet   = _getSheet(SHEET_NAMES.PROJECTS);
  const data    = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const projects = [];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.cli_id === cliId) {
      projects.push(_publicProjectView(row));
    }
  }

  return successResponse(projects);
}

// ---------------------------------------------------------------------------
// getAllActiveProjects(sessionToken)
// MGMT: all projects.
// DEPT_HEAD: projects where their dept is in responsible_dept_ids.
// EMPLOYEE: projects they have tasks in.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getAllActiveProjects(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_VIEW_ASSIGNED');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.PROJECTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const all     = [];
  for (let i = 1; i < data.length; i++) {
    all.push(_rowToObject(headers, data[i]));
  }

  let visible;
  if (employee.role_code === ROLES.MANAGEMENT) {
    visible = all;
  } else if (employee.role_code === ROLES.DEPT_HEAD) {
    visible = all.filter(p => _deptInProject(p, employee.dept_id));
  } else {
    const empPrjIds = _getProjectIdsForEmployee(employee.emp_id);
    visible = all.filter(p => empPrjIds.has(p.prj_id));
  }

  return successResponse(visible.map(_publicProjectView));
}

// ---------------------------------------------------------------------------
// getProjectById(sessionToken, prjId)
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} prjId
 */
function getProjectById(sessionToken, prjId) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_VIEW_ASSIGNED');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.PROJECTS);
  const found = _findRowById(sheet, prjId);
  if (!found) return errorResponse('NOT_FOUND', `Project "${prjId}" not found.`);

  const project = found.obj;

  if (employee.role_code === ROLES.DEPT_HEAD && !_deptInProject(project, employee.dept_id)) {
    return errorResponse('FORBIDDEN', 'This project is not assigned to your department.');
  }
  if (employee.role_code === ROLES.EMPLOYEE) {
    const ids = _getProjectIdsForEmployee(employee.emp_id);
    if (!ids.has(prjId)) {
      return errorResponse('FORBIDDEN', 'You do not have any tasks for this project.');
    }
  }

  return successResponse(_publicProjectView(project));
}

// ---------------------------------------------------------------------------
// createProject(sessionToken, projectData)
// MGMT only.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {Object} projectData - { cli_id, project_name, description?, start_date,
 *   expected_completion, responsible_dept_ids?, project_status?, milestones?,
 *   remaining_deliverables?, notes? }
 */
function createProject(sessionToken, projectData) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_MANAGE');
  if (!authResult.success) return authResult;

  try {
    validateRequired(projectData, ['cli_id', 'project_name', 'start_date', 'expected_completion']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  // Validate client exists
  const cliSheet = _getSheet(SHEET_NAMES.CLIENTS);
  if (!_findRowById(cliSheet, projectData.cli_id)) {
    return errorResponse('VALIDATION_ERROR', `Client "${projectData.cli_id}" does not exist.`);
  }

  const validStatuses = ['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'];
  const prjStatus     = safeGet(projectData, 'project_status', 'Planning');
  if (!validStatuses.includes(prjStatus)) {
    return errorResponse('VALIDATION_ERROR', `Invalid project_status. Must be one of: ${validStatuses.join(', ')}`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const prjId = generateId('PROJECTS');
    const now   = getNow();

    // Create project Drive folder inside client folder
    let driveFolderId = '';
    try {
      driveFolderId = _createProjectDriveFolder(projectData.cli_id, prjId, projectData.project_name.trim());
    } catch (e) {
      console.warn('[Projects] Drive folder creation failed for ' + prjId + ': ' + e.message);
    }

    const sheet = _getSheet(SHEET_NAMES.PROJECTS);
    sheet.appendRow([
      prjId,
      projectData.cli_id,
      projectData.project_name.trim(),
      safeGet(projectData, 'description', ''),
      projectData.start_date,
      projectData.expected_completion,
      safeGet(projectData, 'responsible_dept_ids', ''),
      prjStatus,
      safeGet(projectData, 'milestones', ''),
      0,                                              // progress_pct starts at 0
      safeGet(projectData, 'remaining_deliverables', ''),
      driveFolderId,
      safeGet(projectData, 'notes', ''),
      authResult.employee.emp_id,
      now,
      now
    ]);

    console.log('[Projects] Created ' + prjId + ' — ' + projectData.project_name);
    return successResponse({ prj_id: prjId, drive_folder_id: driveFolderId, message: 'Project created successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// updateProject(sessionToken, prjId, updates)
// MGMT only. Notes field is internal — allowed since only MGMT reaches here.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} prjId
 * @param {Object} updates
 */
function updateProject(sessionToken, prjId, updates) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_MANAGE');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.PROJECTS);
  const found = _findRowById(sheet, prjId);
  if (!found) return errorResponse('NOT_FOUND', `Project "${prjId}" not found.`);

  const ALLOWED = [
    'project_name', 'description', 'start_date', 'expected_completion',
    'responsible_dept_ids', 'project_status', 'milestones',
    'remaining_deliverables', 'notes'
  ];

  const sanitized = {};
  for (const f of ALLOWED) {
    if (updates[f] !== undefined) sanitized[f] = updates[f];
  }
  if (Object.keys(sanitized).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No updatable fields provided.');
  }

  if (sanitized.project_status) {
    const validStatuses = ['Planning', 'Active', 'On Hold', 'Completed', 'Cancelled'];
    if (!validStatuses.includes(sanitized.project_status)) {
      return errorResponse('VALIDATION_ERROR', `Invalid project_status. Must be one of: ${validStatuses.join(', ')}`);
    }
  }

  sanitized.updated_at = getNow();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, sanitized);
    console.log('[Projects] Updated ' + prjId);
    return successResponse({ prj_id: prjId, message: 'Project updated successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// updateProjectProgress(prjId)
// Called internally (by Tasks.gs) whenever a task's progress_pct changes.
// Recalculates progress_pct as average across all non-Cancelled tasks.
// ---------------------------------------------------------------------------
/**
 * @param {string} prjId
 */
function updateProjectProgress(prjId) {
  if (!prjId) return;

  const taskSheet  = _getSheet(SHEET_NAMES.TASKS);
  const taskData   = taskSheet.getDataRange().getValues();
  if (taskData.length < 2) return;

  const headers     = taskData[0];
  const prjIdCol    = headers.indexOf('prj_id');
  const progressCol = headers.indexOf('progress_pct');
  const statusCol   = headers.indexOf('status');

  if (prjIdCol === -1 || progressCol === -1 || statusCol === -1) return;

  let total = 0;
  let count = 0;
  for (let i = 1; i < taskData.length; i++) {
    if (taskData[i][prjIdCol] === prjId && taskData[i][statusCol] !== TASK_STATUS.CANCELLED) {
      const pct = parseFloat(taskData[i][progressCol]);
      if (!isNaN(pct)) {
        total += pct;
        count++;
      }
    }
  }

  const newProgress = count > 0 ? Math.round(total / count) : 0;

  const prjSheet = _getSheet(SHEET_NAMES.PROJECTS);
  const found    = _findRowById(prjSheet, prjId);
  if (!found) return;

  _updateRow(prjSheet, found.rowIndex, found.headers, {
    progress_pct: newProgress,
    updated_at:   getNow()
  });

  console.log('[Projects] Progress for ' + prjId + ' updated to ' + newProgress + '%');
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

function _deptInProject(project, deptId) {
  const ids = String(project.responsible_dept_ids || '').split(',').map(s => s.trim());
  return ids.includes(deptId);
}

function _getProjectIdsForEmployee(empId) {
  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const data  = sheet.getDataRange().getValues();
  const ids   = new Set();
  if (data.length < 2) return ids;
  const headers     = data[0];
  const assignedCol = headers.indexOf('assigned_emp_id');
  const prjIdCol    = headers.indexOf('prj_id');
  if (assignedCol === -1 || prjIdCol === -1) return ids;
  for (let i = 1; i < data.length; i++) {
    if (data[i][assignedCol] === empId && data[i][prjIdCol]) {
      ids.add(data[i][prjIdCol]);
    }
  }
  return ids;
}

function _createProjectDriveFolder(cliId, prjId, projectName) {
  // Find the client's Drive folder
  const cliSheet = _getSheet(SHEET_NAMES.CLIENTS);
  const cliFound = _findRowById(cliSheet, cliId);
  const folderName = prjId + ' — ' + projectName;

  if (cliFound && cliFound.obj.drive_folder_id) {
    try {
      const clientFolder = DriveApp.getFolderById(cliFound.obj.drive_folder_id);
      const prjFolder    = clientFolder.createFolder(folderName);
      return prjFolder.getId();
    } catch (e) {
      console.warn('[Projects] Could not create inside client folder, creating at root: ' + e.message);
    }
  }

  // Fallback: create at Drive root
  const folder = DriveApp.createFolder(folderName);
  return folder.getId();
}

function _publicProjectView(project) {
  return {
    prj_id:                 project.prj_id,
    cli_id:                 project.cli_id,
    project_name:           project.project_name,
    description:            project.description,
    start_date:             project.start_date,
    expected_completion:    project.expected_completion,
    responsible_dept_ids:   project.responsible_dept_ids,
    project_status:         project.project_status,
    milestones:             project.milestones,
    progress_pct:           project.progress_pct,
    remaining_deliverables: project.remaining_deliverables,
    drive_folder_id:        project.drive_folder_id,
    created_by_emp_id:      project.created_by_emp_id,
    created_at:             project.created_at,
    updated_at:             project.updated_at
    // notes intentionally excluded — 🔒 INTERNAL
  };
}
