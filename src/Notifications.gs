/**
 * CWMS — Notifications.gs
 * Email notification dispatch, batching, and quota management.
 *
 * Design: Email-first, in-app fallback.
 * Every notification is ALWAYS written to NotificationsQueue first.
 * Email is then attempted by processPendingNotifications() (batch trigger).
 * If quota is exhausted, status = QuotaFallback — notification remains readable in-app.
 *
 * NotificationsQueue columns:
 *   A=ntf_id, B=recipient_emp_id, C=notification_type, D=subject,
 *   E=body, F=related_id, G=priority, H=status, I=created_at, J=sent_at, K=failure_reason
 *
 * Phase 11 — Notifications & Automation
 */

// ---------------------------------------------------------------------------
// queueNotification(type, recipientEmpId, subject, body, relatedId, priority)
// Appends a notification to the NotificationsQueue sheet. No auth required.
// Called internally by other modules.
// ---------------------------------------------------------------------------
/**
 * @param {string} type          - NOTIFICATION_TYPE constant
 * @param {string} recipientEmpId
 * @param {string} subject       - Email subject
 * @param {string} body          - Email body (plain text or simple HTML)
 * @param {string} [relatedId]   - TSK-ID, TKT-ID, etc.
 * @param {string} [priority]    - 'Critical' or 'Normal' (default: 'Normal')
 * @returns {string} ntf_id
 */
function queueNotification(type, recipientEmpId, subject, body, relatedId, priority) {
  if (!recipientEmpId || !subject) return null;

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ntfId = generateId('NOTIFICATIONS_QUEUE');
    const sheet = _getSheet(SHEET_NAMES.NOTIFICATIONS_QUEUE);

    sheet.appendRow([
      ntfId,                                     // A ntf_id
      recipientEmpId,                            // B recipient_emp_id
      type || '',                                // C notification_type
      subject,                                   // D subject
      body || '',                                // E body
      relatedId || '',                           // F related_id
      priority || 'Normal',                      // G priority
      NOTIFICATION_STATUS.PENDING,               // H status
      getNow(),                                  // I created_at
      '',                                        // J sent_at
      ''                                         // K failure_reason
    ]);

    console.log('[Notifications] Queued ' + ntfId + ' for ' + recipientEmpId + ' — ' + type);
    return ntfId;
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// processPendingNotifications()
// Called by time-based trigger every 60 minutes.
// Groups pending notifications by recipient, sends one consolidated email per person.
// Respects daily email quota (100 for personal Gmail).
// ---------------------------------------------------------------------------
function processPendingNotifications() {
  const sheet = _getSheet(SHEET_NAMES.NOTIFICATIONS_QUEUE);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return;

  const headers     = data[0];
  const statusCol   = headers.indexOf('status');
  const empIdCol    = headers.indexOf('recipient_emp_id');
  const subjectCol  = headers.indexOf('subject');
  const bodyCol     = headers.indexOf('body');
  const ntfIdCol    = headers.indexOf('ntf_id');

  // Collect all pending rows with their sheet row indices
  const pendingByRecipient = {}; // empId → [{rowIndex, ntfId, subject, body}]

  for (let i = 1; i < data.length; i++) {
    if (data[i][statusCol] !== NOTIFICATION_STATUS.PENDING) continue;
    const empId = data[i][empIdCol];
    if (!pendingByRecipient[empId]) pendingByRecipient[empId] = [];
    pendingByRecipient[empId].push({
      rowIndex: i + 1,
      ntfId:    data[i][ntfIdCol],
      subject:  data[i][subjectCol],
      body:     data[i][bodyCol]
    });
  }

  const recipients = Object.keys(pendingByRecipient);
  if (recipients.length === 0) return;

  let sentCount  = 0;
  let quotaFbCount = 0;

  for (const empId of recipients) {
    // Check quota before each send
    const quota = MailApp.getRemainingDailyQuota();
    if (quota <= 0) {
      // Mark all remaining as QuotaFallback
      for (const item of pendingByRecipient[empId]) {
        _updateNotificationStatus(sheet, item.rowIndex, headers, NOTIFICATION_STATUS.QUOTA_FALLBACK, '', '');
        quotaFbCount++;
      }
      continue;
    }

    const email = _getEmployeeEmail(empId);
    if (!email) {
      // Cannot deliver — mark as Failed
      for (const item of pendingByRecipient[empId]) {
        _updateNotificationStatus(sheet, item.rowIndex, headers, NOTIFICATION_STATUS.FAILED, '', 'Employee email not found');
      }
      continue;
    }

    const notifications = pendingByRecipient[empId];
    const consolidatedBody = _buildConsolidatedEmailBody(notifications);
    const consolidatedSubject = notifications.length === 1
      ? notifications[0].subject
      : 'CWMS — ' + notifications.length + ' notifications';

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      MailApp.sendEmail({
        to:      email,
        subject: consolidatedSubject,
        htmlBody: consolidatedBody
      });

      const sentAt = getNow();
      for (const item of notifications) {
        _updateNotificationStatus(sheet, item.rowIndex, headers, NOTIFICATION_STATUS.SENT, sentAt, '');
      }
      sentCount++;
    } catch (err) {
      for (const item of notifications) {
        _updateNotificationStatus(sheet, item.rowIndex, headers, NOTIFICATION_STATUS.FAILED, '', err.message || 'Send error');
      }
      console.error('[Notifications] Send failed for ' + empId + ': ' + err.message);
    } finally {
      lock.releaseLock();
    }
  }

  console.log('[Notifications] Processed: sent to ' + sentCount + ' recipients, ' + quotaFbCount + ' quota fallback.');
}

