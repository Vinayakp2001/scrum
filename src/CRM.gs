/**
 * CWMS — CRM.gs
 * Financial and milestone tracking module.
 *
 * Covers three data domains:
 *   - Project Milestones  (ProjectMilestones sheet)
 *   - Project Financials  (ProjectFinancials sheet)
 *   - Invoices            (Invoices sheet)
 *
 * All public functions return the standard envelope:
 *   { success: true, data: ... }  or  { success: false, error: '...', message: '...' }
 *
 * RBAC:
 *   CRM_VIEW_DEPT  — DEPT_HEAD (own dept), MGMT (all)
 *   CRM_EDIT_DEPT  — DEPT_HEAD (own dept), MGMT (all)
 *   CRM_MANAGE     — MGMT only (approve invoices, set agreed price, view all)
 */

// ===========================================================================
// HELPERS
// ===========================================================================

/**
 * Returns a project row object, or null.
 */
function _getProject(prjId) {
  const sheet = _getSheet(SHEET_NAMES.PROJECTS);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return null;
  const headers = data[0];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.prj_id === prjId) return row;
  }
  return null;
}

/**
 * Checks whether the caller's department is involved in a project.
 * Returns true for MGMT always, or if the caller's dept is in
 * responsible_dept_ids (comma-separated).
 */
function _canAccessProject(employee, project) {
  if (employee.role_code === ROLES.MANAGEMENT) return true;
  const deptIds = (project.responsible_dept_ids || '').split(',').map(s => s.trim());
  return deptIds.includes(employee.dept_id);
}

/**
 * Finds a row in a sheet by a field name and value.
 * Returns { rowIndex, row } or null.
 */
function _findRowByField(sheetName, fieldName, value) {
  const sheet = _getSheet(sheetName);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return null;
  const headers = data[0];
  const colIdx  = headers.indexOf(fieldName);
  if (colIdx === -1) return null;
  for (let i = 1; i < data.length; i++) {
    if (data[i][colIdx] === value) {
      return { rowIndex: i + 1, row: _rowToObject(headers, data[i]) };
    }
  }
  return null;
}

/**
 * Updates specific fields on an existing sheet row.
 * fieldsMap: { field_name: value, ... }
 */
function _updateRowFields(sheetName, rowIndex, fieldsMap) {
  const sheet   = _getSheet(sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  for (const [field, value] of Object.entries(fieldsMap)) {
    const col = headers.indexOf(field);
    if (col !== -1) {
      sheet.getRange(rowIndex, col + 1).setValue(value);
    }
  }
}

// ===========================================================================
// MILESTONES
// ===========================================================================

/**
 * createMilestone(sessionToken, prjId, title, description, weightPct)
 * Creates a new project milestone.
 * Requires CRM_EDIT_DEPT; dept head must own the project's dept.
 */
function createMilestone(sessionToken, prjId, title, description, weightPct) {
  const auth = _requireAuth(sessionToken, 'CRM_EDIT_DEPT');
  if (!auth.success) return auth;

  if (!prjId || !title) {
    return errorResponse('VALIDATION_ERROR', 'prjId and title are required.');
  }

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You can only add milestones to projects in your department.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const mstId = generateId('PROJECT_MILESTONES');
    const now   = getNow();
    const sheet = _getSheet(SHEET_NAMES.PROJECT_MILESTONES);

    sheet.appendRow([
      mstId,
      prjId,
      auth.employee.dept_id,
      title,
      description || '',
      weightPct   || 0,
      MILESTONE_STATUS.PENDING,
      '',           // completed_by_emp_id
      '',           // completed_at
      auth.employee.emp_id,
      now,
      now
    ]);

    console.log('[CRM] Milestone created: ' + mstId + ' for project ' + prjId);
    return successResponse({ mst_id: mstId });

  } finally {
    lock.releaseLock();
  }
}

/**
 * updateMilestone(sessionToken, mstId, updates)
 * Updates title, description, or weight_pct on a Pending milestone.
 * updates: { title?, description?, weight_pct? }
 */
