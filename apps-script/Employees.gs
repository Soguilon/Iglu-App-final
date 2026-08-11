/**
 * IGLÚ — Employees.gs
 */

function apiCreateEmployee(params) {
  requireAdmin_(params);

  var name = String(params.employeeName || '').trim();
  var username = String(params.username || '').trim();
  var password = String(params.password || '');
  var branchId = String(params.branchId || '').trim();

  if (!name) return fail('Employee Name is required.');
  if (!username) return fail('Username is required.');
  if (!password) return fail('Password is required.');
  if (!branchId) return fail('Branch selection is required.');

  // Ensure branch exists
  var branches = sheetToObjects(SHEET_BRANCHES);
  var branch = null;
  for (var i = 0; i < branches.length; i++) {
    if (String(branches[i]['Branch ID']) === branchId) { branch = branches[i]; break; }
  }
  if (!branch) return fail('Selected branch does not exist.');

  // Ensure username is unique
  var employees = sheetToObjects(SHEET_EMPLOYEES);
  for (var j = 0; j < employees.length; j++) {
    if (String(employees[j]['Username']).toLowerCase() === username.toLowerCase()) {
      return fail('Username is already taken. Choose another.');
    }
  }

  var employeeId = genId('EMP');
  var record = {
    'Employee ID': employeeId,
    'Employee Name': name,
    'Username': username,
    'Password': password,
    'Branch ID': branch['Branch ID'],
    'Branch Name': branch['Branch Name'],
    'Status': (params.status === 'Inactive') ? 'Inactive' : 'Active',
    'Created At': nowTimestampPH()
  };
  appendRow(SHEET_EMPLOYEES, ['Employee ID', 'Employee Name', 'Username', 'Password', 'Branch ID', 'Branch Name', 'Status', 'Created At'], record);

  var safeRecord = {};
  for (var k in record) safeRecord[k] = record[k];
  return ok(safeRecord, 'Employee added successfully.');
}

function apiListEmployees(params) {
  requireAdmin_(params);
  var employees = sheetToObjects(SHEET_EMPLOYEES);
  employees.forEach(function (e) { delete e.__row; });
  return ok(employees);
}

function apiUpdateEmployee(params) {
  requireAdmin_(params);
  var employeeId = params.employeeId;
  if (!employeeId) return fail('Employee ID is required.');

  var employees = sheetToObjects(SHEET_EMPLOYEES);
  var target = null;
  for (var i = 0; i < employees.length; i++) {
    if (String(employees[i]['Employee ID']) === String(employeeId)) { target = employees[i]; break; }
  }
  if (!target) return fail('Employee not found.');

  var updates = {};
  if (params.employeeName !== undefined && String(params.employeeName).trim() !== '') updates['Employee Name'] = String(params.employeeName).trim();
  if (params.password !== undefined && String(params.password).trim() !== '') updates['Password'] = String(params.password).trim();
  if (params.status !== undefined && (params.status === 'Active' || params.status === 'Inactive')) updates['Status'] = params.status;

  if (params.branchId !== undefined && String(params.branchId).trim() !== '') {
    var branches = sheetToObjects(SHEET_BRANCHES);
    var branch = null;
    for (var j = 0; j < branches.length; j++) {
      if (String(branches[j]['Branch ID']) === String(params.branchId)) { branch = branches[j]; break; }
    }
    if (!branch) return fail('Selected branch does not exist.');
    updates['Branch ID'] = branch['Branch ID'];
    updates['Branch Name'] = branch['Branch Name'];
  }

  updateRowByHeader(SHEET_EMPLOYEES, target.__row, updates);
  return ok(updates, 'Employee updated successfully.');
}
