/**
 * IGLÚ — Transactions.gs
 */

function apiCreateTransaction(params) {
  var employeeId = params.employeeId;
  var branchId = params.branchId;
  var employeeName = params.employeeName || '';

  if (!employeeId || !branchId) return fail('Employee session is invalid. Please log in again.');
  requireEmployeeOwnsBranch_(params);

  var subtotal = toNumber(params.subtotal);
  var discountType = String(params.discountType || 'None');
  var discountAmount = toNumber(params.discountAmount);
  var finalTotal = toNumber(params.finalTotal);
  var amountPaid = toNumber(params.amountPaid);
  var change = toNumber(params.change);
  var paymentMethod = String(params.paymentMethod || '');
  var gcashRef = String(params.gcashReference || '');
  var itemsRaw = params.items || '[]';

  if (subtotal <= 0) return fail('At least one valid item is required.');
  if (['None', 'Senior Citizen', 'PWD'].indexOf(discountType) === -1) return fail('Invalid discount type.');
  if (finalTotal <= 0 || isNaN(finalTotal)) return fail('Final total is invalid.');
  if (['Cash', 'GCash'].indexOf(paymentMethod) === -1) return fail('Invalid payment method.');

  if (paymentMethod === 'Cash') {
    if (amountPaid < finalTotal) return fail('Amount given is insufficient for this total.');
  }
  if (paymentMethod === 'GCash' && !gcashRef.trim()) {
    return fail('GCash Reference Number is required for GCash payments.');
  }

  var transactionId = genId('TXN');
  var now = new Date();
  var record = {
    'Transaction ID': transactionId,
    'Employee ID': employeeId,
    'Employee Name': employeeName,
    'Branch ID': branchId,
    'Date': todayPH(),
    'Time': nowTimePH(),
    'Subtotal': subtotal,
    'Discount Type': discountType,
    'Discount Amount': discountAmount,
    'Final Total': finalTotal,
    'Amount Paid': amountPaid,
    'Change': paymentMethod === 'Cash' ? change : 0,
    'Payment Method': paymentMethod,
    'GCash Reference': paymentMethod === 'GCash' ? gcashRef : '',
    'Items': typeof itemsRaw === 'string' ? itemsRaw : JSON.stringify(itemsRaw)
  };

  appendRow(SHEET_TRANSACTIONS, [
    'Transaction ID', 'Employee ID', 'Employee Name', 'Branch ID', 'Date', 'Time',
    'Subtotal', 'Discount Type', 'Discount Amount', 'Final Total', 'Amount Paid',
    'Change', 'Payment Method', 'GCash Reference', 'Items'
  ], record);

  return ok(record, 'Transaction recorded successfully.');
}

function apiListTransactions(params) {
  var records = sheetToObjects(SHEET_TRANSACTIONS);
  records.forEach(function (r) { delete r.__row; });

  if (String(params.role) !== 'ADMIN') {
    requireEmployeeOwnsBranch_(params);
    records = records.filter(function (r) { return String(r['Branch ID']) === String(params.branchId); });
  } else if (params.branchId) {
    records = records.filter(function (r) { return String(r['Branch ID']) === String(params.branchId); });
  }

  records.sort(function (a, b) {
    return (b['Date'] + b['Time']).localeCompare(a['Date'] + a['Time']);
  });

  return ok(records);
}