function updateMilestone(sessionToken, mstId, updates) {
  const auth = _requireAuth(sessionToken, 'CRM_EDIT_DEPT');
  if (!auth.success) return auth;

  const found = _findRowByField(SHEET_NAMES.PROJECT_MILESTONES, 'mst_id', mstId);
  if (!found) return errorResponse('NOT_FOUND', 'Milestone not found.');

  const { rowIndex, row } = found;

  if (row.status !== MILESTONE_STATUS.PENDING) {
    return errorResponse('INVALID_STATUS', 'Only Pending milestones can be edited.');
  }

  const project = _getProject(row.prj_id);
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot edit milestones outside your department.');
  }

  const fieldsMap = { updated_at: getNow() };
  if (updates.title       !== undefined) fieldsMap.title       = updates.title;
  if (updates.description !== undefined) fieldsMap.description = updates.description;
  if (updates.weight_pct  !== undefined) fieldsMap.weight_pct  = updates.weight_pct;

  _updateRowFields(SHEET_NAMES.PROJECT_MILESTONES, rowIndex, fieldsMap);
  return successResponse({ mst_id: mstId });
}

/**
 * completeMilestone(sessionToken, mstId)
 * Marks a milestone as Completed. Also recalculates project progress_pct.
 */
function completeMilestone(sessionToken, mstId) {
  const auth = _requireAuth(sessionToken, 'CRM_EDIT_DEPT');
  if (!auth.success) return auth;

  const found = _findRowByField(SHEET_NAMES.PROJECT_MILESTONES, 'mst_id', mstId);
  if (!found) return errorResponse('NOT_FOUND', 'Milestone not found.');

  const { rowIndex, row } = found;

  if (row.status === MILESTONE_STATUS.COMPLETED) {
    return errorResponse('INVALID_STATUS', 'Milestone is already completed.');
  }

  const project = _getProject(row.prj_id);
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot complete milestones outside your department.');
  }

  const now = getNow();
  _updateRowFields(SHEET_NAMES.PROJECT_MILESTONES, rowIndex, {
    status:               MILESTONE_STATUS.COMPLETED,
    completed_by_emp_id:  auth.employee.emp_id,
    completed_at:         now,
    updated_at:           now
  });

  // Recalculate project progress_pct from milestone weights
  _recalcProjectProgress(row.prj_id);

  return successResponse({ mst_id: mstId });
}

/**
 * getProjectMilestones(sessionToken, prjId)
 * Returns all milestones for a project.
 */
function getProjectMilestones(sessionToken, prjId) {
  const auth = _requireAuth(sessionToken, 'CRM_VIEW_DEPT');
  if (!auth.success) return auth;

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot view milestones outside your department.');
  }

  const sheet = _getSheet(SHEET_NAMES.PROJECT_MILESTONES);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers     = data[0];
  const milestones  = [];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.prj_id === prjId) milestones.push(row);
  }

  return successResponse(milestones);
}

/**
 * deleteMilestone(sessionToken, mstId)
 * Deletes a Pending milestone. Only the creator or MGMT may delete.
 */
function deleteMilestone(sessionToken, mstId) {
  const auth = _requireAuth(sessionToken, 'CRM_EDIT_DEPT');
  if (!auth.success) return auth;

  const sheet   = _getSheet(SHEET_NAMES.PROJECT_MILESTONES);
  const data    = sheet.getDataRange().getValues();
  const headers = data[0];

  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.mst_id !== mstId) continue;

    if (row.status !== MILESTONE_STATUS.PENDING) {
      return errorResponse('INVALID_STATUS', 'Only Pending milestones can be deleted.');
    }
    if (row.created_by_emp_id !== auth.employee.emp_id && auth.employee.role_code !== ROLES.MANAGEMENT) {
      return errorResponse('FORBIDDEN', 'Only the creator or Management can delete a milestone.');
    }

    sheet.deleteRow(i + 1);
    console.log('[CRM] Milestone deleted: ' + mstId);
    return successResponse({ deleted: mstId });
  }

  return errorResponse('NOT_FOUND', 'Milestone not found.');
}

