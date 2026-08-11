/**
 * IGLÚ — Setup.gs
 * One-time database initialization. Safe to run more than once.
 * Run this manually from the Apps Script editor ONCE after deployment.
 * The website never calls this automatically.
 */
function setupSheets() {
  var created = [];
  var checked = [];

  ensureSheet_(SHEET_BRANCHES, ['Branch ID', 'Branch Name', 'Location', 'Status', 'Created At'], created, checked);
  ensureSheet_(SHEET_EMPLOYEES, ['Employee ID', 'Employee Name', 'Username', 'Password', 'Branch ID', 'Branch Name', 'Status', 'Created At'], created, checked);
  ensureSheet_(SHEET_ATTENDANCE, ['Attendance ID', 'Employee ID', 'Employee Name', 'Branch ID', 'Date', 'Time In', 'Time Out', 'Duration', 'Status'], created, checked);
  ensureSheet_(SHEET_TRANSACTIONS, ['Transaction ID', 'Employee ID', 'Employee Name', 'Branch ID', 'Date', 'Time', 'Subtotal', 'Discount Type', 'Discount Amount', 'Final Total', 'Amount Paid', 'Change', 'Payment Method', 'GCash Reference', 'Items'], created, checked);

  // Remove the default empty "Sheet1" only if it is truly empty and unused
  var def = SS.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && def.getLastColumn() <= 1 && SS.getSheets().length > 1) {
    SS.deleteSheet(def);
  }

  return ok({ created: created, checked: checked }, 'Setup complete. Created: ' + (created.join(', ') || 'none') + '. Already existed: ' + (checked.join(', ') || 'none'));
}

function ensureSheet_(name, headers, created, checked) {
  var sh = SS.getSheetByName(name);
  if (!sh) {
    sh = SS.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    created.push(name);
  } else {
    // Check headers exist; do not overwrite existing data rows
    var existingHeaders = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
    var isBlank = existingHeaders.join('') === '';
    if (isBlank) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    }
    checked.push(name);
  }
}