// ---------------------------------------------------------------------------
// sendImmediateNotification(empId, subject, body)
// For critical events. Sends immediately AND queues for record.
// ---------------------------------------------------------------------------
/**
 * @param {string} empId
 * @param {string} subject
 * @param {string} body
 * @returns {boolean} true if email was sent
 */
function sendImmediateNotification(empId, subject, body) {
  // Always queue first
  queueNotification(NOTIFICATION_TYPE.TASK_ASSIGNED, empId, subject, body, '', 'Critical');

  const quota = MailApp.getRemainingDailyQuota();
  if (quota <= 0) return false;

  const email = _getEmployeeEmail(empId);
  if (!email) return false;

  try {
    MailApp.sendEmail({ to: email, subject: subject, htmlBody: body });
    return true;
  } catch (err) {
    console.error('[Notifications] Immediate send failed: ' + err.message);
    return false;
  }
}

// ---------------------------------------------------------------------------
// getMyNotifications(sessionToken)
// Returns the last 50 notifications for the authenticated employee.
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 */
function getMyNotifications(sessionToken) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.NOTIFICATIONS_QUEUE);
  const data  = sheet.getDataRange().getValues();
  if (data.length < 2) return successResponse([]);

  const headers = data[0];
  const empCol  = headers.indexOf('recipient_emp_id');
  const results = [];

  for (let i = 1; i < data.length; i++) {
    if (data[i][empCol] === employee.emp_id) {
      results.push(_rowToObject(headers, data[i]));
    }
  }

  // Sort descending by created_at and limit to 50
  results.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return successResponse(results.slice(0, 50));
}

// ---------------------------------------------------------------------------
// markNotificationRead(sessionToken, ntfId)
// Validates ownership and returns success (UI tracks read state client-side).
// ---------------------------------------------------------------------------
/**
 * @param {string} sessionToken
 * @param {string} ntfId
 */
function markNotificationRead(sessionToken, ntfId) {
  const authResult = _requireAuth(sessionToken, 'TASK_EDIT_OWN');
  if (!authResult.success) return authResult;
  const { employee } = authResult;

  const sheet = _getSheet(SHEET_NAMES.NOTIFICATIONS_QUEUE);
  const found = _findRowById(sheet, ntfId);
  if (!found) return errorResponse('NOT_FOUND', `Notification "${ntfId}" not found.`);

  if (found.obj.recipient_emp_id !== employee.emp_id) {
    return errorResponse('FORBIDDEN', 'This notification does not belong to you.');
  }

  return successResponse({ ntf_id: ntfId, message: 'Marked as read.' });
}

// ---------------------------------------------------------------------------
// Email template functions
// Each returns { subject, body } where body is simple HTML.
// ---------------------------------------------------------------------------

function _emailTemplate_taskAssigned(taskId, taskTitle, assignedByName) {
  return {
    subject: 'Task Assigned: ' + taskTitle,
    body: `<p>Hi,</p><p>A task has been assigned to you.</p>
           <p><strong>Task ID:</strong> ${taskId}<br>
           <strong>Title:</strong> ${taskTitle}<br>
           <strong>Assigned by:</strong> ${assignedByName}</p>
           <p>Log in to CWMS to view the full task details.</p>`
  };
}

