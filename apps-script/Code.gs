/**
 * IGLÚ — Code.gs
 * Central API dispatcher. This is the ONLY entry point Apps Script exposes
 * to the website (doGet / doPost). It never renders HTML — it is purely a
 * JSON API bridge between the frontend and Google Sheets.
 */

var SS = SpreadsheetApp.getActiveSpreadsheet();
var TZ = 'Asia/Manila';

var SHEET_BRANCHES = 'Branches';
var SHEET_EMPLOYEES = 'Employees';
var SHEET_ATTENDANCE = 'Attendance';
var SHEET_TRANSACTIONS = 'Transactions';

/** Standard success envelope */
function ok(data, message) {
  return { success: true, data: data === undefined ? null : data, message: message || 'Success' };
}

/** Standard failure envelope */
function fail(message) {
  return { success: false, data: null, message: message || 'Unknown error' };
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  return handleRequest(e);
}

function doPost(e) {
  return handleRequest(e);
}

function handleRequest(e) {
  var result;
  try {
    var params = {};
    if (e && e.parameter) params = e.parameter;
    if (e && e.postData && e.postData.contents) {
      try {
        var body = JSON.parse(e.postData.contents);
        for (var k in body) params[k] = body[k];
      } catch (parseErr) {
        // not JSON body, ignore — params from query string still usable
      }
    }

    var action = params.action;
    if (!action) {
      result = fail('Unknown action');
      return jsonOut(result);
    }

    // Lock to avoid race conditions on concurrent writes (e.g. double time-in)
    var lock = LockService.getScriptLock();
    var needsLock = ['createBranch','updateBranch','createEmployee','updateEmployee',
      'timeIn','timeOut','createTransaction'].indexOf(action) !== -1;
    if (needsLock) lock.waitLock(20000);

    try {
      switch (action) {
        case 'login': result = apiLogin(params); break;
        case 'getBootstrap': result = apiGetBootstrap(params); break;

        case 'createBranch': result = apiCreateBranch(params); break;
        case 'listBranches': result = apiListBranches(params); break;
        case 'updateBranch': result = apiUpdateBranch(params); break;

        case 'createEmployee': result = apiCreateEmployee(params); break;
        case 'listEmployees': result = apiListEmployees(params); break;
        case 'updateEmployee': result = apiUpdateEmployee(params); break;

        case 'timeIn': result = apiTimeIn(params); break;
        case 'timeOut': result = apiTimeOut(params); break;
        case 'getAttendanceStatus': result = apiGetAttendanceStatus(params); break;
        case 'listAttendance': result = apiListAttendance(params); break;

        case 'createTransaction': result = apiCreateTransaction(params); break;
        case 'listTransactions': result = apiListTransactions(params); break;

        case 'getAnalytics': result = apiGetAnalytics(params); break;

        case 'setupSheets': result = setupSheets(); break;

        default: result = fail('Unknown action');
      }
    } finally {
      if (needsLock) lock.releaseLock();
    }
  } catch (err) {
    result = fail('Server error: ' + (err && err.message ? err.message : err));
  }
  return jsonOut(result);
}

/* ---------- Shared helpers ---------- */

function getSheet(name) {
  var sh = SS.getSheetByName(name);
  if (!sh) throw new Error('Missing sheet: ' + name + '. Run setupSheets() once.');
  return sh;
}

function sheetToObjects(sheetName) {
  var sh = getSheet(sheetName);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (row.join('') === '') continue; // skip fully blank rows
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    obj.__row = i + 1; // 1-indexed sheet row, for direct updates
    rows.push(obj);
  }
  return rows;
}

function appendRow(sheetName, headerOrderArray, obj) {
  var sh = getSheet(sheetName);
  var row = headerOrderArray.map(function (h) { return obj[h] !== undefined ? obj[h] : ''; });
  sh.appendRow(row);
  return sh.getLastRow();
}

function getHeaders(sheetName) {
  var sh = getSheet(sheetName);
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
}

function updateRowByHeader(sheetName, rowIndex, updates) {
  var sh = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  for (var key in updates) {
    var col = headers.indexOf(key);
    if (col !== -1) {
      sh.getRange(rowIndex, col + 1).setValue(updates[key]);
    }
  }
}

function genId(prefix) {
  return prefix + '-' + Utilities.getUuid().split('-')[0].toUpperCase();
}

function todayPH() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

function nowTimePH() {
  return Utilities.formatDate(new Date(), TZ, 'hh:mm:ss a');
}

function nowTimestampPH() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
}

function toNumber(v) {
  var n = parseFloat(v);
  return isNaN(n) ? 0 : n;
}

/** Parses a yyyy-MM-dd (PH) date string safely into a Date object at PH midnight-equivalent for comparisons */
function parsePHDate(dateStr) {
  var parts = String(dateStr).split('-');
  return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
}

function getPHWeekRange() {
  // Monday -> Sunday of the current PH week
  var now = new Date(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"));
  var day = now.getDay(); // 0 = Sunday
  var diffToMonday = (day === 0 ? -6 : 1 - day);
  var monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);
  var sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return { start: monday, end: sunday };
}
