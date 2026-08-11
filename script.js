/* ==========================================================================
   IGLÚ — script.js
   Vanilla JS application logic. Talks to the Google Apps Script Web App
   API defined in CONFIG.API_URL below. No frameworks, no Chart.js.
   ========================================================================== */

const CONFIG = {
  // Paste your deployed Apps Script Web App URL here (see README).
  API_URL: 'https://script.google.com/macros/s/AKfycbyLxaFYhkO7hxl8FDxq33jQDBVD78n6MKk0nVwO98TLt2PhQOXI-cd6us4dD-wWqbWT/exec',
  SYNC_INTERVAL_MS: 5000
};

/* ---------------------------------------------------------------------- */
/* STATE                                                                   */
/* ---------------------------------------------------------------------- */
const state = {
  session: null,       // { role, employeeId, employeeName, branchId, branchName }
  theme: 'light',
  currentPage: null,
  selectedBranch: null, // for admin drilling into a branch
  isRefreshing: false,
  cashierItems: [],
  cache: {
    branches: [],
    employees: [],
    attendance: [],
    transactions: [],
    analytics: null,
    attendanceStatus: null
  },
  openModal: null
};

/* ---------------------------------------------------------------------- */
/* API LAYER                                                               */
/* ---------------------------------------------------------------------- */
async function apiCall(action, params = {}) {
  const payload = Object.assign({ action }, sessionParams(), params);
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight on Apps Script
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to fetch (' + res.status + ')');
    const json = await res.json();
    return json;
  } catch (err) {
    return { success: false, data: null, message: 'Network error: ' + err.message };
  }
}

function sessionParams() {
  if (!state.session) return {};
  return {
    role: state.session.role,
    employeeId: state.session.employeeId || '',
    employeeName: state.session.employeeName || '',
    branchId: state.session.branchId || ''
  };
}

/* ---------------------------------------------------------------------- */
/* TOASTS                                                                  */
/* ---------------------------------------------------------------------- */
function toast(message, type = 'info') {
  const wrap = document.getElementById('toastWrap');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => { el.remove(); }, 3800);
}

/* ---------------------------------------------------------------------- */
/* THEME                                                                   */
/* ---------------------------------------------------------------------- */
function initTheme() {
  const saved = localStorage.getItem('iglu_theme') || 'light';
  setTheme(saved);
}
function setTheme(mode) {
  state.theme = mode;
  document.body.setAttribute('data-theme', mode);
  localStorage.setItem('iglu_theme', mode);
  const icon = mode === 'dark' ? 'fa-sun' : 'fa-moon';
  document.querySelectorAll('#themeToggle i, #authThemeToggle i').forEach(i => {
    i.className = `fa-solid ${icon}`;
  });
}
function toggleTheme() { setTheme(state.theme === 'dark' ? 'light' : 'dark'); }

/* ---------------------------------------------------------------------- */
/* AUTH                                                                    */
/* ---------------------------------------------------------------------- */
let selectedRole = 'ADMIN';

function initAuthUI() {
  document.getElementById('roleAdminBtn').addEventListener('click', () => setRole('ADMIN'));
  document.getElementById('roleEmployeeBtn').addEventListener('click', () => setRole('EMPLOYEE'));
  document.getElementById('loginForm').addEventListener('submit', handleLogin);
  document.getElementById('authThemeToggle').addEventListener('click', toggleTheme);
}

function setRole(role) {
  selectedRole = role;
  document.getElementById('roleAdminBtn').classList.toggle('active', role === 'ADMIN');
  document.getElementById('roleEmployeeBtn').classList.toggle('active', role === 'EMPLOYEE');
  document.getElementById('loginUsername').value = role === 'ADMIN' ? '' : '';
  document.getElementById('loginMsg').textContent = '';
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const msgEl = document.getElementById('loginMsg');
  const btn = document.getElementById('loginBtn');

  msgEl.textContent = '';
  if (!username || !password) {
    msgEl.textContent = 'Please enter both username and password.';
    return;
  }

  btn.disabled = true;
  btn.querySelector('span').textContent = 'Signing in...';

  const res = await apiCallLogin(username, password);

  btn.disabled = false;
  btn.querySelector('span').textContent = 'Login';

  if (!res.success) {
    msgEl.textContent = res.message || 'Login failed.';
    return;
  }

  state.session = res.data;
  persistSession();
  enterApp();
}

async function apiCallLogin(username, password) {
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'login', username, password })
    });
    return await res.json();
  } catch (err) {
    return { success: false, message: 'Network error: ' + err.message };
  }
}

function persistSession() {
  sessionStorage.setItem('iglu_session', JSON.stringify(state.session));
}
function loadPersistedSession() {
  const raw = sessionStorage.getItem('iglu_session');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function clearSession() {
  state.session = null;
  sessionStorage.removeItem('iglu_session');
}

function logout() {
  stopSync();
  clearSession();
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
  document.getElementById('loginForm').reset();
}

/* ---------------------------------------------------------------------- */
/* APP ENTRY / NAVIGATION                                                  */
/* ---------------------------------------------------------------------- */
function enterApp() {
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  buildNav();
  const defaultPage = state.session.role === 'ADMIN' ? 'overview' : 'cashier';
  navigateTo(defaultPage);
  startSync();
}

const NAV_ADMIN = [
  { id: 'overview', label: 'Overview', icon: 'fa-solid fa-gauge-high' },
  { id: 'branches', label: 'Branches', icon: 'fa-solid fa-building' },
  { id: 'employees', label: 'Employees', icon: 'fa-solid fa-users' },
  { id: 'attendance', label: 'Attendance', icon: 'fa-solid fa-clock' },
  { id: 'transactions', label: 'Transactions', icon: 'fa-solid fa-receipt' },
  { id: 'analytics', label: 'Analytics', icon: 'fa-solid fa-chart-simple' }
];
const NAV_EMPLOYEE = [
  { id: 'cashier', label: 'Cashier', icon: 'fa-solid fa-cash-register' },
  { id: 'myattendance', label: 'Attendance', icon: 'fa-solid fa-clock' }
];

function buildNav() {
  const nav = document.getElementById('navContainer');
  const items = state.session.role === 'ADMIN' ? NAV_ADMIN : NAV_EMPLOYEE;
  nav.innerHTML = items.map(it => `
    <button class="nav-item" data-page="${it.id}"><i class="${it.icon}"></i> ${it.label}</button>
  `).join('');
  nav.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      navigateTo(btn.getAttribute('data-page'));
      closeMobileSidebar();
    });
  });
}

