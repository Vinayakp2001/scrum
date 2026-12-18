/**
 * CWMS — Auth.gs
 * Authentication, session management, and role-based access control.
 *
 * Implements Google Identity Services (GIS) JWT verification via Google's
 * tokeninfo endpoint. See .kiro/steering/06-auth-and-security.md for the
 * full architecture rationale.
 *
 * Public entry points (called from client via google.script.run):
 *   verifyAndLogin(idToken)
 *   logout(sessionToken)
 *
 * Internal guards (called at the top of every server function):
 *   _requireAuth(sessionToken, actionCode)
 *   hasPermission(roleCode, actionCode)
 */

// ---------------------------------------------------------------------------
// Permission matrix — matches the table in 06-auth-and-security.md exactly.
// Keys are ACTION_CODEs. Values list all roles permitted for that action.
// DEPT_HEAD and MGMT notes (own dept, own tasks) are enforced in the
// individual business functions — this table only grants base permission.
// ---------------------------------------------------------------------------
const PERMISSIONS = {
  TASK_CREATE_SELF:            ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  TASK_CREATE_ASSIGN:          ['DEPT_HEAD', 'MGMT'],
  TASK_CREATE_CROSS_DEPT:      ['MGMT'],
  TASK_EDIT_OWN:               ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  TASK_EDIT_DEPT:              ['DEPT_HEAD', 'MGMT'],
  TASK_EDIT_ANY:               ['MGMT'],
  TASK_UPDATE_POST:            ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  TASK_STATUS_CHANGE:          ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  TASK_CANCEL:                 ['MGMT'],
  TASK_MGMT_OVERSIGHT_CHANGE:  ['MGMT'],
  REPORT_SUBMIT_OWN:           ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  TICKET_RAISE:                ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  TICKET_RESOLVE:              ['DEPT_HEAD', 'MGMT'],
  APPROVAL_REQUEST:            ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  APPROVAL_APPROVE_DEPT:       ['DEPT_HEAD', 'MGMT'],
  APPROVAL_APPROVE_MGMT:       ['MGMT'],
  APPROVAL_TIER_RAISE:         ['DEPT_HEAD', 'MGMT'],
  APPROVAL_TIER_LOWER:         ['MGMT'],
  CDR_CREATE:                  ['DEPT_HEAD', 'MGMT'],
  CDR_ACCEPT:                  ['DEPT_HEAD', 'MGMT'],
  SPRINT_CREATE:               ['DEPT_HEAD', 'MGMT'],
  SPRINT_MANAGE:               ['DEPT_HEAD', 'MGMT'],
  EMPLOYEE_VIEW_DEPT:          ['DEPT_HEAD', 'MGMT'],
  EMPLOYEE_MANAGE:             ['MGMT'],
  CLIENT_VIEW_ASSIGNED:        ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  CLIENT_MANAGE:               ['MGMT'],
  DASHBOARD_EMP:               ['EMPLOYEE', 'DEPT_HEAD', 'MGMT'],
  DASHBOARD_DEPT:              ['DEPT_HEAD', 'MGMT'],
  DASHBOARD_MGMT:              ['MGMT'],
  CONFIG_EDIT:                 ['MGMT'],
  RECORD_SOFT_DELETE:          ['MGMT'],
  CRM_VIEW_DEPT:               ['DEPT_HEAD', 'MGMT'],
  CRM_EDIT_DEPT:               ['DEPT_HEAD', 'MGMT'],
  CRM_MANAGE:                  ['MGMT']
};

// ---------------------------------------------------------------------------
// hasPermission(roleCode, actionCode)
// Returns true if roleCode is permitted to perform actionCode.
// ---------------------------------------------------------------------------
function hasPermission(roleCode, actionCode) {
  const allowed = PERMISSIONS[actionCode];
  if (!allowed) {
    console.error(`[Auth] Unknown ACTION_CODE: "${actionCode}"`);
    return false;
  }
  return allowed.includes(roleCode);
}

// ---------------------------------------------------------------------------
// _generateNonce()
// Creates a UUID nonce, stores it in ScriptCache with 5-minute TTL,
// and returns it for embedding in the login page HTML.
// ---------------------------------------------------------------------------
function _generateNonce() {
  const nonce = Utilities.getUuid();
  CacheService.getScriptCache().put(nonce, '1', 300); // 300 seconds = 5 minutes
  console.log('[Auth] Nonce generated and cached.');
  return nonce;
}

