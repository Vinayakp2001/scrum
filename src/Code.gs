/**
 * CWMS — Code.gs
 * Top-level entry point for the Apps Script web app.
 * doGet() is the only function here. All business logic lives in other files.
 * This file is replaced/expanded in Phase 1 when auth is implemented.
 */

/**
 * Web app entry point. Serves the main HTML shell.
 * @param {Object} e - Event object from Apps Script
 * @returns {HtmlOutput}
 */
function doGet(e) {
  // Phase 0 placeholder — replaced in Phase 1 with full auth flow
  return HtmlService.createHtmlOutput(
    '<html><body style="font-family:sans-serif;padding:40px;">' +
    '<h2>CWMS — Company Work Management System</h2>' +
    '<p>Phase 0 infrastructure is set up. Authentication (Phase 1) has not been deployed yet.</p>' +
    '</body></html>'
  ).setTitle('CWMS');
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