function _emailTemplate_ticketRaised(tktId, taskTitle, raisedByName) {
  return {
    subject: 'Issue Ticket Raised: ' + tktId,
    body: `<p>Hi,</p><p>An issue ticket has been raised and requires your attention.</p>
           <p><strong>Ticket ID:</strong> ${tktId}<br>
           <strong>Related Task:</strong> ${taskTitle}<br>
           <strong>Raised by:</strong> ${raisedByName}</p>
           <p>Log in to CWMS to review and take action.</p>`
  };
}

function _emailTemplate_approvalNeeded(aprId, taskTitle, requestedByName) {
  return {
    subject: 'Approval Needed: ' + taskTitle,
    body: `<p>Hi,</p><p>A task requires your approval.</p>
           <p><strong>Approval ID:</strong> ${aprId}<br>
           <strong>Task:</strong> ${taskTitle}<br>
           <strong>Requested by:</strong> ${requestedByName}</p>
           <p>Log in to CWMS to approve, request changes, or reject.</p>`
  };
}

function _emailTemplate_approvalDecision(taskTitle, decision, comments) {
  return {
    subject: 'Approval Decision: ' + taskTitle,
    body: `<p>Hi,</p><p>A decision has been made on your task approval request.</p>
           <p><strong>Task:</strong> ${taskTitle}<br>
           <strong>Decision:</strong> ${decision}<br>
           <strong>Comments:</strong> ${comments || 'None'}</p>
           <p>Log in to CWMS to view the full details.</p>`
  };
}

function _emailTemplate_cdrReceived(cdrId, fromDept, description) {
  return {
    subject: 'Cross-Department Request Received: ' + cdrId,
    body: `<p>Hi,</p><p>Your department has received a cross-department request.</p>
           <p><strong>CDR ID:</strong> ${cdrId}<br>
           <strong>From:</strong> ${fromDept}<br>
           <strong>Description:</strong> ${description}</p>
           <p>Log in to CWMS to accept or reject within 24 hours.</p>`
  };
}

function _emailTemplate_reportReminder(employeeName) {
  const today = new Date().toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' });
  return {
    subject: 'Daily Report Reminder — ' + today,
    body: `<p>Hi ${employeeName},</p>
           <p>This is a reminder to submit your daily report for <strong>${today}</strong>.</p>
           <p>Please log in to CWMS and submit your report before end of day.</p>`
  };
}

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Looks up an employee's google_email from the Employees sheet.
 * Returns null if not found or inactive.
 * @param {string} empId
 * @returns {string|null}
 */
function _getEmployeeEmail(empId) {
  if (!empId) return null;
  const sheet = _getSheet(SHEET_NAMES.EMPLOYEES);
  const found = _findRowById(sheet, empId);
  if (!found) return null;
  if (found.obj.employment_status === EMPLOYMENT_STATUS.INACTIVE) return null;
  return found.obj.google_email || null;
}

/**
 * Builds a consolidated HTML email body from multiple notification objects.
 * @param {Array} notifications - Array of {subject, body} objects
 * @returns {string} HTML
 */
function _buildConsolidatedEmailBody(notifications) {
  if (notifications.length === 1) {
    return notifications[0].body ||
      '<p>' + (notifications[0].subject || 'You have a new notification in CWMS.') + '</p>';
  }

  const items = notifications.map((n, idx) =>
    `<div style="border-left:3px solid #1a73e8;padding:8px 12px;margin-bottom:12px">
      <strong>${idx + 1}. ${n.subject}</strong>
      <div style="margin-top:4px;font-size:13px;color:#5f6368">${n.body || ''}</div>
    </div>`
  ).join('');

  return `<p>Hi,</p>
    <p>You have <strong>${notifications.length} notifications</strong> in CWMS:</p>
    ${items}
    <p>Log in to CWMS to take action.</p>`;
}

/**
 * Updates a notification row's status, sent_at, and failure_reason.
 * @param {Sheet} sheet
 * @param {number} rowIndex - 1-based
 * @param {Array} headers
 * @param {string} status
 * @param {string} sentAt
 * @param {string} failureReason
 */
function _updateNotificationStatus(sheet, rowIndex, headers, status, sentAt, failureReason) {
  _updateRow(sheet, rowIndex, headers, {
    status:         status,
    sent_at:        sentAt || '',
    failure_reason: failureReason || ''
  });
}
