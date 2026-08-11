/**
 * IGLÚ — Analytics.gs
 * All figures are computed live from the Transactions/Attendance sheets.
 * Nothing here is hardcoded or sampled.
 */

function apiGetAnalytics(params) {
  var role = params.role;
  var branchFilter = null;
  if (role !== 'ADMIN') {
    requireEmployeeOwnsBranch_(params);
    branchFilter = params.branchId;
  } else if (params.branchId) {
    branchFilter = params.branchId; // admin optionally scoping to one branch
  }

  var txns = sheetToObjects(SHEET_TRANSACTIONS);
  if (branchFilter) {
    txns = txns.filter(function (t) { return String(t['Branch ID']) === String(branchFilter); });
  }

  var today = todayPH();
  var week = getPHWeekRange();
  var now = new Date(Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"));
  var thisMonth = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  var thisYear = Utilities.formatDate(new Date(), TZ, 'yyyy');

  var todaySales = 0, weeklySales = 0, monthlySales = 0, yearlySales = 0;
  var totalRevenue = 0, count = 0, highest = 0, lowest = null;

  var byBranch = {};   // branchId -> { name, total }
  var byEmployee = {}; // employeeId -> { name, total }
  var byPayment = { Cash: 0, GCash: 0 };
  var byProduct = {}; // productType -> total

  txns.forEach(function (t) {
    var amount = toNumber(t['Final Total']);
    var dateStr = String(t['Date']);

    totalRevenue += amount;
    count += 1;
    if (amount > highest) highest = amount;
    if (lowest === null || amount < lowest) lowest = amount;

    if (dateStr === today) todaySales += amount;

    var d = parsePHDate(dateStr);
    if (d >= week.start && d <= week.end) weeklySales += amount;
    if (dateStr.substring(0, 7) === thisMonth) monthlySales += amount;
    if (dateStr.substring(0, 4) === thisYear) yearlySales += amount;

    var bId = t['Branch ID'];
    if (!byBranch[bId]) byBranch[bId] = { branchId: bId, name: '', total: 0 };
    byBranch[bId].total += amount;

    var eId = t['Employee ID'];
    if (!byEmployee[eId]) byEmployee[eId] = { employeeId: eId, name: t['Employee Name'], total: 0 };
    byEmployee[eId].total += amount;

    var pm = t['Payment Method'];
    if (byPayment[pm] === undefined) byPayment[pm] = 0;
    byPayment[pm] += amount;

    try {
      var items = JSON.parse(t['Items'] || '[]');
      items.forEach(function (it) {
        var type = it.productType || it.type || 'Unknown';
        var lineTotal = toNumber(it.price) * (toNumber(it.qty) || 1);
        if (!byProduct[type]) byProduct[type] = 0;
        byProduct[type] += lineTotal;
      });
    } catch (e) { /* malformed items JSON on a legacy row — skip product breakdown for it */ }
  });

  // Attach branch names
  var branches = sheetToObjects(SHEET_BRANCHES);
  branches.forEach(function (b) {
    if (byBranch[b['Branch ID']]) byBranch[b['Branch ID']].name = b['Branch Name'];
  });

  var branchPerformance = objectValues_(byBranch).sort(function (a, b) { return b.total - a.total; });
  var employeePerformance = objectValues_(byEmployee).sort(function (a, b) { return b.total - a.total; });
  var paymentBreakdown = Object.keys(byPayment).map(function (k) { return { method: k, total: byPayment[k] }; });
  var productPerformance = Object.keys(byProduct).map(function (k) { return { product: k, total: byProduct[k] }; })
    .sort(function (a, b) { return b.total - a.total; });

  // Attendance stats (scoped the same way)
  var attendance = sheetToObjects(SHEET_ATTENDANCE);
  if (branchFilter) attendance = attendance.filter(function (a) { return String(a['Branch ID']) === String(branchFilter); });
  var activeNow = attendance.filter(function (a) { return a['Status'] === 'ACTIVE'; }).length;
  var completedToday = attendance.filter(function (a) { return a['Status'] === 'COMPLETED' && a['Date'] === today; }).length;

  return ok({
    todaySales: round2_(todaySales),
    weeklySales: round2_(weeklySales),
    monthlySales: round2_(monthlySales),
    yearlySales: round2_(yearlySales),
    totalRevenue: round2_(totalRevenue),
    transactionCount: count,
    averageSale: count > 0 ? round2_(totalRevenue / count) : 0,
    highestSale: round2_(highest),
    lowestSale: lowest === null ? 0 : round2_(lowest),
    branchPerformance: branchPerformance,
    employeePerformance: employeePerformance,
    paymentBreakdown: paymentBreakdown,
    productPerformance: productPerformance,
    attendance: { activeNow: activeNow, completedToday: completedToday }
  });
}

function objectValues_(obj) {
  var out = [];
  for (var k in obj) out.push(obj[k]);
  return out;
}

function round2_(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