// ---------------------------------------------------------------------------
// verifyGoogleIdToken(idToken)
// Calls Google's tokeninfo endpoint to verify the JWT.
// Returns the decoded token claims object on success.
// Throws a structured error object on any verification failure.
// All 8 claim checks from 06-auth-and-security.md Section 4 are applied here.
// ---------------------------------------------------------------------------
function verifyGoogleIdToken(idToken) {
  // --- Step 1: Call tokeninfo endpoint ---
  let response;
  try {
    response = UrlFetchApp.fetch(
      'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
      { muteHttpExceptions: true }
    );
  } catch (e) {
    console.error('[Auth] UrlFetchApp failed calling tokeninfo: ' + e.message);
    throw { error: 'INTERNAL_ERROR', message: 'Token verification service unreachable.' };
  }

  if (response.getResponseCode() !== 200) {
    console.error('[Auth] tokeninfo returned HTTP ' + response.getResponseCode());
    throw { error: 'INVALID_TOKEN', message: 'Token could not be verified.' };
  }

  let claims;
  try {
    claims = JSON.parse(response.getContentText());
  } catch (e) {
    console.error('[Auth] Failed to parse tokeninfo response: ' + e.message);
    throw { error: 'INTERNAL_ERROR', message: 'Unexpected response from token verification service.' };
  }

  // --- Step 2: Verify issuer ---
  const validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
  if (!validIssuers.includes(claims.iss)) {
    console.error('[Auth] Invalid issuer: ' + claims.iss);
    throw { error: 'INVALID_ISSUER', message: 'Token was not issued by Google.' };
  }

  // --- Step 3: Verify audience ---
  const expectedClientId = PropertiesService.getScriptProperties()
    .getProperty(SCRIPT_PROPERTY_KEYS.GOOGLE_CLIENT_ID);
  if (!expectedClientId) {
    console.error('[Auth] GOOGLE_CLIENT_ID Script Property is not set.');
    throw { error: 'INTERNAL_ERROR', message: 'Server authentication is not configured.' };
  }
  if (claims.aud !== expectedClientId) {
    console.error('[Auth] Audience mismatch. Expected: ' + expectedClientId + ', Got: ' + claims.aud);
    throw { error: 'INVALID_AUDIENCE', message: 'Token was not issued for this application.' };
  }

  // --- Step 4: Verify expiry ---
  const nowSecs = Math.floor(Date.now() / 1000);
  if (!claims.exp || parseInt(claims.exp, 10) < nowSecs) {
    console.error('[Auth] Token expired. exp=' + claims.exp + ', now=' + nowSecs);
    throw { error: 'TOKEN_EXPIRED', message: 'Sign-in session has expired. Please sign in again.' };
  }

  // --- Step 5: Verify email is confirmed by Google ---
  if (claims.email_verified !== 'true' && claims.email_verified !== true) {
    console.error('[Auth] Email not verified for: ' + claims.email);
    throw { error: 'EMAIL_NOT_VERIFIED', message: 'Your Google account email has not been verified.' };
  }

  // --- Step 6: Verify nonce ---
  const nonce = claims.nonce;
  if (!nonce) {
    console.error('[Auth] No nonce claim in token.');
    throw { error: 'INVALID_NONCE', message: 'Security check failed. Please sign in again.' };
  }
  const cache = CacheService.getScriptCache();
  const storedNonce = cache.get(nonce);
  if (!storedNonce) {
    console.error('[Auth] Nonce not found in cache (expired or already used).');
    throw { error: 'INVALID_NONCE', message: 'Security check failed. Please sign in again.' };
  }
  cache.remove(nonce); // consume — single use only

  console.log('[Auth] Token verified successfully for sub: ' + claims.sub);
  return claims;
}

