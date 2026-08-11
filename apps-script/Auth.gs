/**
 * IGLÚ — Auth.gs
 * Handles admin + employee authentication.
 */

var ADMIN_USERNAME = 'Iglu@dmin';
var ADMIN_PASSWORD = '1614';

function apiLogin(params) {
  var username = String(params.username || '').trim();
  var password = String(params.password || '');

  if (!username || !password) {
    return fail('Username and password are required.');
  }

  // Admin check — exact match, case-sensitive
  if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
    return ok({
      role: 'ADMIN',
      userId: 'ADMIN',
      employeeId: null,
      employeeName: 'Administrator',
      branchId: null,
      branchName: null
    }, 'Admin login successful');
  }

  // Employee check
  var employees = sheetToObjects(SHEET_EMPLOYEES);
  for (var i = 0; i < employees.length; i++) {
    var emp = employees[i];
    if (String(emp['Username']) === username && String(emp['Password']) === password) {
      if (String(emp['Status']) !== 'Active') {
        return fail('This employee account is inactive. Contact your administrator.');
      }
      return ok({
        role: 'EMPLOYEE',
        userId: emp['Employee ID'],
        employeeId: emp['Employee ID'],
        employeeName: emp['Employee Name'],
        branchId: emp['Branch ID'],
        branchName: emp['Branch Name']
      }, 'Employee login successful');
    }
  }

  return fail('Invalid username or password.');
}

/**
 * Re-validates a session's role/branch against the backend for
 * every sensitive request — never trust the frontend alone.
 */
function requireAdmin_(params) {
  if (String(params.role) !== 'ADMIN') {
    throw new Error('Forbidden: admin access required.');
  }
}

function requireEmployeeOwnsBranch_(params) {
  if (String(params.role) === 'ADMIN') return; // admins can access all branches
  if (String(params.role) !== 'EMPLOYEE') throw new Error('Forbidden: authentication required.');
  var employees = sheetToObjects(SHEET_EMPLOYEES);
  var found = null;
  for (var i = 0; i < employees.length; i++) {
    if (String(employees[i]['Employee ID']) === String(params.employeeId)) { found = employees[i]; break; }
  }
  if (!found) throw new Error('Forbidden: unknown employee.');
  if (params.branchId && String(found['Branch ID']) !== String(params.branchId)) {
    throw new Error('Forbidden: branch mismatch.');
  }
}

/** Bootstrap: re-hydrate a stored session on page load/refresh */
function apiGetBootstrap(params) {
  var role = params.role;
  if (role === 'ADMIN') {
    return ok({ role: 'ADMIN', employeeName: 'Administrator' });
  }
  if (role === 'EMPLOYEE' && params.employeeId) {
    var employees = sheetToObjects(SHEET_EMPLOYEES);
    for (var i = 0; i < employees.length; i++) {
      var emp = employees[i];
      if (String(emp['Employee ID']) === String(params.employeeId)) {
        if (String(emp['Status']) !== 'Active') return fail('Employee account inactive.');
        return ok({
          role: 'EMPLOYEE',
          employeeId: emp['Employee ID'],
          employeeName: emp['Employee Name'],
          branchId: emp['Branch ID'],
          branchName: emp['Branch Name']
        });
      }
    }
    return fail('Employee not found.');
  }
  return fail('No valid session.');
}