/**
 * _recalcProjectProgress(prjId)
 * Recalculates and stores project progress_pct based on completed milestone weights.
 * Called internally after completeMilestone().
 */
function _recalcProjectProgress(prjId) {
  try {
    const sheet   = _getSheet(SHEET_NAMES.PROJECT_MILESTONES);
    const data    = sheet.getDataRange().getValues();
    const headers = data[0];

    let totalWeight     = 0;
    let completedWeight = 0;

    for (let i = 1; i < data.length; i++) {
      const row = _rowToObject(headers, data[i]);
      if (row.prj_id !== prjId) continue;
      const w = parseFloat(row.weight_pct) || 0;
      totalWeight += w;
      if (row.status === MILESTONE_STATUS.COMPLETED) completedWeight += w;
    }

    if (totalWeight === 0) return; // no weighted milestones — don't overwrite

    const pct = Math.round((completedWeight / totalWeight) * 100);

    // Write to Projects sheet
    const pSheet   = _getSheet(SHEET_NAMES.PROJECTS);
    const pData    = pSheet.getDataRange().getValues();
    const pHeaders = pData[0];
    const pctCol   = pHeaders.indexOf('progress_pct');
    const updCol   = pHeaders.indexOf('updated_at');

    for (let i = 1; i < pData.length; i++) {
      if (pData[i][pHeaders.indexOf('prj_id')] === prjId) {
        if (pctCol !== -1) pSheet.getRange(i + 1, pctCol + 1).setValue(pct);
        if (updCol !== -1) pSheet.getRange(i + 1, updCol + 1).setValue(getNow());
        break;
      }
    }

    console.log('[CRM] Project ' + prjId + ' progress updated to ' + pct + '%');
  } catch (e) {
    console.error('[CRM] _recalcProjectProgress error: ' + e.message);
  }
}

// ===========================================================================
// FINANCIALS
// ===========================================================================

/**
 * setProjectFinancials(sessionToken, prjId, agreedPrice, currency, notes)
 * Creates or updates the financial record for a project.
 * Setting agreed_price requires CRM_MANAGE (MGMT only).
 */
function setProjectFinancials(sessionToken, prjId, agreedPrice, currency, notes) {
  const auth = _requireAuth(sessionToken, 'CRM_MANAGE');
  if (!auth.success) return auth;

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');

  const existing = _findRowByField(SHEET_NAMES.PROJECT_FINANCIALS, 'prj_id', prjId);
  const now      = getNow();

  if (existing) {
    _updateRowFields(SHEET_NAMES.PROJECT_FINANCIALS, existing.rowIndex, {
      agreed_price: agreedPrice || existing.row.agreed_price,
      currency:     currency    || existing.row.currency,
      notes:        notes       !== undefined ? notes : existing.row.notes,
      updated_at:   now
    });
    return successResponse({ fin_id: existing.row.fin_id, updated: true });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const finId = generateId('PROJECT_FINANCIALS');
    const sheet = _getSheet(SHEET_NAMES.PROJECT_FINANCIALS);

    sheet.appendRow([
      finId,
      prjId,
      agreedPrice || 0,
      currency    || 'INR',
      '[]',         // expenses — empty JSON array
      notes       || '',
      auth.employee.emp_id,
      now,
      now
    ]);

    return successResponse({ fin_id: finId, created: true });

  } finally {
    lock.releaseLock();
  }
}

/**
 * addExpense(sessionToken, prjId, category, description, amount, date)
 * Appends an expense line item to the project's financials record.
 * Requires CRM_EDIT_DEPT; dept heads restricted to their own dept.
 */