// ---------------------------------------------------------------------------
// _findEmployeeByEmail(email)
// Looks up an employee by google_email (fallback for first-time login).
// Returns the employee object or null.
// ---------------------------------------------------------------------------
function _findEmployeeByEmail(email) {
  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return null;

  const headers = data[0];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.google_email === email) {
      return { rowIndex: i + 1, employee: row };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// _findEmployeeBySub(googleSub)
// Looks up an employee by google_sub (primary auth lookup).
// Returns the employee object or null.
// ---------------------------------------------------------------------------
function _findEmployeeBySub(googleSub) {
  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return null;

  const headers = data[0];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.google_sub && row.google_sub === googleSub) {
      return { rowIndex: i + 1, employee: row };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// _populateGoogleSub(rowIndex, googleSub)
// Sets the google_sub field for a first-time login employee.
// Called once per employee — subsequent logins use sub lookup directly.
// ---------------------------------------------------------------------------
function _populateGoogleSub(rowIndex, googleSub) {
  const sheet  = _getSheet(SHEET_NAMES.EMPLOYEES);
  const data   = sheet.getDataRange().getValues();
  const headers = data[0];
  const subCol = headers.indexOf('google_sub');
  const updCol = headers.indexOf('updated_at');

  if (subCol === -1) {
    console.error('[Auth] google_sub column not found in Employees sheet.');
    return;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet.getRange(rowIndex, subCol + 1).setValue(googleSub);
    if (updCol !== -1) {
      sheet.getRange(rowIndex, updCol + 1).setValue(getNow());
    }
    console.log('[Auth] google_sub populated for row ' + rowIndex);
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// createSession(employee)
// Creates a new session token, stores it in CacheService, and returns it.
// Session duration is controlled by SESSION_EXPIRY_HOURS in Config sheet
// (default: 8 hours = 28800 seconds).
// ---------------------------------------------------------------------------
function createSession(employee) {
  const expiryHours = parseInt(getConfigValue('SESSION_EXPIRY_HOURS') || '8', 10);
  const expiryMs    = expiryHours * 60 * 60 * 1000;
  const expirySecs  = expiryHours * 60 * 60;

  const sessionToken = Utilities.getUuid();
  const sessionData  = JSON.stringify({
    emp_id:       employee.emp_id,
    google_sub:   employee.google_sub   || '',
    google_email: employee.google_email || '',
    role_code:    employee.role_code,
    dept_id:      employee.dept_id,
    full_name:    employee.full_name,
    created_at:   Date.now(),
    expires_at:   Date.now() + expiryMs
  });

  CacheService.getScriptCache().put(sessionToken, sessionData, expirySecs);
  console.log('[Auth] Session created for ' + employee.emp_id + ', expires in ' + expiryHours + 'h');

  return sessionToken;
}

// ---------------------------------------------------------------------------
// getEmployeeFromSession(sessionToken)
// Retrieves the session payload from CacheService.
// Returns the parsed session object or null if not found/expired.
// ---------------------------------------------------------------------------
function getEmployeeFromSession(sessionToken) {
  if (!sessionToken) return null;

  const raw = CacheService.getScriptCache().get(sessionToken);
  if (!raw) return null;

  try {
    const session = JSON.parse(raw);
    if (Date.now() > session.expires_at) return null; // double-check expiry
    return session;
  } catch (e) {
    console.error('[Auth] Failed to parse session data: ' + e.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// _requireAuth(sessionToken, actionCode)
// Combined auth guard — validates session, checks employee status,
// and verifies role permission for the given action.
//
// Returns:
//   { success: true, employee: sessionObject }  — on success
//   { success: false, error: 'ERROR_CODE', message: '...' }  — on failure
//
// Every server function that handles data must call this first.
// ---------------------------------------------------------------------------
function _requireAuth(sessionToken, actionCode) {
  // --- Check session token present ---
  if (!sessionToken) {
    return errorResponse('UNAUTHENTICATED', 'No session token provided. Please sign in.');
  }

  // --- Look up session ---
  const session = getEmployeeFromSession(sessionToken);
  if (!session) {
    return errorResponse('SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
  }

  // --- Re-validate employee status from Employees sheet (live check) ---
  // This catches deactivations that happen mid-session.
  // Fall back to email lookup when google_sub is not yet populated (first-login via loginByEmail).
  let result = session.google_sub ? _findEmployeeBySub(session.google_sub) : null;
  if (!result && session.google_email) {
    result = _findEmployeeByEmail(session.google_email);
  }
  if (!result) {
    return errorResponse('NOT_REGISTERED', 'Your account is no longer registered in the system.');
  }
  const { employee } = result;

  if (employee.employment_status !== EMPLOYMENT_STATUS.ACTIVE) {
    console.log('[Auth] Access denied — account inactive: ' + session.emp_id);
    return errorResponse('ACCOUNT_INACTIVE', 'Your account has been deactivated. Please contact your administrator.');
  }

  // --- Check permission ---
  if (actionCode && !hasPermission(employee.role_code, actionCode)) {
    console.log('[Auth] FORBIDDEN — ' + session.emp_id + ' attempted ' + actionCode);
    return errorResponse('FORBIDDEN', "You don't have permission to perform this action.");
  }

  // Merge live employee data into session for callers
  return {
    success: true,
    employee: {
      emp_id:            employee.emp_id,
      full_name:         employee.full_name,
      google_email:      employee.google_email,
      google_sub:        employee.google_sub,
      dept_id:           employee.dept_id,
      role_code:         employee.role_code,
      employment_status: employee.employment_status,
      designation:       employee.designation,
      dept_head_emp_id:  employee.dept_head_emp_id
    }
  };
}

// ---------------------------------------------------------------------------
// logout(sessionToken)
// Removes the session token from CacheService.
// The client should also clear sessionStorage after this call.
// ---------------------------------------------------------------------------
function logout(sessionToken) {
  if (!sessionToken) {
    return errorResponse('VALIDATION_ERROR', 'No session token provided.');
  }
  CacheService.getScriptCache().remove(sessionToken);
  console.log('[Auth] Session removed.');
  return successResponse({ message: 'Logged out successfully.' });
}

// NOTE: verifyAndLogin(idToken) has been removed.
// Apps Script native auth (USER_ACCESSING) replaced the GIS JWT flow.
// Authentication now goes through loginByEmail() called by Code.gs doGet().

// ---------------------------------------------------------------------------
// loginByEmail(email)
// Called from Code.gs after Apps Script has authenticated the user.
// Looks up the employee record, creates a session, returns session token.
// No token verification needed — Apps Script already verified the user.
// ---------------------------------------------------------------------------
function loginByEmail(email) {
  console.log('[Auth] loginByEmail called for: ' + email);

  const result = _findEmployeeByEmail(email);
  if (!result) {
    console.log('[Auth] NOT_REGISTERED — email: ' + email);
    return errorResponse('NOT_REGISTERED', 'This Google account is not registered in CWMS.');
  }

  const employee = result.employee;

  if (employee.employment_status !== EMPLOYMENT_STATUS.ACTIVE) {
    console.log('[Auth] ACCOUNT_INACTIVE — ' + employee.emp_id);
    return errorResponse('ACCOUNT_INACTIVE', 'Your account has been deactivated.');
  }

  const sessionToken = createSession(employee);

  console.log('[Auth] Login success — ' + employee.emp_id + ' (' + employee.role_code + ')');
  return successResponse({
    sessionToken: sessionToken,
    employee: {
      emp_id:       employee.emp_id,
      full_name:    employee.full_name,
      role_code:    employee.role_code,
      dept_id:      employee.dept_id,
      google_email: employee.google_email,
      designation:  employee.designation
    }
  });
}

// NOTE: verifyAndLogin() is intentionally removed.
// Apps Script native auth (USER_ACCESSING) handles authentication.
// loginByEmail() in this file is the entry point called by Code.gs.

// ---------------------------------------------------------------------------
// validateSession(sessionToken)
// Lightweight session check called by the login page to confirm an existing
// sessionStorage token is still valid before redirecting to the app shell.
// Returns the standard success/error envelope.
// ---------------------------------------------------------------------------
function validateSession(sessionToken) {
  if (!sessionToken) {
    return errorResponse('UNAUTHENTICATED', 'No session token.');
  }

  const session = getEmployeeFromSession(sessionToken);
  if (!session) {
    return errorResponse('SESSION_EXPIRED', 'Session expired.');
  }

  // Re-validate live employee status
  const result = _findEmployeeBySub(session.google_sub);
  if (!result) {
    return errorResponse('NOT_REGISTERED', 'Account not found.');
  }
  if (result.employee.employment_status !== EMPLOYMENT_STATUS.ACTIVE) {
    return errorResponse('ACCOUNT_INACTIVE', 'Account deactivated.');
  }

  return successResponse({
    emp_id:    session.emp_id,
    full_name: session.full_name,
    role_code: session.role_code,
    dept_id:   session.dept_id
  });
}
