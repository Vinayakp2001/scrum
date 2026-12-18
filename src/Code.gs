/**
 * CWMS — Code.gs
 * Web app entry point. doGet() serves app.html as the shell.
 * Page content is fetched via getPageContent() and injected into the DOM —
 * no nested iframes. google.script.run works throughout.
 */

// ---------------------------------------------------------------------------
// Page access control
// ---------------------------------------------------------------------------
const ALL_PAGES   = ['employee-portal', 'my-profile', 'task-detail', 'task-create',
                     'project-view', 'daily-report', 'tickets-list', 'ticket-form'];
const DEPT_PAGES  = ['dept-dashboard', 'employee-management', 'report-status',
                     'approvals-queue', 'sprint-planner', 'sprint-review',
                     'cdr-manager', 'cdr-form', 'project-financials'];
const MGMT_PAGES  = ['management-dashboard', 'client-management', 'invoice-detail',
                     'employee-management', 'report-status', 'approvals-queue',
                     'sprint-planner', 'sprint-review', 'cdr-manager', 'cdr-form',
                     'project-financials', 'dept-dashboard'];

/**
 * Web app entry point. Authenticates via Apps Script native auth,
 * creates a session, and serves the app shell (app.html).
 */
function doGet(e) {
  try {
    // Under a USER_ACCESSING deployment the script runs as the visiting user,
    // so getActiveUser().getEmail() reliably returns their email on every call.
    const userEmail = Session.getActiveUser().getEmail();

    if (!userEmail) {
      // Should not happen under USER_ACCESSING (Google sign-in is enforced
      // before doGet runs). Serve the static access-denied page rather than
      // looping redirects.
      console.error('[Code] doGet — no user email available.');
      return _serveStaticPage('access-denied', 'Access Denied');
    }

    const loginResult = loginByEmail(userEmail);

    if (!loginResult.success) {
      if (loginResult.error === 'ACCOUNT_INACTIVE') {
        return _serveStaticPage('inactive', 'Account Inactive');
      }
      return _serveStaticPage('access-denied', 'Access Denied');
    }

    const { sessionToken, employee } = loginResult.data;

    const template        = HtmlService.createTemplateFromFile('app');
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
 * Returns the raw HTML string for a page so app.html can inject it into
 * the DOM directly (no nested iframe). Called via google.script.run.
 *
 * @param {string} pageName
 * @param {string} sessionToken
 * @returns {string|null}
 */
function getPageContent(pageName, sessionToken) {
  try {
    const auth = _requireAuth(sessionToken, null);
    if (!auth.success) return null;

    const role = auth.employee.role_code;

    const canAccess =
      ALL_PAGES.includes(pageName) ||
      (DEPT_PAGES.includes(pageName)  && (role === 'DEPT_HEAD' || role === 'MGMT')) ||
      (MGMT_PAGES.includes(pageName) && role === 'MGMT');

    if (!canAccess) {
      console.log('[Code] ' + role + ' attempted restricted page: ' + pageName);
      return null;
    }

    // Pages are plain HTML — no server-side templating needed here because
    // SESSION_TOKEN and EMPLOYEE are set as globals by app.html before injection.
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
 * Includes an HTML file's raw content into a template.
 * Usage: <?!= include('filename') ?>
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