function addExpense(sessionToken, prjId, category, description, amount, date) {
  const auth = _requireAuth(sessionToken, 'CRM_EDIT_DEPT');
  if (!auth.success) return auth;

  if (!category || !amount) {
    return errorResponse('VALIDATION_ERROR', 'category and amount are required.');
  }

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot add expenses to projects outside your department.');
  }

  const found = _findRowByField(SHEET_NAMES.PROJECT_FINANCIALS, 'prj_id', prjId);
  if (!found) {
    return errorResponse('NOT_FOUND', 'No financial record exists for this project. Ask Management to set up financials first.');
  }

  const { rowIndex, row } = found;
  let expenses = [];
  try {
    expenses = JSON.parse(row.expenses || '[]');
  } catch (e) {
    expenses = [];
  }

  expenses.push({
    category:        category,
    description:     description || '',
    amount:          parseFloat(amount),
    date:            date        || getNow(),
    added_by_emp_id: auth.employee.emp_id
  });

  _updateRowFields(SHEET_NAMES.PROJECT_FINANCIALS, rowIndex, {
    expenses:   JSON.stringify(expenses),
    updated_at: getNow()
  });

  return successResponse({ expense_count: expenses.length });
}

/**
 * removeExpense(sessionToken, prjId, expenseIndex)
 * Removes an expense by its index in the expenses array.
 * Requires CRM_MANAGE (MGMT only).
 */
function removeExpense(sessionToken, prjId, expenseIndex) {
  const auth = _requireAuth(sessionToken, 'CRM_MANAGE');
  if (!auth.success) return auth;

  const found = _findRowByField(SHEET_NAMES.PROJECT_FINANCIALS, 'prj_id', prjId);
  if (!found) return errorResponse('NOT_FOUND', 'No financial record for this project.');

  const { rowIndex, row } = found;
  let expenses = [];
  try {
    expenses = JSON.parse(row.expenses || '[]');
  } catch (e) {
    return errorResponse('INTERNAL_ERROR', 'Could not parse expenses.');
  }

  if (expenseIndex < 0 || expenseIndex >= expenses.length) {
    return errorResponse('VALIDATION_ERROR', 'Invalid expense index.');
  }

  expenses.splice(expenseIndex, 1);

  _updateRowFields(SHEET_NAMES.PROJECT_FINANCIALS, rowIndex, {
    expenses:   JSON.stringify(expenses),
    updated_at: getNow()
  });

  return successResponse({ expense_count: expenses.length });
}

/**
 * getProjectFinancials(sessionToken, prjId)
 * Returns the financial record with computed net_margin.
 * Requires CRM_VIEW_DEPT; dept heads restricted to their dept.
 */
function getProjectFinancials(sessionToken, prjId) {
  const auth = _requireAuth(sessionToken, 'CRM_VIEW_DEPT');
  if (!auth.success) return auth;

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot view financials outside your department.');
  }

  const found = _findRowByField(SHEET_NAMES.PROJECT_FINANCIALS, 'prj_id', prjId);
  if (!found) return successResponse(null); // no financials set up yet

  const row      = found.row;
  let expenses   = [];
  try {
    expenses = JSON.parse(row.expenses || '[]');
  } catch (e) {
    expenses = [];
  }

  const totalExpenses = expenses.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  const agreedPrice   = parseFloat(row.agreed_price) || 0;

  return successResponse({
    fin_id:        row.fin_id,
    prj_id:        row.prj_id,
    agreed_price:  agreedPrice,
    currency:      row.currency || 'INR',
    expenses:      expenses,
    total_expenses: totalExpenses,
    net_margin:    agreedPrice - totalExpenses,
    notes:         row.notes,
    created_at:    row.created_at,
    updated_at:    row.updated_at
  });
}

// ===========================================================================
// INVOICES
// ===========================================================================

/**
 * createInvoice(sessionToken, prjId, amount, description, dueDate, milestoneIds)
 * Creates a new invoice.
 * - MGMT:      status = 'Draft' (ready to send)
 * - DEPT_HEAD: status = 'Pending Approval' (must be approved by MGMT first)
 * milestoneIds: array of mst_id strings (optional)
 */