function navigateTo(page) {
  state.currentPage = page;
  document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-page') === page);
  });
  renderPage(page, true);
}

/* Mobile sidebar */
function initMobileNav() {
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('sidebarScrim');
  document.getElementById('hamburgerBtn').addEventListener('click', () => {
    sidebar.classList.add('open');
    scrim.classList.remove('hidden');
  });
  scrim.addEventListener('click', closeMobileSidebar);
}
function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarScrim').classList.add('hidden');
}

/* ---------------------------------------------------------------------- */
/* PAGE RENDERING ROUTER                                                   */
/* ---------------------------------------------------------------------- */
function setPageHeader(title, sub) {
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSub').textContent = sub || '';
}

async function renderPage(page, freshLoad) {
  // If a modal is open, do not disrupt the page underneath on background refresh
  if (!freshLoad && state.openModal) return;

  switch (page) {
    case 'overview': return renderOverview(freshLoad);
    case 'branches': return renderBranches(freshLoad);
    case 'employees': return renderEmployees(freshLoad);
    case 'attendance': return renderAdminAttendance(freshLoad);
    case 'transactions': return renderTransactions(freshLoad);
    case 'analytics': return renderAnalytics(freshLoad);
    case 'cashier': return renderCashier(freshLoad);
    case 'myattendance': return renderMyAttendance(freshLoad);
  }
}

