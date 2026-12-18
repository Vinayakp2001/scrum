/**
 * CWMS — Employees.gs
 * Employee and Department CRUD operations.
 *
 * Public entry points (called from client via google.script.run):
 *   getMyProfile(sessionToken)
 *   getAllEmployees(sessionToken)
 *   getEmployeesByDept(sessionToken, deptId)
 *   createEmployee(sessionToken, employeeData)
 *   updateEmployee(sessionToken, empId, updates)
 *   deactivateEmployee(sessionToken, empId)
 *   getAllDepartments(sessionToken)
 *
 * Phase 2 — Employee & Department Management
 */

// ---------------------------------------------------------------------------
// getMyProfile(sessionToken)
// Returns the logged-in employee's own record.
// Accessible by all roles.
// ---------------------------------------------------------------------------
/**
 * Returns the authenticated employee's own profile.
 * @param {string} sessionToken
 * @returns {{success: boolean, data?: Object, error?: string}}
 */
function getMyProfile(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'DASHBOARD_EMP');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const found = _findRowById(sheet, employee.emp_id);
  if (!found) {
    return errorResponse('NOT_FOUND', 'Employee record not found.');
  }

  // Enrich with department name
  const enriched = _enrichEmployeeWithDept(found.obj);
  return successResponse(_publicEmployeeView(enriched));
}

// ---------------------------------------------------------------------------
// getAllEmployees(sessionToken)
// Returns all employees. MGMT only.
// ---------------------------------------------------------------------------
/**
 * Returns all employee records.
 * @param {string} sessionToken
 * @returns {{success: boolean, data?: Array, error?: string}}
 */
