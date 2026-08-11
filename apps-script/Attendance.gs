/**
 * IGLÚ — Attendance.gs
 * Time In / Time Out. The same record created by Time In is the one
 * updated by Time Out — matched by Employee ID + Branch ID + Status = ACTIVE.
 * We never match by name, and we never create a second record for a
 * clock-out. Date fields are always Philippine time (Asia/Manila).
 */

function findActiveAttendance_(employeeId, branchId) {
  var sh = getSheet(SHEET_ATTENDANCE);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return null;
  var headers = values[0];
  var colEmp = headers.indexOf('Employee ID');
  var colBranch = headers.indexOf('Branch ID');
  var colStatus = headers.indexOf('Status');

  for (var i = values.length - 1; i >= 1; i--) { // scan from most recent
    var row = values[i];
    if (String(row[colEmp]) === String(employeeId) &&
        String(row[colBranch]) === String(branchId) &&
        String(row[colStatus]) === 'ACTIVE') {
      var obj = {};
      for (var c = 0; c < headers.length; c++) obj[headers[c]] = row[c];
      obj.__row = i + 1;
      return obj;
    }
  }
  return null;
}

function apiTimeIn(params) {
  var employeeId = params.employeeId;
  var branchId = params.branchId;
  var employeeName = params.employeeName;

  if (!employeeId || !branchId) return fail('Employee session is invalid. Please log in again.');

  requireEmployeeOwnsBranch_(params);

  var existingActive = findActiveAttendance_(employeeId, branchId);
  if (existingActive) {
    return fail('You are already timed in since ' + existingActive['Time In'] + '. Please time out first.');
  }

  var attendanceId = genId('ATT');
  var record = {
    'Attendance ID': attendanceId,
    'Employee ID': employeeId,
    'Employee Name': employeeName || '',
    'Branch ID': branchId,
    'Date': todayPH(),
    'Time In': nowTimePH(),
    'Time Out': '',
    'Duration': '',
    'Status': 'ACTIVE'
  };
  appendRow(SHEET_ATTENDANCE,
    ['Attendance ID', 'Employee ID', 'Employee Name', 'Branch ID', 'Date', 'Time In', 'Time Out', 'Duration', 'Status'],
    record);

  return ok(record, 'Timed in successfully.');
}

function apiTimeOut(params) {
  var employeeId = params.employeeId;
  var branchId = params.branchId;

  if (!employeeId || !branchId) return fail('Employee session is invalid. Please log in again.');

  requireEmployeeOwnsBranch_(params);

  var active = findActiveAttendance_(employeeId, branchId);
  if (!active) {
    return fail('Currently not timed in.');
  }

  var timeOutStr = nowTimePH();
  var durationStr = computeDuration_(active['Date'], active['Time In'], timeOutStr);

  updateRowByHeader(SHEET_ATTENDANCE, active.__row, {
    'Time Out': timeOutStr,
    'Duration': durationStr,
    'Status': 'COMPLETED'
  });

  active['Time Out'] = timeOutStr;
  active['Duration'] = durationStr;
  active['Status'] = 'COMPLETED';
  delete active.__row;

  return ok(active, 'Timed out successfully.');
}

function computeDuration_(dateStr, timeInStr, timeOutStr) {
  try {
    var inDate = new Date(dateStr + ' ' + timeInStr);
    var outDate = new Date(dateStr + ' ' + timeOutStr);
    var ms = outDate.getTime() - inDate.getTime();
    if (ms < 0) ms += 24 * 60 * 60 * 1000; // crossed midnight
    var totalMinutes = Math.round(ms / 60000);
    var h = Math.floor(totalMinutes / 60);
    var m = totalMinutes % 60;
    return h + 'h ' + m + 'm';
  } catch (e) {
    return '';
  }
}

function apiGetAttendanceStatus(params) {
  var employeeId = params.employeeId;
  var branchId = params.branchId;
  if (!employeeId || !branchId) return fail('Employee session is invalid.');

  requireEmployeeOwnsBranch_(params);

  var active = findActiveAttendance_(employeeId, branchId);
  if (active) {
    delete active.__row;
    return ok({ status: 'ACTIVE', record: active });
  }
  return ok({ status: 'NONE', record: null });
}

function apiListAttendance(params) {
  var records = sheetToObjects(SHEET_ATTENDANCE);
  records.forEach(function (r) { delete r.__row; });

  if (String(params.role) !== 'ADMIN') {
    requireEmployeeOwnsBranch_(params);
    records = records.filter(function (r) { return String(r['Employee ID']) === String(params.employeeId); });
  } else if (params.branchId) {
    records = records.filter(function (r) { return String(r['Branch ID']) === String(params.branchId); });
  }

  records.sort(function (a, b) {
    return (b['Date'] + b['Time In']).localeCompare(a['Date'] + a['Time In']);
  });

  return ok(records);
}
