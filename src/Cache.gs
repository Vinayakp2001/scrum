/**
 * CWMS — Cache.gs
 * Cache sheet read/write helpers for pre-computed dashboard data.
 * Cache sheet columns: A=cache_key, B=cache_value, C=computed_at, D=valid_until
 *
 * Phase 10 — Dashboards
 */

// ---------------------------------------------------------------------------
// setCacheEntry(key, value, validMinutes)
// Writes or updates a cache entry. value must already be a JSON string.
// ---------------------------------------------------------------------------
/**
 * @param {string} key
 * @param {string} value         - JSON-serialized payload
 * @param {number} validMinutes  - How long this entry is valid
 */
function setCacheEntry(key, value, validMinutes) {
  const sheet = _getSheet(SHEET_NAMES.CACHE);
  const data  = sheet.getDataRange().getValues();

  const now       = new Date();
  const validUntil = new Date(now.getTime() + validMinutes * 60 * 1000);
  const computedAt = formatDateTime(now);
  const validUntilStr = formatDateTime(validUntil);

  if (data.length > 1) {
    const headers = data[0];
    const keyCol  = headers.indexOf('cache_key');
    for (let i = 1; i < data.length; i++) {
      if (data[i][keyCol] === key) {
        // Update existing row
        _updateRow(sheet, i + 1, headers, {
          cache_value: value,
          computed_at: computedAt,
          valid_until: validUntilStr
        });
        return;
      }
    }
  }

  // Not found — append new row
  sheet.appendRow([key, value, computedAt, validUntilStr]);
}

// ---------------------------------------------------------------------------
// getCacheEntry(key)
// Returns parsed JSON value if found and not stale. Returns null otherwise.
// ---------------------------------------------------------------------------
/**
 * @param {string} key
 * @returns {*} parsed value or null
 */
function getCacheEntry(key) {
  const sheet = _getSheet(SHEET_NAMES.CACHE);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return null;

  const headers     = data[0];
  const keyCol      = headers.indexOf('cache_key');
  const valueCol    = headers.indexOf('cache_value');
  const validUntilCol = headers.indexOf('valid_until');

  for (let i = 1; i < data.length; i++) {
    if (data[i][keyCol] !== key) continue;

    const validUntilRaw = data[i][validUntilCol];
    const validUntil    = validUntilRaw instanceof Date ? validUntilRaw : new Date(validUntilRaw);
    if (isNaN(validUntil.getTime()) || validUntil < new Date()) {
      return null; // stale
    }

    try {
      return JSON.parse(data[i][valueCol]);
    } catch (e) {
      return null;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// clearCacheEntry(key)
// Deletes the row for a given key (used before a forced refresh).
// ---------------------------------------------------------------------------
/**
 * @param {string} key
 */
function clearCacheEntry(key) {
  const sheet = _getSheet(SHEET_NAMES.CACHE);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return;

  const headers = data[0];
  const keyCol  = headers.indexOf('cache_key');

  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][keyCol] === key) {
      sheet.deleteRow(i + 1);
      return;
    }
  }
}
