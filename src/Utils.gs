/**
 * CWMS — Utils.gs
 * Shared utility functions used across all modules.
 * No business logic here — only generic helpers.
 */

// ---------------------------------------------------------------------------
// _getSheet(sheetName)
// Returns a Sheet object by name from the master spreadsheet.
// Throws a descriptive error if the sheet is not found.
// ---------------------------------------------------------------------------
function _getSheet(sheetName) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error(`Sheet not found: "${sheetName}". Verify the sheet tab name matches SHEET_NAMES in Config.gs.`);
  }
  return sheet;
}

// ---------------------------------------------------------------------------
// _rowToObject(headers, row)
// Maps a row array to a named object using the headers array.
// Example: headers=['emp_id','full_name'], row=['EMP-001','Alice'] → {emp_id:'EMP-001', full_name:'Alice'}
// ---------------------------------------------------------------------------
function _rowToObject(headers, row) {
  const obj = {};
  headers.forEach((header, index) => {
    obj[header] = row[index] !== undefined ? row[index] : null;
  });
  return obj;
}

// ---------------------------------------------------------------------------
// generateId(sheetKey)
// Generates the next sequential ID for a given sheet using LockService.
// sheetKey must be a key in ID_CONFIG (e.g. 'TASKS', 'EMPLOYEES').
// Returns a string like 'TSK-0001', 'EMP-001'.
// ---------------------------------------------------------------------------
function generateId(sheetKey) {
  const idConf = ID_CONFIG[sheetKey];
  if (!idConf) {
    throw new Error(`Unknown sheetKey for generateId: "${sheetKey}". Must be a key in ID_CONFIG.`);
  }

  const { prefix, digits } = idConf;
  const sheetName = SHEET_NAMES[sheetKey];
  const sheet = _getSheet(sheetName);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const data = sheet.getDataRange().getValues();
    // data[0] is headers; data[1..n] are rows
    // ID column is always column A (index 0)
    let nextNum = 1;
    if (data.length > 1) {
      const lastId = data[data.length - 1][0];
      if (lastId && String(lastId).startsWith(prefix)) {
        const numPart = parseInt(String(lastId).replace(prefix, ''), 10);
        if (!isNaN(numPart)) nextNum = numPart + 1;
      }
    }
    return prefix + String(nextNum).padStart(digits, '0');
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// formatDate(date)
// Returns ISO date string YYYY-MM-DD from a Date object or date string.
// ---------------------------------------------------------------------------
function formatDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, '0');
  const dd   = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// ---------------------------------------------------------------------------
// formatDateTime(date)
// Returns ISO datetime string YYYY-MM-DD HH:MM:SS from a Date object.
// ---------------------------------------------------------------------------
function formatDateTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  const datePart = formatDate(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${datePart} ${hh}:${mi}:${ss}`;
}

// ---------------------------------------------------------------------------
// getNow()
// Returns the current datetime as a formatted string (YYYY-MM-DD HH:MM:SS).
// ---------------------------------------------------------------------------
function getNow() {
  return formatDateTime(new Date());
}

// ---------------------------------------------------------------------------
// getToday()
// Returns the current date as a formatted string (YYYY-MM-DD).
// ---------------------------------------------------------------------------
function getToday() {
  return formatDate(new Date());
}

// ---------------------------------------------------------------------------
// validateRequired(obj, fields)
// Throws a VALIDATION_ERROR-style object if any required field is missing or blank.
// fields: array of field name strings.
// ---------------------------------------------------------------------------
function validateRequired(obj, fields) {
  const missing = fields.filter(f => {
    const val = obj[f];
    return val === undefined || val === null || String(val).trim() === '';
  });
  if (missing.length > 0) {
    throw { error: 'VALIDATION_ERROR', message: `Missing required fields: ${missing.join(', ')}`, fields: missing };
  }
}

// ---------------------------------------------------------------------------
// safeGet(obj, key, defaultVal)
// Returns obj[key] if it exists and is not null/undefined, otherwise defaultVal.
// ---------------------------------------------------------------------------
function safeGet(obj, key, defaultVal = null) {
  const val = obj[key];
  return (val !== undefined && val !== null) ? val : defaultVal;
}

// ---------------------------------------------------------------------------
// _findRowById(sheet, idColumnIndex, id)
// Searches a sheet for a row where column[idColumnIndex] === id.
// Returns { rowIndex, rowData, headers } or null if not found.
// rowIndex is 1-based (for use with sheet.getRange(rowIndex, ...)).
// ---------------------------------------------------------------------------
function _findRowById(sheet, id) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return null;
  const headers = data[0];
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === id) {
      return {
        rowIndex: i + 1,  // 1-based for Sheets API
        rowData:  data[i],
        headers:  headers,
        obj:      _rowToObject(headers, data[i])
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// _updateRow(sheet, rowIndex, headers, updates)
// Updates specific fields in a row identified by rowIndex (1-based).
// updates: object of { fieldName: newValue } pairs.
// Only updates fields that exist in the headers array — ignores unknown keys.
// ---------------------------------------------------------------------------
function _updateRow(sheet, rowIndex, headers, updates) {
  for (const [field, value] of Object.entries(updates)) {
    const colIndex = headers.indexOf(field);
    if (colIndex === -1) continue; // field not in this sheet, skip
    sheet.getRange(rowIndex, colIndex + 1).setValue(value); // +1 because Sheets is 1-indexed
  }
}

// ---------------------------------------------------------------------------
// successResponse(data)
// Wraps data in the standard success response envelope.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// _sanitise(val)
// Recursively converts any non-plain value (Date, Error, etc.) to a plain
// string/number/boolean/null so Apps Script can serialise the response.
// Without this, arrays of objects with Date fields come back as the Java
// object reference string "[Ljava.lang.Object;@..." on the client.
// ---------------------------------------------------------------------------
function _sanitise(val) {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    // Return ISO date string; keep time only if non-midnight
    var iso = val.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(val)) return val.map(_sanitise);
  if (typeof val === 'object') {
    var out = {};
    Object.keys(val).forEach(function(k) { out[k] = _sanitise(val[k]); });
    return out;
  }
  // string, number, boolean — pass through
  return val;
}

function successResponse(data) {
  return { success: true, data: _sanitise(data) };
}

// ---------------------------------------------------------------------------
// errorResponse(errorCode, message, extras)
// Wraps an error in the standard error response envelope.
// extras: optional object merged into the response (e.g. { fields: [...] })
// ---------------------------------------------------------------------------
function errorResponse(errorCode, message, extras) {
  return Object.assign({ success: false, error: errorCode, message: message }, extras || {});
}