function createInvoice(sessionToken, prjId, amount, description, dueDate, milestoneIds) {
  const auth = _requireAuth(sessionToken, 'CRM_EDIT_DEPT');
  if (!auth.success) return auth;

  if (!prjId || !amount) {
    return errorResponse('VALIDATION_ERROR', 'prjId and amount are required.');
  }

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot raise invoices for projects outside your department.');
  }

  const isMgmt  = auth.employee.role_code === ROLES.MANAGEMENT;
  const status  = isMgmt ? INVOICE_STATUS.DRAFT : INVOICE_STATUS.PENDING_APPROVAL;

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const invId = generateId('INVOICES');
    const now   = getNow();
    const sheet = _getSheet(SHEET_NAMES.INVOICES);

    sheet.appendRow([
      invId,
      prjId,
      project.cli_id || '',
      auth.employee.emp_id,
      '',           // approved_by_emp_id
      now,          // invoice_date
      dueDate       || '',
      parseFloat(amount),
      description   || '',
      JSON.stringify(milestoneIds || []),
      status,
      '',           // sent_at
      '',           // payment_received_at
      '',           // notes
      now,
      now
    ]);

    console.log('[CRM] Invoice created: ' + invId + ' status=' + status);
    return successResponse({ inv_id: invId, status: status });

  } finally {
    lock.releaseLock();
  }
}

/**
 * approveInvoice(sessionToken, invId)
 * Approves a Pending Approval invoice. MGMT only.
 * Moves status to 'Draft' (ready to send).
 */
function approveInvoice(sessionToken, invId) {
  const auth = _requireAuth(sessionToken, 'CRM_MANAGE');
  if (!auth.success) return auth;

  const found = _findRowByField(SHEET_NAMES.INVOICES, 'inv_id', invId);
  if (!found) return errorResponse('NOT_FOUND', 'Invoice not found.');

  const { rowIndex, row } = found;
  if (row.status !== INVOICE_STATUS.PENDING_APPROVAL) {
    return errorResponse('INVALID_STATUS', 'Only Pending Approval invoices can be approved.');
  }

  _updateRowFields(SHEET_NAMES.INVOICES, rowIndex, {
    status:              INVOICE_STATUS.DRAFT,
    approved_by_emp_id:  auth.employee.emp_id,
    updated_at:          getNow()
  });

  console.log('[CRM] Invoice approved: ' + invId);
  return successResponse({ inv_id: invId, status: INVOICE_STATUS.DRAFT });
}

/**
 * sendInvoice(sessionToken, invId)
 * Sends the invoice as an HTML email to the client contact. MGMT only.
 * Status moves from Draft → Sent.
 */
function sendInvoice(sessionToken, invId) {
  const auth = _requireAuth(sessionToken, 'CRM_MANAGE');
  if (!auth.success) return auth;

  const found = _findRowByField(SHEET_NAMES.INVOICES, 'inv_id', invId);
  if (!found) return errorResponse('NOT_FOUND', 'Invoice not found.');

  const { rowIndex, row } = found;
  if (row.status !== INVOICE_STATUS.DRAFT) {
    return errorResponse('INVALID_STATUS', 'Only Draft invoices can be sent.');
  }

  // Fetch client contact email
  const clientFound = _findRowByField(SHEET_NAMES.CLIENTS, 'cli_id', row.cli_id);
  if (!clientFound || !clientFound.row.contact_email) {
    return errorResponse('NOT_FOUND', 'Client contact email not found. Update client record first.');
  }

  const client  = clientFound.row;
  const project = _getProject(row.prj_id);

  // Build milestone summary
  let milestoneSummary = '';
  try {
    const mstIds = JSON.parse(row.milestones_included || '[]');
    if (mstIds.length > 0) {
      const mSheet  = _getSheet(SHEET_NAMES.PROJECT_MILESTONES);
      const mData   = mSheet.getDataRange().getValues();
      const mHdrs   = mData[0];
      const lines   = [];
      for (let i = 1; i < mData.length; i++) {
        const mRow = _rowToObject(mHdrs, mData[i]);
        if (mstIds.includes(mRow.mst_id)) {
          lines.push('<li>' + _escHtml(mRow.title) + ' (' + mRow.weight_pct + '%)</li>');
        }
      }
      milestoneSummary = lines.length
        ? '<ul>' + lines.join('') + '</ul>'
        : '<p>No milestone details available.</p>';
    }
  } catch (e) {
    milestoneSummary = '';
  }

  const paymentInstructions = getConfigValue('PAYMENT_INSTRUCTIONS') ||
    'Please contact us for payment details.';

  const currency = 'INR';

  const htmlBody = _buildInvoiceHtml({
    inv_id:              row.inv_id,
    invoice_date:        row.invoice_date,
    due_date:            row.due_date,
    client_name:         client.client_name,
    contact_person:      client.contact_person,
    project_name:        project ? project.project_name : row.prj_id,
    description:         row.description,
    amount:              row.amount,
    currency:            currency,
    milestone_summary:   milestoneSummary,
    payment_instructions: paymentInstructions
  });

  try {
    MailApp.sendEmail({
      to:       client.contact_email,
      subject:  'Invoice ' + row.inv_id + ' — ' + (project ? project.project_name : row.prj_id),
      htmlBody: htmlBody
    });
  } catch (e) {
    console.error('[CRM] Failed to send invoice email: ' + e.message);
    return errorResponse('EMAIL_ERROR', 'Failed to send invoice email: ' + e.message);
  }

  const now = getNow();
  _updateRowFields(SHEET_NAMES.INVOICES, rowIndex, {
    status:     INVOICE_STATUS.SENT,
    sent_at:    now,
    updated_at: now
  });

  console.log('[CRM] Invoice sent: ' + invId + ' to ' + client.contact_email);
  return successResponse({ inv_id: invId, sent_to: client.contact_email });
}