/* ---------------------------------------------------------------------- */
/* HELPERS: formatting                                                     */
/* ---------------------------------------------------------------------- */
function peso(n) {
  const num = Number(n);
  if (isNaN(num) || !isFinite(num)) return '₱0.00';
  return '₱' + num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function safe(v, fallback = '—') {
  if (v === undefined || v === null || v === '' || Number.isNaN(v)) return fallback;
  return v;
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
}
function nowClock() {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/* ==========================================================================
   ADMIN — OVERVIEW
   ========================================================================== */
async function renderOverview(freshLoad) {
  setPageHeader('Overview', 'Real-time performance across all IGLÚ branches');
  const container = document.getElementById('pageContent');

  if (freshLoad) {
    container.innerHTML = loadingSkeleton();
  }

  const res = await apiCall('getAnalytics', {});
  if (!res.success) {
    if (freshLoad) container.innerHTML = errorState(res.message);
    return;
  }
  state.cache.analytics = res.data;
  paintOverview(res.data);
}

function paintOverview(a) {
  const container = document.getElementById('pageContent');
  const branchMax = Math.max(1, ...(a.branchPerformance.map(b => b.total)));
  const empMax = Math.max(1, ...(a.employeePerformance.map(e => e.total)));

  container.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:20px;">
      ${kpiCard('Today\'s Sales', peso(a.todaySales), 'fa-solid fa-sun')}
      ${kpiCard('Weekly Sales', peso(a.weeklySales), 'fa-solid fa-calendar-week')}
      ${kpiCard('Monthly Sales', peso(a.monthlySales), 'fa-solid fa-calendar-days')}
      ${kpiCard('Yearly Sales', peso(a.yearlySales), 'fa-solid fa-calendar')}
    </div>
    <div class="grid grid-4" style="margin-bottom:20px;">
      ${kpiCard('Total Transactions', a.transactionCount, 'fa-solid fa-receipt')}
      ${kpiCard('Average Sale', peso(a.averageSale), 'fa-solid fa-scale-balanced')}
      ${kpiCard('Highest Sale', peso(a.highestSale), 'fa-solid fa-arrow-trend-up')}
      ${kpiCard('Lowest Sale', peso(a.lowestSale), 'fa-solid fa-arrow-trend-down')}
    </div>

    <div class="grid grid-2">
      <div class="card glass">
        <div class="section-title"><i class="fa-solid fa-building"></i> Branch Sales Comparison</div>
        ${a.branchPerformance.length ? a.branchPerformance.map(b => meterRow(b.name || b.branchId, b.total, branchMax)).join('') : emptyState('No sales data available yet.', 'fa-solid fa-building')}
      </div>
      <div class="card glass">
        <div class="section-title"><i class="fa-solid fa-users"></i> Employee Performance</div>
        ${a.employeePerformance.length ? a.employeePerformance.map(e => meterRow(e.name || e.employeeId, e.total, empMax)).join('') : emptyState('No sales data available yet.', 'fa-solid fa-users')}
      </div>
    </div>
  `;
}

function kpiCard(label, value, icon) {
  return `
    <div class="kpi-card card glass">
      <div class="kpi-label"><span class="kpi-icon"><i class="${icon}"></i></span> ${label}</div>
      <div class="kpi-value">${value}</div>
    </div>`;
}

function meterRow(label, value, max) {
  const pct = max > 0 ? Math.max((value / max) * 100, value > 0 ? 3 : 0) : 0;
  return `
    <div class="meter-row">
      <div class="meter-label-row"><span>${escapeHtml(label)}</span><span>${peso(value)}</span></div>
      <div class="meter-track"><div class="meter-fill" style="width:${pct}%"></div></div>
    </div>`;
}

function emptyState(msg, icon) {
  return `<div class="empty-state"><i class="${icon || 'fa-regular fa-folder-open'}"></i>${escapeHtml(msg)}</div>`;
}
function errorState(msg) {
  return `<div class="card glass empty-state"><i class="fa-solid fa-triangle-exclamation"></i>${escapeHtml(msg || 'Something went wrong.')}</div>`;
}
function loadingSkeleton() {
  return `<div class="card glass empty-state"><i class="fa-solid fa-circle-notch fa-spin"></i>Loading...</div>`;
}

/* ==========================================================================
   ADMIN — BRANCHES
   ========================================================================== */
async function renderBranches(freshLoad) {
  setPageHeader('Branches', 'Manage IGLÚ branch locations');
  const container = document.getElementById('pageContent');
  if (freshLoad) container.innerHTML = loadingSkeleton();

  const res = await apiCall('listBranches', {});
  if (!res.success) { if (freshLoad) container.innerHTML = errorState(res.message); return; }
  state.cache.branches = res.data;
  paintBranches(res.data);
}

function paintBranches(branches) {
  const container = document.getElementById('pageContent');
  container.innerHTML = `
    <div class="toolbar">
      <button class="btn btn-primary" style="width:auto;" id="openAddBranchBtn"><i class="fa-solid fa-plus"></i> Add Branch</button>
    </div>
    <div class="grid grid-3" id="branchGrid">
      ${branches.length ? branches.map(b => branchCard(b)).join('') : `<div class="card glass" style="grid-column:1/-1;">${emptyState('No branches available. Create your first branch.', 'fa-solid fa-building')}</div>`}
    </div>
  `;
  document.getElementById('openAddBranchBtn').addEventListener('click', openAddBranchModal);
  container.querySelectorAll('.branch-card').forEach(card => {
    card.addEventListener('click', () => {
      state.selectedBranch = card.getAttribute('data-id');
      toast('Viewing branch — filter applied to Employees, Attendance & Transactions.', 'info');
      navigateTo('employees');
    });
  });
}

function branchCard(b) {
  const statusBadge = b['Status'] === 'Active' ? 'badge-success' : 'badge-danger';
  return `
    <div class="branch-card card glass" data-id="${escapeHtml(b['Branch ID'])}">
      <h4>${escapeHtml(b['Branch Name'])}</h4>
      <p><i class="fa-solid fa-location-dot"></i> ${escapeHtml(b['Location'])}</p>
      <div style="margin-top:10px;"><span class="badge ${statusBadge}">${escapeHtml(b['Status'])}</span></div>
    </div>`;
}

function openAddBranchModal() {
  openModal(`
    <div class="modal glass">
      <div class="modal-header"><h3>Add Branch</h3><button class="modal-close" onclick="closeModal()">&times;</button></div>
      <form id="addBranchForm">
        <div class="field">
          <label>Branch Name</label>
          <input type="text" id="branchNameInput" placeholder="e.g. IGLÚ Clark">
          <div class="field-error" id="branchNameErr"></div>
        </div>
        <div class="field">
          <label>Location</label>
          <input type="text" id="branchLocationInput" placeholder="e.g. Clark, Pampanga">
          <div class="field-error" id="branchLocationErr"></div>
        </div>
        <button type="submit" class="btn btn-primary" id="saveBranchBtn"><i class="fa-solid fa-floppy-disk"></i> Save Branch</button>
      </form>
    </div>
  `);
  document.getElementById('addBranchForm').addEventListener('submit', handleAddBranch);
}

async function handleAddBranch(e) {
  e.preventDefault();
  const name = document.getElementById('branchNameInput').value.trim();
  const location = document.getElementById('branchLocationInput').value.trim();
  document.getElementById('branchNameErr').textContent = '';
  document.getElementById('branchLocationErr').textContent = '';

  let hasErr = false;
  if (!name) { document.getElementById('branchNameErr').textContent = 'Branch Name is required.'; hasErr = true; }
  if (!location) { document.getElementById('branchLocationErr').textContent = 'Location is required.'; hasErr = true; }
  if (hasErr) return;

  const btn = document.getElementById('saveBranchBtn');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Saving...';

  const res = await apiCall('createBranch', { branchName: name, location });

  btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Branch';

  if (!res.success) { toast(res.message, 'error'); return; }
  toast('Branch created successfully.', 'success');
  closeModal();
  renderBranches(true);
}

/* ==========================================================================
   ADMIN — EMPLOYEES
   ========================================================================== */
async function renderEmployees(freshLoad) {
  setPageHeader('Employees', 'Manage employee accounts and assignments');
  const container = document.getElementById('pageContent');
  if (freshLoad) container.innerHTML = loadingSkeleton();

  const [empRes, branchRes] = await Promise.all([
    apiCall('listEmployees', {}),
    apiCall('listBranches', {})
  ]);
  if (!empRes.success) { if (freshLoad) container.innerHTML = errorState(empRes.message); return; }
  state.cache.employees = empRes.data;
  state.cache.branches = branchRes.success ? branchRes.data : state.cache.branches;
  paintEmployees(empRes.data, state.cache.branches);
}

function paintEmployees(employees, branches) {
  const container = document.getElementById('pageContent');
  let filtered = employees;
  if (state.selectedBranch) filtered = employees.filter(e => e['Branch ID'] === state.selectedBranch);

  container.innerHTML = `
    <div class="toolbar">
      <button class="btn btn-primary" style="width:auto;" id="openAddEmpBtn"><i class="fa-solid fa-user-plus"></i> Add Employee</button>
      <select id="branchFilterSelect">
        <option value="">All Branches</option>
        ${branches.map(b => `<option value="${escapeHtml(b['Branch ID'])}" ${state.selectedBranch === b['Branch ID'] ? 'selected' : ''}>${escapeHtml(b['Branch Name'])}</option>`).join('')}
      </select>
      <input type="text" id="empSearchInput" placeholder="Search employee...">
    </div>
    <div class="card glass table-wrap">
      <table>
        <thead><tr><th>ID</th><th>Name</th><th>Username</th><th>Branch</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody id="empTableBody"></tbody>
      </table>
    </div>
  `;

  function paint(list) {
    const body = document.getElementById('empTableBody');
    if (!list.length) {
      body.innerHTML = `<tr><td colspan="6">${emptyState('No employees available.', 'fa-solid fa-users')}</td></tr>`;
      return;
    }
    body.innerHTML = list.map(e => `
      <tr>
        <td>${escapeHtml(e['Employee ID'])}</td>
        <td>${escapeHtml(e['Employee Name'])}</td>
        <td>${escapeHtml(e['Username'])}</td>
        <td>${escapeHtml(e['Branch Name'])}</td>
        <td><span class="badge ${e['Status'] === 'Active' ? 'badge-success' : 'badge-danger'}">${escapeHtml(e['Status'])}</span></td>
        <td>
          <button class="btn btn-secondary btn-sm" data-edit="${escapeHtml(e['Employee ID'])}"><i class="fa-solid fa-pen"></i></button>
          <button class="btn ${e['Status'] === 'Active' ? 'btn-danger' : 'btn-success'} btn-sm" data-toggle="${escapeHtml(e['Employee ID'])}" data-status="${e['Status']}">
            ${e['Status'] === 'Active' ? 'Deactivate' : 'Activate'}
          </button>
        </td>
      </tr>
    `).join('');

    body.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEditEmployeeModal(b.getAttribute('data-edit'))));
    body.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => toggleEmployeeStatus(b.getAttribute('data-toggle'), b.getAttribute('data-status'))));
  }

  paint(filtered);

  document.getElementById('openAddEmpBtn').addEventListener('click', () => openAddEmployeeModal(branches));
  document.getElementById('branchFilterSelect').addEventListener('change', (e) => {
    state.selectedBranch = e.target.value || null;
    paint(state.selectedBranch ? employees.filter(x => x['Branch ID'] === state.selectedBranch) : employees);
  });
  document.getElementById('empSearchInput').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    const base = state.selectedBranch ? employees.filter(x => x['Branch ID'] === state.selectedBranch) : employees;
    paint(base.filter(x => (x['Employee Name'] + x['Username']).toLowerCase().includes(q)));
  });
}

function openAddEmployeeModal(branches) {
  openModal(`
    <div class="modal glass">
      <div class="modal-header"><h3>Add Employee</h3><button class="modal-close" onclick="closeModal()">&times;</button></div>
      <form id="addEmpForm">
        <div class="field">
          <label>Employee Name</label>
          <input type="text" id="empNameInput" placeholder="Full name">
          <div class="field-error" id="empNameErr"></div>
        </div>
        <div class="field">
          <label>Username</label>
          <input type="text" id="empUsernameInput" placeholder="Login username">
          <div class="field-error" id="empUsernameErr"></div>
        </div>
        <div class="field">
          <label>Password</label>
          <input type="password" id="empPasswordInput" placeholder="Login password">
          <div class="field-error" id="empPasswordErr"></div>
        </div>
        <div class="field">
          <label>Branch</label>
          <select id="empBranchInput">
            <option value="">Select branch</option>
            ${branches.map(b => `<option value="${escapeHtml(b['Branch ID'])}">${escapeHtml(b['Branch Name'])}</option>`).join('')}
          </select>
          <div class="field-error" id="empBranchErr"></div>
        </div>
        <button type="submit" class="btn btn-primary" id="saveEmpBtn"><i class="fa-solid fa-floppy-disk"></i> Save Employee</button>
      </form>
    </div>
  `);
  document.getElementById('addEmpForm').addEventListener('submit', handleAddEmployee);
}

async function handleAddEmployee(e) {
  e.preventDefault();
  const name = document.getElementById('empNameInput').value.trim();
  const username = document.getElementById('empUsernameInput').value.trim();
  const password = document.getElementById('empPasswordInput').value;
  const branchId = document.getElementById('empBranchInput').value;

  ['empNameErr','empUsernameErr','empPasswordErr','empBranchErr'].forEach(id => document.getElementById(id).textContent = '');
  let hasErr = false;
  if (!name) { document.getElementById('empNameErr').textContent = 'Employee Name is required.'; hasErr = true; }
  if (!username) { document.getElementById('empUsernameErr').textContent = 'Username is required.'; hasErr = true; }
  if (!password) { document.getElementById('empPasswordErr').textContent = 'Password is required.'; hasErr = true; }
  if (!branchId) { document.getElementById('empBranchErr').textContent = 'Please select a branch.'; hasErr = true; }
  if (hasErr) return;

  const btn = document.getElementById('saveEmpBtn');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Saving...';

  const res = await apiCall('createEmployee', { employeeName: name, username, password, branchId });

  btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Employee';

  if (!res.success) {
    toast(res.message, 'error');
    if (/username/i.test(res.message)) document.getElementById('empUsernameErr').textContent = res.message;
    return;
  }
  toast('Employee added successfully.', 'success');
  closeModal();
  renderEmployees(true);
}

function openEditEmployeeModal(employeeId) {
  const emp = state.cache.employees.find(e => e['Employee ID'] === employeeId);
  if (!emp) return;
  const branches = state.cache.branches;
  openModal(`
    <div class="modal glass">
      <div class="modal-header"><h3>Edit Employee</h3><button class="modal-close" onclick="closeModal()">&times;</button></div>
      <form id="editEmpForm">
        <div class="field">
          <label>Employee Name</label>
          <input type="text" id="editEmpName" value="${escapeHtml(emp['Employee Name'])}">
        </div>
        <div class="field">
          <label>New Password (leave blank to keep current)</label>
          <input type="password" id="editEmpPassword" placeholder="••••••••">
        </div>
        <div class="field">
          <label>Branch</label>
          <select id="editEmpBranch">
            ${branches.map(b => `<option value="${escapeHtml(b['Branch ID'])}" ${b['Branch ID'] === emp['Branch ID'] ? 'selected' : ''}>${escapeHtml(b['Branch Name'])}</option>`).join('')}
          </select>
        </div>
        <button type="submit" class="btn btn-primary" id="saveEditEmpBtn"><i class="fa-solid fa-floppy-disk"></i> Save Changes</button>
      </form>
    </div>
  `);
  document.getElementById('editEmpForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('saveEditEmpBtn');
    btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Saving...';
    const res = await apiCall('updateEmployee', {
      employeeId,
      employeeName: document.getElementById('editEmpName').value.trim(),
      password: document.getElementById('editEmpPassword').value,
      branchId: document.getElementById('editEmpBranch').value
    });
    btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes';
    if (!res.success) { toast(res.message, 'error'); return; }
    toast('Employee updated.', 'success');
    closeModal();
    renderEmployees(true);
  });
}

async function toggleEmployeeStatus(employeeId, currentStatus) {
  const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';
  const res = await apiCall('updateEmployee', { employeeId, status: newStatus });
  if (!res.success) { toast(res.message, 'error'); return; }
  toast(`Employee ${newStatus === 'Active' ? 'activated' : 'deactivated'}.`, 'success');
  renderEmployees(true);
}

/* ==========================================================================
   ADMIN — ATTENDANCE (view)
   ========================================================================== */
async function renderAdminAttendance(freshLoad) {
  setPageHeader('Attendance', 'Time In / Time Out records across branches');
  const container = document.getElementById('pageContent');
  if (freshLoad) container.innerHTML = loadingSkeleton();

  const res = await apiCall('listAttendance', state.selectedBranch ? { branchId: state.selectedBranch } : {});
  if (!res.success) { if (freshLoad) container.innerHTML = errorState(res.message); return; }
  state.cache.attendance = res.data;
  paintAdminAttendance(res.data);
}

function paintAdminAttendance(records) {
  const container = document.getElementById('pageContent');
  container.innerHTML = `
    <div class="card glass table-wrap">
      <table>
        <thead><tr><th>Employee</th><th>Branch</th><th>Date</th><th>Time In</th><th>Time Out</th><th>Duration</th><th>Status</th></tr></thead>
        <tbody>
          ${records.length ? records.map(r => `
            <tr>
              <td>${escapeHtml(r['Employee Name'])}</td>
              <td>${escapeHtml(r['Branch ID'])}</td>
              <td>${escapeHtml(r['Date'])}</td>
              <td>${escapeHtml(r['Time In'] || '—')}</td>
              <td>${escapeHtml(r['Time Out'] || '—')}</td>
              <td>${escapeHtml(r['Duration'] || '—')}</td>
              <td><span class="badge ${r['Status'] === 'ACTIVE' ? 'badge-info' : 'badge-success'}">${escapeHtml(r['Status'])}</span></td>
            </tr>
          `).join('') : `<tr><td colspan="7">${emptyState('No attendance records found.', 'fa-solid fa-clock')}</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* ==========================================================================
   ADMIN — TRANSACTIONS
   ========================================================================== */
async function renderTransactions(freshLoad) {
  setPageHeader('Transactions', 'All recorded sales transactions');
  const container = document.getElementById('pageContent');
  if (freshLoad) container.innerHTML = loadingSkeleton();

  const res = await apiCall('listTransactions', state.selectedBranch ? { branchId: state.selectedBranch } : {});
  if (!res.success) { if (freshLoad) container.innerHTML = errorState(res.message); return; }
  state.cache.transactions = res.data;
  paintTransactions(res.data);
}

function paintTransactions(txns) {
  const container = document.getElementById('pageContent');
  container.innerHTML = `
    <div class="card glass table-wrap">
      <table>
        <thead><tr><th>Txn ID</th><th>Employee</th><th>Date</th><th>Time</th><th>Total</th><th>Payment</th></tr></thead>
        <tbody>
          ${txns.length ? txns.map(t => `
            <tr>
              <td>${escapeHtml(t['Transaction ID'])}</td>
              <td>${escapeHtml(t['Employee Name'])}</td>
              <td>${escapeHtml(t['Date'])}</td>
              <td>${escapeHtml(t['Time'])}</td>
              <td>${peso(t['Final Total'])}</td>
              <td><span class="badge badge-info">${escapeHtml(t['Payment Method'])}</span></td>
            </tr>
          `).join('') : `<tr><td colspan="6">${emptyState('No sales recorded yet.', 'fa-solid fa-receipt')}</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* ==========================================================================
   ADMIN — ANALYTICS
   ========================================================================== */
async function renderAnalytics(freshLoad) {
  setPageHeader('Analytics', 'Deep performance insights, powered by real transaction data');
  const container = document.getElementById('pageContent');
  if (freshLoad) container.innerHTML = loadingSkeleton();

  const res = await apiCall('getAnalytics', {});
  if (!res.success) { if (freshLoad) container.innerHTML = errorState(res.message); return; }
  state.cache.analytics = res.data;
  paintAnalytics(res.data);
}

function paintAnalytics(a) {
  const container = document.getElementById('pageContent');
  const payMax = Math.max(1, ...a.paymentBreakdown.map(p => p.total));
  const prodMax = Math.max(1, ...a.productPerformance.map(p => p.total));

  container.innerHTML = `
    <div class="grid grid-4" style="margin-bottom:20px;">
      ${kpiCard('Total Revenue', peso(a.totalRevenue), 'fa-solid fa-sack-dollar')}
      ${kpiCard('Transactions', a.transactionCount, 'fa-solid fa-receipt')}
      ${kpiCard('Active Now', a.attendance.activeNow, 'fa-solid fa-user-clock')}
      ${kpiCard('Completed Today', a.attendance.completedToday, 'fa-solid fa-user-check')}
    </div>
    <div class="grid grid-2">
      <div class="card glass">
        <div class="section-title"><i class="fa-solid fa-credit-card"></i> Payment Method Breakdown</div>
        ${a.paymentBreakdown.some(p => p.total > 0) ? a.paymentBreakdown.map(p => meterRow(p.method, p.total, payMax)).join('') : emptyState('No sales data available yet.', 'fa-solid fa-credit-card')}
      </div>
      <div class="card glass">
        <div class="section-title"><i class="fa-solid fa-mug-hot"></i> Product Performance</div>
        ${a.productPerformance.length ? a.productPerformance.map(p => meterRow(p.product, p.total, prodMax)).join('') : emptyState('No sales data available yet.', 'fa-solid fa-mug-hot')}
      </div>
    </div>
  `;
}

/* ==========================================================================
   EMPLOYEE — CASHIER
   ========================================================================== */
const SIZES = ['8oz', '12oz', '16oz', '22oz'];

function blankItem() {
  return { id: 'i' + Math.random().toString(36).slice(2, 9), productType: '', price: '', grams: '', size: SIZES[0] };
}

async function renderCashier(freshLoad) {
  setPageHeader('Cashier', `${state.session.employeeName} · ${state.session.branchName}`);
  if (freshLoad) {
    state.cashierItems = [blankItem()];
  }
  paintCashier();
}

function paintCashier() {
  const container = document.getElementById('pageContent');
  container.innerHTML = `
    <div class="grid" style="grid-template-columns: 1.4fr 1fr; gap:20px;">
      <div class="card glass">
        <div class="section-title"><i class="fa-solid fa-mug-saucer"></i> Items</div>
        <div id="itemsContainer"></div>
        <button class="btn btn-secondary btn-block" id="addItemBtn"><i class="fa-solid fa-plus"></i> Add Another Item</button>
      </div>

      <div class="card glass">
        <div class="section-title"><i class="fa-solid fa-receipt"></i> Order Summary</div>

        <div class="field">
          <label>Discount</label>
          <select id="discountSelect">
            <option value="None">None</option>
            <option value="Senior Citizen">Senior Citizen (20%)</option>
            <option value="PWD">PWD (20%)</option>
          </select>
        </div>

        <div class="summary-box" style="margin-bottom:16px;">
          <div class="summary-line"><span>Initial Price</span><span id="sumSubtotal">₱0.00</span></div>
          <div class="summary-line"><span>Discount</span><span id="sumDiscount">₱0.00</span></div>
          <div class="summary-line total"><span>Final Price</span><span id="sumTotal">₱0.00</span></div>
        </div>

        <div class="field">
          <label>Payment Method</label>
          <select id="paymentSelect">
            <option value="Cash">Cash</option>
            <option value="GCash">GCash</option>
          </select>
        </div>

        <div id="paymentFields"></div>

        <div class="field-error" id="cashierErr" style="margin-bottom:10px;"></div>
        <button class="btn btn-primary btn-block" id="submitSaleBtn"><i class="fa-solid fa-check"></i> Complete Sale</button>
      </div>
    </div>
  `;

  paintItems();
  paintPaymentFields();
  recalcSummary();

  document.getElementById('addItemBtn').addEventListener('click', () => {
    state.cashierItems.push(blankItem());
    paintItems();
    recalcSummary();
  });
  document.getElementById('discountSelect').addEventListener('change', recalcSummary);
  document.getElementById('paymentSelect').addEventListener('change', () => { paintPaymentFields(); recalcSummary(); });
  document.getElementById('submitSaleBtn').addEventListener('click', handleSubmitSale);
}

function paintItems() {
  const wrap = document.getElementById('itemsContainer');
  wrap.innerHTML = state.cashierItems.map((it, idx) => `
    <div class="item-row" data-item="${it.id}">
      ${state.cashierItems.length > 1 ? `<button class="item-remove" data-remove="${it.id}"><i class="fa-solid fa-xmark"></i></button>` : ''}
      <div class="item-row-grid">
        <div class="field">
          <label>Product Type</label>
          <input type="text" data-field="productType" data-id="${it.id}" value="${escapeHtml(it.productType)}" placeholder="e.g. Milk Tea">
        </div>
        <div class="field">
          <label>Price (₱)</label>
          <input type="number" min="0" step="0.01" data-field="price" data-id="${it.id}" value="${it.price}" placeholder="0.00">
        </div>
        <div class="field">
          <label>Grams</label>
          <input type="number" min="0" step="0.1" data-field="grams" data-id="${it.id}" value="${it.grams}" placeholder="Optional">
        </div>
        <div class="field">
          <label>Size</label>
          <select data-field="size" data-id="${it.id}">
            ${SIZES.map(s => `<option value="${s}" ${s === it.size ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </div>
    </div>
  `).join('');

  wrap.querySelectorAll('input[data-field], select[data-field]').forEach(el => {
    el.addEventListener('input', (e) => {
      const id = e.target.getAttribute('data-id');
      const field = e.target.getAttribute('data-field');
      const item = state.cashierItems.find(i => i.id === id);
      if (item) item[field] = e.target.value;
      recalcSummary();
    });
  });
  wrap.querySelectorAll('[data-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.cashierItems = state.cashierItems.filter(i => i.id !== btn.getAttribute('data-remove'));
      paintItems();
      recalcSummary();
    });
  });
}

function paintPaymentFields() {
  const method = document.getElementById('paymentSelect').value;
  const wrap = document.getElementById('paymentFields');
  if (method === 'Cash') {
    wrap.innerHTML = `
      <div class="field">
        <label>Amount Given (₱)</label>
        <input type="number" min="0" step="0.01" id="amountGivenInput" placeholder="0.00">
      </div>
      <div class="summary-line"><span>Change</span><span id="changeDisplay">₱0.00</span></div>
    `;
    document.getElementById('amountGivenInput').addEventListener('input', recalcSummary);
  } else {
    wrap.innerHTML = `
      <div class="field">
        <label>Amount Paid (₱)</label>
        <input type="number" min="0" step="0.01" id="amountPaidGcashInput" placeholder="0.00">
      </div>
      <div class="field">
        <label>GCash Reference Number</label>
        <input type="text" id="gcashRefInput" placeholder="Reference number">
      </div>
    `;
  }
}

function computeCashierTotals() {
  const subtotal = state.cashierItems.reduce((sum, it) => sum + (parseFloat(it.price) || 0), 0);
  const discountType = document.getElementById('discountSelect') ? document.getElementById('discountSelect').value : 'None';
  const discountRate = (discountType === 'Senior Citizen' || discountType === 'PWD') ? 0.20 : 0;
  const discountAmount = subtotal * discountRate;
  const finalTotal = subtotal - discountAmount;
  return { subtotal, discountType, discountAmount, finalTotal };
}

function recalcSummary() {
  const { subtotal, discountAmount, finalTotal } = computeCashierTotals();
  document.getElementById('sumSubtotal').textContent = peso(subtotal);
  document.getElementById('sumDiscount').textContent = peso(discountAmount);
  document.getElementById('sumTotal').textContent = peso(finalTotal);

  const method = document.getElementById('paymentSelect') ? document.getElementById('paymentSelect').value : 'Cash';
  if (method === 'Cash') {
    const givenEl = document.getElementById('amountGivenInput');
    const given = givenEl ? (parseFloat(givenEl.value) || 0) : 0;
    const change = given - finalTotal;
    const changeEl = document.getElementById('changeDisplay');
    if (changeEl) changeEl.textContent = peso(Math.max(change, 0));
  }
}

async function handleSubmitSale() {
  const errEl = document.getElementById('cashierErr');
  errEl.textContent = '';

  const validItems = state.cashierItems.filter(it => it.productType.trim() && parseFloat(it.price) > 0);
  if (!validItems.length) {
    errEl.textContent = 'Add at least one item with a product type and price.';
    return;
  }

  const { subtotal, discountType, discountAmount, finalTotal } = computeCashierTotals();
  const method = document.getElementById('paymentSelect').value;

  let amountPaid = 0, change = 0, gcashRef = '';
  if (method === 'Cash') {
    amountPaid = parseFloat(document.getElementById('amountGivenInput').value) || 0;
    if (amountPaid < finalTotal) {
      errEl.textContent = `Insufficient amount. Needed ${peso(finalTotal)}, received ${peso(amountPaid)}.`;
      return;
    }
    change = amountPaid - finalTotal;
  } else {
    amountPaid = parseFloat(document.getElementById('amountPaidGcashInput').value) || 0;
    gcashRef = document.getElementById('gcashRefInput').value.trim();
    if (!gcashRef) {
      errEl.textContent = 'GCash Reference Number is required.';
      return;
    }
    if (amountPaid < finalTotal) {
      errEl.textContent = `Amount paid is less than the final total of ${peso(finalTotal)}.`;
      return;
    }
  }

  const btn = document.getElementById('submitSaleBtn');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Processing...';

  const items = validItems.map(it => ({
    productType: it.productType, price: parseFloat(it.price) || 0, grams: it.grams, size: it.size, qty: 1
  }));

  const res = await apiCall('createTransaction', {
    subtotal, discountType, discountAmount, finalTotal,
    amountPaid, change, paymentMethod: method, gcashReference: gcashRef,
    items: JSON.stringify(items)
  });

  btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-check"></i> Complete Sale';

  if (!res.success) { errEl.textContent = res.message; toast(res.message, 'error'); return; }

  toast('Sale completed successfully.', 'success');
  state.cashierItems = [blankItem()];
  paintCashier();
}

/* ==========================================================================
   EMPLOYEE — ATTENDANCE
   ========================================================================== */
async function renderMyAttendance(freshLoad) {
  setPageHeader('Attendance', `${state.session.employeeName} · ${state.session.branchName}`);
  const container = document.getElementById('pageContent');
  if (freshLoad) container.innerHTML = loadingSkeleton();

  const res = await apiCall('getAttendanceStatus', {});
  if (!res.success) { if (freshLoad) container.innerHTML = errorState(res.message); return; }
  state.cache.attendanceStatus = res.data;
  paintMyAttendance(res.data);
}

function paintMyAttendance(data) {
  const container = document.getElementById('pageContent');
  const active = data.status === 'ACTIVE';
  container.innerHTML = `
    <div class="card glass status-panel">
      <div class="status-big">${active ? `Timed In — ${escapeHtml(data.record['Time In'])}` : 'Not Timed In'}</div>
      <div class="status-time">${active ? `Since ${escapeHtml(data.record['Date'])}` : 'Tap Time In to begin your shift.'}</div>
      <div class="status-actions">
        <button class="btn btn-primary" id="timeInBtn" ${active ? 'disabled' : ''}><i class="fa-solid fa-right-to-bracket"></i> Time In</button>
        <button class="btn btn-danger" id="timeOutBtn" ${active ? '' : 'disabled'}><i class="fa-solid fa-right-from-bracket"></i> Time Out</button>
      </div>
    </div>
    <div class="card glass table-wrap" style="margin-top:20px;">
      <div class="section-title"><i class="fa-solid fa-clock-rotate-left"></i> My Recent Attendance</div>
      <table>
        <thead><tr><th>Date</th><th>Time In</th><th>Time Out</th><th>Duration</th><th>Status</th></tr></thead>
        <tbody id="myAttBody"><tr><td colspan="5">${loadingSkeleton()}</td></tr></tbody>
      </table>
    </div>
  `;

  document.getElementById('timeInBtn').addEventListener('click', handleTimeIn);
  document.getElementById('timeOutBtn').addEventListener('click', handleTimeOut);

  loadMyAttendanceHistory();
}

async function loadMyAttendanceHistory() {
  const res = await apiCall('listAttendance', {});
  const body = document.getElementById('myAttBody');
  if (!body) return;
  if (!res.success) { body.innerHTML = `<tr><td colspan="5">${errorState(res.message)}</td></tr>`; return; }
  const records = res.data;
  if (!records.length) { body.innerHTML = `<tr><td colspan="5">${emptyState('No attendance records found.', 'fa-solid fa-clock')}</td></tr>`; return; }
  body.innerHTML = records.map(r => `
    <tr>
      <td>${escapeHtml(r['Date'])}</td>
      <td>${escapeHtml(r['Time In'] || '—')}</td>
      <td>${escapeHtml(r['Time Out'] || '—')}</td>
      <td>${escapeHtml(r['Duration'] || '—')}</td>
      <td><span class="badge ${r['Status'] === 'ACTIVE' ? 'badge-info' : 'badge-success'}">${escapeHtml(r['Status'])}</span></td>
    </tr>
  `).join('');
}

async function handleTimeIn() {
  const btn = document.getElementById('timeInBtn');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Timing In...';
  const res = await apiCall('timeIn', {});
  if (!res.success) {
    toast(res.message, 'error');
    btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Time In';
    return;
  }
  toast('Timed in successfully.', 'success');
  renderMyAttendance(true);
}

async function handleTimeOut() {
  const btn = document.getElementById('timeOutBtn');
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Timing Out...';
  const res = await apiCall('timeOut', {});
  if (!res.success) {
    toast(res.message, 'error');
    btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-right-from-bracket"></i> Time Out';
    return;
  }
  toast('Timed out successfully.', 'success');
  renderMyAttendance(true);
}

/* ==========================================================================
   MODALS
   ========================================================================== */
function openModal(html) {
  closeModal();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'activeModalOverlay';
  overlay.innerHTML = html;
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeModal(); });
  document.body.appendChild(overlay);
  state.openModal = overlay;
}
function closeModal() {
  const el = document.getElementById('activeModalOverlay');
  if (el) el.remove();
  state.openModal = null;
}
window.closeModal = closeModal; // used by inline onclick in modal markup

