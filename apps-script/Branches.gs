/**
 * IGLÚ — Branches.gs
 */

function apiCreateBranch(params) {
  requireAdmin_(params);

  var name = String(params.branchName || '').trim();
  var location = String(params.location || '').trim();

  if (!name) return fail('Branch Name is required.');
  if (!location) return fail('Location is required.');

  var branchId = genId('BR');
  var record = {
    'Branch ID': branchId,
    'Branch Name': name,
    'Location': location,
    'Status': 'Active',
    'Created At': nowTimestampPH()
  };
  appendRow(SHEET_BRANCHES, ['Branch ID', 'Branch Name', 'Location', 'Status', 'Created At'], record);

  return ok(record, 'Branch created successfully.');
}

function apiListBranches(params) {
  var branches = sheetToObjects(SHEET_BRANCHES);
  branches.forEach(function (b) { delete b.__row; });
  return ok(branches);
}

function apiUpdateBranch(params) {
  requireAdmin_(params);
  var branchId = params.branchId;
  if (!branchId) return fail('Branch ID is required.');

  var branches = sheetToObjects(SHEET_BRANCHES);
  var target = null;
  for (var i = 0; i < branches.length; i++) {
    if (String(branches[i]['Branch ID']) === String(branchId)) { target = branches[i]; break; }
  }
  if (!target) return fail('Branch not found.');

  var updates = {};
  if (params.branchName !== undefined && String(params.branchName).trim() !== '') updates['Branch Name'] = String(params.branchName).trim();
  if (params.location !== undefined && String(params.location).trim() !== '') updates['Location'] = String(params.location).trim();
  if (params.status !== undefined && (params.status === 'Active' || params.status === 'Inactive')) updates['Status'] = params.status;

  updateRowByHeader(SHEET_BRANCHES, target.__row, updates);
  return ok(updates, 'Branch updated successfully.');
}
