/**
 * CWMS — Clients.gs
 * Client management operations.
 *
 * Public entry points (called from client via google.script.run):
 *   getAllClients(sessionToken)
 *   getClientById(sessionToken, cliId)
 *   createClient(sessionToken, clientData)
 *   updateClient(sessionToken, cliId, updates)
 *
 * Phase 3 — Client & Project Management
 */

// ---------------------------------------------------------------------------
// getAllClients(sessionToken)
// MGMT: all clients.
// DEPT_HEAD: clients where their dept appears in assigned_dept_ids.
// EMPLOYEE: clients they have tasks for (Tasks sheet lookup).
// ---------------------------------------------------------------------------
/**
 * Returns clients visible to the requesting role.
 * @param {string} sessionToken
 * @returns {{success: boolean, data?: Array, error?: string}}
 */
function getAllClients(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_VIEW_ASSIGNED');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet   = _getSheet(SHEET_NAMES.CLIENTS);
  const data    = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const allRows  = [];
  for (let i = 1; i < data.length; i++) {
    allRows.push(_rowToObject(headers, data[i]));
  }

  let visible;
  if (employee.role_code === ROLES.MANAGEMENT) {
    visible = allRows;
  } else if (employee.role_code === ROLES.DEPT_HEAD) {
    visible = allRows.filter(c => _deptAssignedToClient(c, employee.dept_id));
  } else {
    // EMPLOYEE: only clients they have tasks for
    const empTaskClientIds = _getClientIdsForEmployee(employee.emp_id);
    visible = allRows.filter(c => empTaskClientIds.has(c.cli_id));
  }

  return successResponse(visible.map(_publicClientView));
}

// ---------------------------------------------------------------------------
// getClientById(sessionToken, cliId)
// Returns a single client record. Same scope rules as getAllClients.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cliId
 */
function getClientById(sessionToken, cliId) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_VIEW_ASSIGNED');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.CLIENTS);
  const found = _findRowById(sheet, cliId);
  if (!found) return errorResponse('NOT_FOUND', `Client "${cliId}" not found.`);

  const client = found.obj;

  // Scope check
  if (employee.role_code === ROLES.DEPT_HEAD && !_deptAssignedToClient(client, employee.dept_id)) {
    return errorResponse('FORBIDDEN', 'This client is not assigned to your department.');
  }
  if (employee.role_code === ROLES.EMPLOYEE) {
    const ids = _getClientIdsForEmployee(employee.emp_id);
    if (!ids.has(cliId)) {
      return errorResponse('FORBIDDEN', 'You do not have any tasks for this client.');
    }
  }

  return successResponse(_publicClientView(client));
}

// ---------------------------------------------------------------------------
// createClient(sessionToken, clientData)
// MGMT only. Auto-generates cli_id. Creates Drive folder.
// ---------------------------------------------------------------------------
/**
 * Creates a new client record.
 * @param {string} sessionToken
 * @param {Object} clientData - { client_name, contact_person, contact_email, contact_phone?,
 *   business_description?, services_provided?, assigned_dept_ids?, onboarding_date?,
 *   client_status?, internal_notes? }
 */