function getAllEmployees(sessionToken) {
  try {
  const authResult = _requireAuth(sessionToken, 'EMPLOYEE_MANAGE');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const deptMap = _buildDeptMap();

  const employees = [];
  for (let i = 1; i < data.length; i++) {
    const emp = _rowToObject(headers, data[i]);
    emp.dept_name = deptMap[emp.dept_id] || emp.dept_id;
    // Stringify test — catches Error objects from sheet formula errors
    const view = _publicEmployeeView(emp);
    employees.push(view);
  }

  return successResponse(employees);
  } catch (err) {
    console.error('[Employees] getAllEmployees crash: ' + err.message + ' | stack: ' + (err.stack || ''));
    return errorResponse('INTERNAL_ERROR', 'getAllEmployees failed: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// getEmployeesByDept(sessionToken, deptId)
// Returns employees in a specific department.
// MGMT: any dept. DEPT_HEAD: own dept only.
// ---------------------------------------------------------------------------
/**
 * Returns employees belonging to the specified department.
 * @param {string} sessionToken
 * @param {string} deptId
 * @returns {{success: boolean, data?: Array, error?: string}}
 */
function getEmployeesByDept(sessionToken, deptId) {
  const authResult = _requireAuth(sessionToken, 'EMPLOYEE_VIEW_DEPT');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  // Dept head can only view their own department
  if (employee.role_code === ROLES.DEPT_HEAD && employee.dept_id !== deptId) {
    return errorResponse('FORBIDDEN', 'You can only view employees in your own department.');
  }

  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const deptMap = _buildDeptMap();

  const employees = [];
  for (let i = 1; i < data.length; i++) {
    const emp = _rowToObject(headers, data[i]);
    if (emp.dept_id === deptId) {
      emp.dept_name = deptMap[emp.dept_id] || emp.dept_id;
      employees.push(_publicEmployeeView(emp));
    }
  }

  return successResponse(employees);
}

// ---------------------------------------------------------------------------
// createEmployee(sessionToken, employeeData)
// Creates a new employee record. MGMT only.
// ---------------------------------------------------------------------------
/**
 * Creates a new employee. Auto-generates emp_id.
 * @param {string} sessionToken
 * @param {Object} employeeData - { full_name, google_email, dept_id, designation, role_code, date_joined, notes? }
 * @returns {{success: boolean, data?: Object, error?: string}}
 */
function createEmployee(sessionToken, employeeData) {
  const authResult = _requireAuth(sessionToken, 'EMPLOYEE_MANAGE');
  if (!authResult.success) return authResult;

  // Validate required fields
  try {
    validateRequired(employeeData, ['full_name', 'google_email', 'dept_id', 'designation', 'role_code', 'date_joined']);
  } catch (err) {
    return errorResponse(err.error, err.message, { fields: err.fields });
  }

  // Validate role_code
  const validRoles = Object.values(ROLES);
  if (!validRoles.includes(employeeData.role_code)) {
    return errorResponse('VALIDATION_ERROR', `Invalid role_code. Must be one of: ${validRoles.join(', ')}`);
  }

  // Validate department exists
  const deptCheck = _findDeptById(employeeData.dept_id);
  if (!deptCheck) {
    return errorResponse('VALIDATION_ERROR', `Department "${employeeData.dept_id}" does not exist.`);
  }

  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);

  // Check email uniqueness
  if (_emailExists(sheet, employeeData.google_email)) {
    return errorResponse('CONFLICT', `An employee with email "${employeeData.google_email}" already exists.`);
  }

  // Determine dept_head_emp_id: auto-fill from department's head
  const dept = deptCheck;
  const deptHeadEmpId = safeGet(dept, 'dept_head_emp_id', '');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const empId = generateId('EMPLOYEES');
    const now   = getNow();

    sheet.appendRow([
      empId,
      employeeData.full_name.trim(),
      employeeData.google_email.trim().toLowerCase(),
      '',                                              // google_sub — blank until first login
      employeeData.dept_id,
      employeeData.designation.trim(),
      deptHeadEmpId,
      employeeData.role_code,
      EMPLOYMENT_STATUS.ACTIVE,                        // new employees are always Active
      employeeData.date_joined,
      safeGet(employeeData, 'notes', ''),
      now,
      now
    ]);

    console.log(`[Employees] Created ${empId} — ${employeeData.full_name} (${employeeData.role_code})`);
    return successResponse({
      emp_id:    empId,
      full_name: employeeData.full_name.trim(),
      message:   'Employee created successfully.'
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// updateEmployee(sessionToken, empId, updates)
// Updates allowed fields on an employee record. MGMT only.
// ---------------------------------------------------------------------------
/**
 * Updates an employee record. MGMT only.
 * @param {string} sessionToken
 * @param {string} empId
 * @param {Object} updates - Partial employee fields to update
 * @returns {{success: boolean, data?: Object, error?: string}}
 */
function updateEmployee(sessionToken, empId, updates) {
  const authResult = _requireAuth(sessionToken, 'EMPLOYEE_MANAGE');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const found = _findRowById(sheet, empId);
  if (!found) {
    return errorResponse('NOT_FOUND', `Employee "${empId}" not found.`);
  }

  // These fields can be changed by MGMT
  const ALLOWED_FIELDS = [
    'full_name', 'google_email', 'dept_id', 'designation',
    'role_code', 'employment_status', 'date_joined', 'notes',
    'dept_head_emp_id'
  ];

  // google_sub is set only by the system — never manually editable
  const sanitizedUpdates = {};
  for (const field of ALLOWED_FIELDS) {
    if (updates[field] !== undefined) {
      sanitizedUpdates[field] = updates[field];
    }
  }

  if (Object.keys(sanitizedUpdates).length === 0) {
    return errorResponse('VALIDATION_ERROR', 'No updatable fields provided.');
  }

  // Validate role_code if being changed
  if (sanitizedUpdates.role_code) {
    const validRoles = Object.values(ROLES);
    if (!validRoles.includes(sanitizedUpdates.role_code)) {
      return errorResponse('VALIDATION_ERROR', `Invalid role_code. Must be one of: ${validRoles.join(', ')}`);
    }
  }

  // Validate employment_status if being changed
  if (sanitizedUpdates.employment_status) {
    const validStatuses = Object.values(EMPLOYMENT_STATUS);
    if (!validStatuses.includes(sanitizedUpdates.employment_status)) {
      return errorResponse('VALIDATION_ERROR', `Invalid employment_status. Must be one of: ${validStatuses.join(', ')}`);
    }
  }

  // Check email uniqueness if email is changing
  if (sanitizedUpdates.google_email && sanitizedUpdates.google_email !== found.obj.google_email) {
    if (_emailExists(sheet, sanitizedUpdates.google_email, empId)) {
      return errorResponse('CONFLICT', `Email "${sanitizedUpdates.google_email}" is already in use.`);
    }
  }

  // Validate new dept_id if changing
  if (sanitizedUpdates.dept_id) {
    if (!_findDeptById(sanitizedUpdates.dept_id)) {
      return errorResponse('VALIDATION_ERROR', `Department "${sanitizedUpdates.dept_id}" does not exist.`);
    }
  }

  sanitizedUpdates.updated_at = getNow();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, sanitizedUpdates);
    console.log(`[Employees] Updated ${empId} — fields: ${Object.keys(sanitizedUpdates).join(', ')}`);
    return successResponse({ emp_id: empId, message: 'Employee updated successfully.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// deactivateEmployee(sessionToken, empId)
// Sets employment_status = 'Inactive'. MGMT only.
// ---------------------------------------------------------------------------
/**
 * Deactivates an employee (sets status to Inactive). MGMT only.
 * @param {string} sessionToken
 * @param {string} empId
 * @returns {{success: boolean, data?: Object, error?: string}}
 */
function deactivateEmployee(sessionToken, empId) {
  const authResult = _requireAuth(sessionToken, 'EMPLOYEE_MANAGE');
  if (!authResult.success) return authResult;

  // Prevent self-deactivation
  if (authResult.employee.emp_id === empId) {
    return errorResponse('VALIDATION_ERROR', 'You cannot deactivate your own account.');
  }

  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const found = _findRowById(sheet, empId);
  if (!found) {
    return errorResponse('NOT_FOUND', `Employee "${empId}" not found.`);
  }

  if (found.obj.employment_status === EMPLOYMENT_STATUS.INACTIVE) {
    return errorResponse('CONFLICT', `Employee "${empId}" is already inactive.`);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _updateRow(sheet, found.rowIndex, found.headers, {
      employment_status: EMPLOYMENT_STATUS.INACTIVE,
      updated_at: getNow()
    });
    console.log(`[Employees] Deactivated ${empId}`);
    return successResponse({ emp_id: empId, message: 'Employee deactivated. They will be signed out at next access.' });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// getAllDepartments(sessionToken)
// Returns all department records for dropdowns and roster display.
// Accessible by DEPT_HEAD and MGMT.
// ---------------------------------------------------------------------------
/**
 * Returns all departments.
 * @param {string} sessionToken
 * @returns {{success: boolean, data?: Array, error?: string}}
 */
function getAllDepartments(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'EMPLOYEE_VIEW_DEPT');
  if (!authResult.success) return authResult;

  const sheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const depts   = [];
  for (let i = 1; i < data.length; i++) {
    depts.push(_rowToObject(headers, data[i]));
  }

  return successResponse(depts);
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Returns a map of { dept_id: dept_name } from the Departments sheet.
 * @returns {Object}
 */
function _buildDeptMap() {
  const sheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  const data  = sheet.getDataRange().getValues();
  const map   = {};
  if (data.length < 2) return map;
  const headers = data[0];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    map[row.dept_id] = row.dept_name;
  }
  return map;
}

/**
 * Finds a department by its dept_id.
 * @param {string} deptId
 * @returns {Object|null}
 */
function _findDeptById(deptId) {
  const sheet = _getSheet(SHEET_NAMES.DEPARTMENTS);
  const found = _findRowById(sheet, deptId);
  return found ? found.obj : null;
}

/**
 * Checks whether a google_email already exists in the Employees sheet.
 * Pass excludeEmpId to allow the email to match the row being updated.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {string} email
 * @param {string} [excludeEmpId]
 * @returns {boolean}
 */
function _emailExists(sheet, email, excludeEmpId) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return false;
  const headers = data[0];
  const normalizedEmail = email.trim().toLowerCase();

  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.google_email === normalizedEmail && row.emp_id !== excludeEmpId) {
      return true;
    }
  }
  return false;
}

/**
 * Adds dept_name to an employee object by looking up the Departments sheet.
 * @param {Object} emp
 * @returns {Object}
 */
function _enrichEmployeeWithDept(emp) {
  const dept = _findDeptById(emp.dept_id);
  emp.dept_name = dept ? dept.dept_name : emp.dept_id;
  return emp;
}

/**
 * Returns a public-safe view of an employee record.
 * Strips google_sub (internal auth key — never sent to client).
 * @param {Object} emp
 * @returns {Object}
 */
function _publicEmployeeView(emp) {
  // Convert any Date objects to ISO strings — Apps Script's IPC layer can
  // fail silently if the response contains non-plain values.
  function safeDate(val) {
    if (!val) return '';
    if (val instanceof Date) return formatDate(val);
    return String(val).substring(0, 10);
  }
  function safeStr(val) {
    if (val === null || val === undefined) return '';
    if (val instanceof Date) return val.toISOString();
    return String(val);
  }
  return {
    emp_id:            safeStr(emp.emp_id),
    full_name:         safeStr(emp.full_name),
    google_email:      safeStr(emp.google_email),
    dept_id:           safeStr(emp.dept_id),
    dept_name:         safeStr(emp.dept_name),
    designation:       safeStr(emp.designation),
    dept_head_emp_id:  safeStr(emp.dept_head_emp_id),
    role_code:         safeStr(emp.role_code),
    employment_status: safeStr(emp.employment_status),
    date_joined:       safeDate(emp.date_joined),
    notes:             safeStr(emp.notes),
    created_at:        safeStr(emp.created_at),
    updated_at:        safeStr(emp.updated_at)
  };
}