/* ==========================================================================
   5-SECOND BACKGROUND SYNCHRONIZATION
   ========================================================================== */
let syncTimer = null;

function startSync() {
  stopSync();
  updateSyncIndicator('live');
  syncTimer = setInterval(runSyncCycle, CONFIG.SYNC_INTERVAL_MS);
}
function stopSync() {
  if (syncTimer) clearInterval(syncTimer);
  syncTimer = null;
}

async function runSyncCycle() {
  if (state.isRefreshing) return; // prevent overlapping refresh
  if (!state.session) return;
  state.isRefreshing = true;
  updateSyncIndicator('updating');
  try {
    await renderPage(state.currentPage, false);
    updateSyncIndicator('live');
  } catch (err) {
    updateSyncIndicator('offline');
  } finally {
    state.isRefreshing = false;
  }
}

function updateSyncIndicator(mode) {
  const dot = document.getElementById('syncDot');
  const text = document.getElementById('syncText');
  if (!dot || !text) return;
  dot.classList.remove('updating', 'offline');
  if (mode === 'updating') {
    dot.classList.add('updating');
    text.textContent = 'Updating...';
  } else if (mode === 'offline') {
    dot.classList.add('offline');
    text.textContent = 'Connection issue';
  } else {
    text.textContent = `Live · Updated ${nowClock()}`;
  }
}

/* ==========================================================================
   INIT
   ========================================================================== */
function init() {
  initTheme();
  initAuthUI();
  initMobileNav();

  document.getElementById('themeToggle').addEventListener('click', toggleTheme);
  document.getElementById('logoutBtn').addEventListener('click', logout);

  const persisted = loadPersistedSession();
  if (persisted) {
    state.session = persisted;
    // Re-validate against backend rather than trusting local storage blindly.
    apiCall('getBootstrap', {}).then(res => {
      if (res.success) {
        state.session = Object.assign(state.session, res.data);
        enterApp();
      } else {
        clearSession();
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', init);