function createClient(sessionToken, clientData) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_MANAGE');
  if (!authResult.success) return authResult;

  try {
    validateRequired(clientData, ['client_name', 'contact_person', 'contact_email']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  const validStatuses = ['Active', 'On Hold', 'Churned', 'Prospect'];
  const clientStatus  = safeGet(clientData, 'client_status', 'Active');
  if (!validStatuses.includes(clientStatus)) {
    return errorResponse('VALIDATION_ERROR', `Invalid client_status. Must be one of: ${validStatuses.join(', ')}`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cliId = generateId('CLIENTS');
    const now   = getNow();

    // Attempt to create Drive folder — non-fatal if it fails
    let driveFolderId = '';
    try {
      driveFolderId = createClientDriveFolder(cliId, clientData.client_name.trim());
    } catch (e) {
      console.warn('[Clients] Drive folder creation failed for ' + cliId + ': ' + e.message);
    }

    const sheet = _getSheet(SHEET_NAMES.CLIENTS);
    sheet.appendRow([
      cliId,
      clientData.client_name.trim(),
      clientData.contact_person.trim(),
      clientData.contact_email.trim().toLowerCase(),
      safeGet(clientData, 'contact_phone', ''),
      safeGet(clientData, 'business_description', ''),
      safeGet(clientData, 'services_provided', ''),
      safeGet(clientData, 'assigned_dept_ids', ''),
      safeGet(clientData, 'onboarding_date', getToday()),
      clientStatus,
      safeGet(clientData, 'internal_notes', ''),
      driveFolderId,
      now,
      now
    ]);

    console.log('[Clients] Created ' + cliId + ' — ' + clientData.client_name);
    return successResponse({ cli_id: cliId, drive_folder_id: driveFolderId, message: 'Client created successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// updateClient(sessionToken, cliId, updates)
// MGMT only. Updates allowed fields.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} cliId
 * @param {Object} updates
 */
function updateClient(sessionToken, cliId, updates) {
  const authResult = _requireAuth(sessionToken, 'CLIENT_MANAGE');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.CLIENTS);
  const found = _findRowById(sheet, cliId);
  if (!found) return errorResponse('NOT_FOUND', `Client "${cliId}" not found.`);

  const ALLOWED = [
    'client_name', 'contact_person', 'contact_email', 'contact_phone',
    'business_description', 'services_provided', 'assigned_dept_ids',
    'onboarding_date', 'client_status', 'internal_notes'
  ];

  const sanitized = {};
  for (const f of ALLOWED) {
    if (updates[f] !== undefined) sanitized[f] = updates[f];
  }
  if (Object.keys(sanitized).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No updatable fields provided.');
  }

  if (sanitized.client_status) {
    const validStatuses = ['Active', 'On Hold', 'Churned', 'Prospect'];
    if (!validStatuses.includes(sanitized.client_status)) {
      return errorResponse('VALIDATION_ERROR', `Invalid client_status. Must be one of: ${validStatuses.join(', ')}`);
    }
  }

  sanitized.updated_at = getNow();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, sanitized);
    console.log('[Clients] Updated ' + cliId);
    return successResponse({ cli_id: cliId, message: 'Client updated successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// createClientDriveFolder(cliId, clientName)
// Creates a Drive folder for the client. Returns the folder ID.
// ---------------------------------------------------------------------------
/**
 * @param {string} cliId
 * @param {string} clientName
 * @returns {string} Drive folder ID
 */
function createClientDriveFolder(cliId, clientName) {
  const folderName = cliId + ' — ' + clientName;
  const folder     = DriveApp.createFolder(folderName);
  console.log('[Clients] Drive folder created: ' + folder.getId() + ' (' + folderName + ')');
  return folder.getId();
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns true if deptId is in client's assigned_dept_ids (comma-separated).
 */
function _deptAssignedToClient(client, deptId) {
  const ids = String(client.assigned_dept_ids || '').split(',').map(s => s.trim());
  return ids.includes(deptId);
}

/**
 * Returns a Set of cli_ids that the given employee has tasks assigned to.
 */
function _getClientIdsForEmployee(empId) {
  const sheet = _getSheet(SHEET_NAMES.TASKS);
  const data  = sheet.getDataRange().getValues();
  const ids   = new Set();
  if (data.length < 2) return ids;
  const headers    = data[0];
  const assignedCol = headers.indexOf('assigned_emp_id');
  const cliIdCol    = headers.indexOf('cli_id');
  if (assignedCol === -1 || cliIdCol === -1) return ids;
  for (let i = 1; i < data.length; i++) {
    if (data[i][assignedCol] === empId && data[i][cliIdCol]) {
      ids.add(data[i][cliIdCol]);
    }
  }
  return ids;
}

/**
 * Strips internal_notes from a client record before returning to any client.
 */
function _publicClientView(client) {
  return {
    cli_id:              client.cli_id,
    client_name:         client.client_name,
    contact_person:      client.contact_person,
    contact_email:       client.contact_email,
    contact_phone:       client.contact_phone,
    business_description: client.business_description,
    services_provided:   client.services_provided,
    assigned_dept_ids:   client.assigned_dept_ids,
    onboarding_date:     client.onboarding_date,
    client_status:       client.client_status,
    drive_folder_id:     client.drive_folder_id,
    created_at:          client.created_at,
    updated_at:          client.updated_at
    // internal_notes intentionally excluded — 🔒 INTERNAL
  };
}
