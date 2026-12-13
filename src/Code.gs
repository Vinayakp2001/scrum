/**
 * CWMS — Code.gs
 * Top-level entry point for the Apps Script web app.
 * doGet() serves the authenticated shell. getPageContent() serves page HTML.
 */

// ---------------------------------------------------------------------------
// Page access control — which roles can load which page
// ---------------------------------------------------------------------------
const ALL_PAGES   = ['employee-portal', 'my-profile', 'task-detail', 'task-create',
                     'project-view', 'daily-report', 'tickets-list', 'ticket-form'];
const DEPT_PAGES  = ['dept-dashboard', 'employee-management', 'report-status',
                     'approvals-queue', 'sprint-planner', 'sprint-review',
                     'cdr-manager', 'cdr-form', 'project-financials'];
const MGMT_PAGES  = ['management-dashboard', 'client-management', 'invoice-detail'];

/**
 * Web app entry point. Authenticates the requesting Google user via
 * Apps Script USER_ACCESSING and serves the app shell or an error page.
 * @param {Object} e - Event object from Apps Script
 * @returns {HtmlOutput}
 */
function doGet(e) {
  try {
    const userEmail = Session.getActiveUser().getEmail();

    if (!userEmail) {
      return _serveStaticPage('access-denied', 'Access Denied');
    }

    // Attempt login by email
    const loginResult = loginByEmail(userEmail);

    if (!loginResult.success) {
      if (loginResult.error === 'ACCOUNT_INACTIVE') {
        return _serveStaticPage('inactive', 'Account Inactive');
      }
      return _serveStaticPage('access-denied', 'Access Denied');
    }

    const { sessionToken, employee } = loginResult.data;

    // Serve the app shell with session data injected
    const template = HtmlService.createTemplateFromFile('app');
    template.sessionToken = sessionToken;
    template.employee     = JSON.stringify(employee);

    return template.evaluate()
      .setTitle('CWMS')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  } catch (err) {
    console.error('[Code] doGet error: ' + err.message);
    return _serveStaticPage('access-denied', 'Error');
  }
}

/**
 * Serves a named page's HTML to the app shell iframe.
 * Called via google.script.run from app.html.
 * @param {string} pageName - Page identifier
 * @param {string} sessionToken - Caller's session token
 * @returns {string|null} HTML string or null if not authorised / not found
 */
function getPageContent(pageName, sessionToken) {
  try {
    const auth = _requireAuth(sessionToken, null);
    if (!auth.success) return null;

    const role = auth.employee.role_code;

    // Determine if the role can access this page
    const canAccess = ALL_PAGES.includes(pageName) ||
      (DEPT_PAGES.includes(pageName) && (role === 'DEPT_HEAD' || role === 'MGMT')) ||
      (MGMT_PAGES.includes(pageName) && role === 'MGMT');

    if (!canAccess) {
      console.log('[Code] ' + role + ' attempted to access restricted page: ' + pageName);
      return null;
    }

    return HtmlService.createHtmlOutputFromFile(pageName).getContent();

  } catch (err) {
    console.error('[Code] getPageContent error for "' + pageName + '": ' + err.message);
    return null;
  }
}

/**
 * Serves a static standalone HTML page (no session required).
 */
function _serveStaticPage(filename, title) {
  return HtmlService.createHtmlOutputFromFile(filename)
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

/**
 * Includes an HTML file's content into a template.
 * Usage in .html files: <?!= include('css') ?>
 * @param {string} filename - The .html filename without extension
 * @returns {string} Raw HTML content
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