/**
 * markInvoicePaid(sessionToken, invId, receivedDate)
 * Marks a Sent invoice as Paid. MGMT only.
 */
function markInvoicePaid(sessionToken, invId, receivedDate) {
  const auth = _requireAuth(sessionToken, 'CRM_MANAGE');
  if (!auth.success) return auth;

  const found = _findRowByField(SHEET_NAMES.INVOICES, 'inv_id', invId);
  if (!found) return errorResponse('NOT_FOUND', 'Invoice not found.');

  const { rowIndex, row } = found;
  if (row.status !== INVOICE_STATUS.SENT && row.status !== INVOICE_STATUS.OVERDUE) {
    return errorResponse('INVALID_STATUS', 'Only Sent or Overdue invoices can be marked Paid.');
  }

  _updateRowFields(SHEET_NAMES.INVOICES, rowIndex, {
    status:               INVOICE_STATUS.PAID,
    payment_received_at:  receivedDate || getNow(),
    updated_at:           getNow()
  });

  console.log('[CRM] Invoice marked paid: ' + invId);
  return successResponse({ inv_id: invId, status: INVOICE_STATUS.PAID });
}

/**
 * getProjectInvoices(sessionToken, prjId)
 * Returns all invoices for a project.
 * Requires CRM_VIEW_DEPT; dept heads restricted to their dept.
 */
function getProjectInvoices(sessionToken, prjId) {
  const auth = _requireAuth(sessionToken, 'CRM_VIEW_DEPT');
  if (!auth.success) return auth;

  const project = _getProject(prjId);
  if (!project) return errorResponse('NOT_FOUND', 'Project not found.');
  if (!_canAccessProject(auth.employee, project)) {
    return errorResponse('FORBIDDEN', 'You cannot view invoices outside your department.');
  }

  const sheet  = _getSheet(SHEET_NAMES.INVOICES);
  const data   = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const invoices = [];
  for (let i = 1; i < data.length; i++) {
    const row = _rowToObject(headers, data[i]);
    if (row.prj_id === prjId) invoices.push(row);
  }

  return successResponse(invoices);
}

/**
 * getAllInvoices(sessionToken)
 * Returns all invoices across all projects. MGMT only.
 */
function getAllInvoices(sessionToken) {
  const auth = _requireAuth(sessionToken, 'CRM_MANAGE');
  if (!auth.success) return auth;

  const sheet = _getSheet(SHEET_NAMES.INVOICES);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers  = data[0];
  const invoices = [];
  for (let i = 1; i < data.length; i++) {
    invoices.push(_rowToObject(headers, data[i]));
  }

  return successResponse(invoices);
}

// ===========================================================================
// EMAIL TEMPLATE
// ===========================================================================

/**
 * _buildInvoiceHtml(params)
 * Builds the HTML invoice email body.
 */
function _buildInvoiceHtml(p) {
  const fmtAmount = function(n) {
    return (p.currency || 'INR') + ' ' + parseFloat(n).toLocaleString('en-IN', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
  };

  return [
    '<!DOCTYPE html><html><head><meta charset="UTF-8">',
    '<style>',
    'body{font-family:Arial,sans-serif;font-size:14px;color:#202124;margin:0;padding:0;background:#f8f9fa;}',
    '.container{max-width:640px;margin:32px auto;background:#fff;border:1px solid #dadce0;border-radius:8px;overflow:hidden;}',
    '.header{background:#1a73e8;color:#fff;padding:24px 32px;}',
    '.header h1{margin:0;font-size:22px;font-weight:600;}',
    '.header p{margin:4px 0 0;font-size:13px;opacity:.85;}',
    '.body{padding:28px 32px;}',
    '.meta-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;margin-bottom:20px;}',
    '.meta-label{font-size:12px;color:#5f6368;text-transform:uppercase;letter-spacing:.04em;}',
    '.meta-value{font-size:14px;font-weight:500;}',
    '.section-title{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#5f6368;margin:20px 0 8px;}',
    '.amount-box{background:#e8f0fe;border-radius:6px;padding:16px 20px;text-align:center;margin:20px 0;}',
    '.amount-box .label{font-size:12px;color:#1a73e8;text-transform:uppercase;letter-spacing:.05em;}',
    '.amount-box .value{font-size:28px;font-weight:700;color:#1a73e8;margin-top:4px;}',
    '.payment-box{background:#f8f9fa;border-left:4px solid #1a73e8;padding:14px 16px;font-size:13px;border-radius:0 4px 4px 0;}',
    '.footer{background:#f8f9fa;border-top:1px solid #dadce0;padding:16px 32px;font-size:12px;color:#5f6368;text-align:center;}',
    '</style></head><body>',
    '<div class="container">',
    '<div class="header">',
    '<h1>Invoice</h1>',
    '<p>Invoice #' + _escHtml(p.inv_id) + '</p>',
    '</div>',
    '<div class="body">',
    '<div class="meta-grid">',
    '<div><div class="meta-label">Invoice Date</div><div class="meta-value">' + _escHtml(String(p.invoice_date || '')) + '</div></div>',
    '<div><div class="meta-label">Due Date</div><div class="meta-value">' + _escHtml(String(p.due_date || '—')) + '</div></div>',
    '<div><div class="meta-label">Client</div><div class="meta-value">' + _escHtml(p.client_name || '') + '</div></div>',
    '<div><div class="meta-label">Contact</div><div class="meta-value">' + _escHtml(p.contact_person || '') + '</div></div>',
    '<div><div class="meta-label">Project</div><div class="meta-value">' + _escHtml(p.project_name || '') + '</div></div>',
    '</div>',
    '<div class="amount-box"><div class="label">Amount Due</div><div class="value">' + fmtAmount(p.amount) + '</div></div>',
    p.description ? '<div><div class="section-title">Description</div><p>' + _escHtml(p.description) + '</p></div>' : '',
    p.milestone_summary ? '<div><div class="section-title">Milestones Covered</div>' + p.milestone_summary + '</div>' : '',
    '<div class="section-title">Payment Instructions</div>',
    '<div class="payment-box">' + _escHtml(p.payment_instructions) + '</div>',
    '</div>',
    '<div class="footer">This invoice was generated by CWMS. Please do not reply to this email directly.</div>',
    '</div>',
    '</body></html>'
  ].join('\n');
}

/**
 * _escHtml(str)
 * Basic HTML escaping for safe interpolation into email bodies.
 */
function _escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
