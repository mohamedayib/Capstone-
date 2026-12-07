'use strict';

/**
 * CampusLedger — Student Expenditure & Semester Budget Tracker
 * Technical compliance:
 * - async/await + try/catch on every fetch with response.ok checks
 * - Loading / Success / Error UI states with aria-live announcements
 * - Strict XSS safety: zero innerHTML interpolation (createElement + textContent only)
 * - encodeURIComponent() for URL params & optional chaining (?.) for nested API fields
 * - localStorage persistence & division-by-zero protection
 */

const STORAGE_KEY = 'campusledger_state_v1';
const PRESETS_URL = './data/presets.json';

// Fallback categories used only if local presets.json cannot be loaded (e.g., file:// protocol)
const FALLBACK_CATEGORIES = [
  { id: 'Meals', label: 'Meals & Cafeteria', capPercent: 38 },
  { id: 'Matatu/Transit', label: 'Matatu & Transit', capPercent: 20 },
  { id: 'Academics', label: 'Academics & Printing', capPercent: 15 },
  { id: 'Data', label: 'Data & Utilities', capPercent: 12 },
  { id: 'Personal', label: 'Personal & Upkeep', capPercent: 10 },
  { id: 'Other', label: 'Other', capPercent: 5 },
];

// Application State
let categories = [...FALLBACK_CATEGORIES];
let cachedPresets = null;
let lastConvertedKesAmount = null;
let state = loadState();

// DOM References
const els = {
  globalStatus: document.getElementById('global-status'),
  headerSemesterBadge: document.getElementById('header-semester-badge'),
  loadSampleBtn: document.getElementById('load-sample-btn'),
  exportCsvBtn: document.getElementById('export-csv-btn'),

  appBanner: document.getElementById('app-banner'),
  appBannerInner: document.getElementById('app-banner-inner'),
  appBannerText: document.getElementById('app-banner-text'),
  appBannerClose: document.getElementById('app-banner-close'),

  safeDailyAmount: document.getElementById('safe-daily-amount'),
  metricRemaining: document.getElementById('metric-remaining'),
  metricSpent: document.getElementById('metric-spent'),
  metricDaysLeft: document.getElementById('metric-days-left'),
  budgetSummaryLabel: document.getElementById('budget-summary-label'),
  budgetPercentLabel: document.getElementById('budget-percent-label'),
  overallProgressTrack: document.getElementById('overall-progress-track'),
  overallProgressBar: document.getElementById('overall-progress-bar'),
  warningAlertsContainer: document.getElementById('warning-alerts-container'),

  toggleBudgetFormBtn: document.getElementById('toggle-budget-form-btn'),
  budgetSettingsPanel: document.getElementById('budget-settings-panel'),
  budgetForm: document.getElementById('budget-form'),
  cancelBudgetBtn: document.getElementById('cancel-budget-btn'),
  semesterNameInput: document.getElementById('semester-name'),
  semesterBudgetInput: document.getElementById('semester-budget'),
  semesterStartInput: document.getElementById('semester-start'),
  semesterEndInput: document.getElementById('semester-end'),

  expenseForm: document.getElementById('expense-form'),
  expenseAmountInput: document.getElementById('expense-amount'),
  expenseCategorySelect: document.getElementById('expense-category'),
  expenseNoteInput: document.getElementById('expense-note'),
  expenseMethodSelect: document.getElementById('expense-method'),
  expenseDateInput: document.getElementById('expense-date'),
  expenseFormError: document.getElementById('expense-form-error'),

  categoryBarsContainer: document.getElementById('category-bars-container'),

  converterForm: document.getElementById('converter-form'),
  fxAmountInput: document.getElementById('fx-amount'),
  fxFromSelect: document.getElementById('fx-from'),
  fxToSelect: document.getElementById('fx-to'),
  fxSubmitBtn: document.getElementById('fx-submit-btn'),
  fxLoading: document.getElementById('fx-loading'),
  fxSuccess: document.getElementById('fx-success'),
  fxResultValue: document.getElementById('fx-result-value'),
  fxRateMeta: document.getElementById('fx-rate-meta'),
  fxAddBudgetBtn: document.getElementById('fx-add-budget-btn'),
  fxError: document.getElementById('fx-error'),
  fxErrorMessage: document.getElementById('fx-error-message'),
  fxRetryBtn: document.getElementById('fx-retry-btn'),

  ledgerCountLabel: document.getElementById('ledger-count-label'),
  ledgerFilterCategory: document.getElementById('ledger-filter-category'),
  clearAllBtn: document.getElementById('clear-all-btn'),
  ledgerEmptyState: document.getElementById('ledger-empty-state'),
  expenseList: document.getElementById('expense-list'),
};

/* ============================================================================
   Date & Formatting Helpers
   ============================================================================ */

function getTodayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysToISO(baseISO, offsetDays) {
  const date = parseLocalDate(baseISO);
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(isoString) {
  const [year, month, day] = String(isoString).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function formatKES(amount) {
  const rounded = Math.round(Number(amount) || 0);
  const formatted = new Intl.NumberFormat('en-KE').format(Math.abs(rounded));
  return rounded < 0 ? `-KES ${formatted}` : `KES ${formatted}`;
}

function formatCurrency(amount, code) {
  const value = Number(amount) || 0;
  const formatted = new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: code === 'KES' ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${code} ${formatted}`;
}

function announce(message) {
  els.globalStatus.textContent = '';
  window.setTimeout(() => {
    els.globalStatus.textContent = message;
  }, 50);
}

function showBanner(message, variant = 'info') {
  els.appBannerText.textContent = message;
  els.appBannerInner.className =
    'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium';

  if (variant === 'success') {
    els.appBannerInner.classList.add('border-emerald-200', 'bg-emerald-50', 'text-emerald-900');
  } else if (variant === 'error') {
    els.appBannerInner.classList.add('border-red-200', 'bg-red-50', 'text-red-900');
  } else {
    els.appBannerInner.classList.add('border-slate-200', 'bg-white', 'text-slate-800');
  }

  els.appBanner.classList.remove('hidden');
  announce(message);
}

function hideBanner() {
  els.appBanner.classList.add('hidden');
}

/* ============================================================================
   State Persistence (localStorage)
   ============================================================================ */

function createDefaultState() {
  const today = getTodayISO();
  return {
    semester: {
      name: 'Current Semester',
      totalBudget: 30000,
      startDate: today,
      endDate: addDaysToISO(today, 90),
    },
    expenses: [],
  };
}

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    if (!parsed?.semester || !Array.isArray(parsed?.expenses)) {
      return createDefaultState();
    }
    return parsed;
  } catch {
    return createDefaultState();
  }
}

function saveState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    showBanner('Storage is full or restricted. Changes may not persist after reload.', 'error');
  }
}

/* ============================================================================
   Core Safe-to-Spend & Category Math
   ============================================================================ */

function calculateMetrics() {
  const totalBudget = Math.max(0, Number(state.semester.totalBudget) || 0);
  const totalSpent = state.expenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const remainingBalance = totalBudget - totalSpent;

  const today = parseLocalDate(getTodayISO());
  const endDate = parseLocalDate(state.semester.endDate);
  const msPerDay = 1000 * 60 * 60 * 24;
  const rawDiffDays = Math.ceil((endDate - today) / msPerDay) + 1;
  const isSemesterEnded = rawDiffDays <= 0;
  // Clamp to minimum 1 day to prevent division by zero / Infinity / NaN
  const daysLeftForMath = Math.max(1, rawDiffDays);
  const displayDaysLeft = Math.max(0, rawDiffDays);

  const safeDailyLimit = remainingBalance > 0 ? remainingBalance / daysLeftForMath : 0;
  const percentUsed = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;

  return {
    totalBudget,
    totalSpent,
    remainingBalance,
    displayDaysLeft,
    isSemesterEnded,
    safeDailyLimit,
    percentUsed,
  };
}

function calculateCategoryBreakdown(totalBudget) {
  const spentByCategory = {};
  for (const expense of state.expenses) {
    const key = expense.category || 'Other';
    spentByCategory[key] = (spentByCategory[key] || 0) + (Number(expense.amount) || 0);
  }

  return categories.map((cat) => {
    const spent = spentByCategory[cat.id] || 0;
    const capAmount = Math.round((totalBudget * (Number(cat.capPercent) || 10)) / 100);
    const percent = capAmount > 0 ? (spent / capAmount) * 100 : 0;
    return {
      ...cat,
      spent,
      capAmount,
      percent,
    };
  });
}

/* ============================================================================
   DOM Rendering (Strict XSS-Safe: createElement + textContent Only)
   ============================================================================ */

function populateCategorySelects() {
  const currentExpenseCat = els.expenseCategorySelect.value;
  const currentFilterCat = els.ledgerFilterCategory.value;

  els.expenseCategorySelect.replaceChildren();
  for (const cat of categories) {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.label;
    els.expenseCategorySelect.appendChild(opt);
  }
  if (currentExpenseCat && categories.some((c) => c.id === currentExpenseCat)) {
    els.expenseCategorySelect.value = currentExpenseCat;
  }

  els.ledgerFilterCategory.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = 'ALL';
  allOpt.textContent = 'All Categories';
  els.ledgerFilterCategory.appendChild(allOpt);

  for (const cat of categories) {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.label;
    els.ledgerFilterCategory.appendChild(opt);
  }
  if (currentFilterCat && (currentFilterCat === 'ALL' || categories.some((c) => c.id === currentFilterCat))) {
    els.ledgerFilterCategory.value = currentFilterCat;
  }
}

function syncBudgetFormInputs() {
  els.semesterNameInput.value = state.semester.name;
  els.semesterBudgetInput.value = state.semester.totalBudget;
  els.semesterStartInput.value = state.semester.startDate;
  els.semesterEndInput.value = state.semester.endDate;
}

function renderDashboard() {
  const metrics = calculateMetrics();
  const breakdown = calculateCategoryBreakdown(metrics.totalBudget);

  // Header badge
  els.headerSemesterBadge.textContent = `${state.semester.name} (${state.semester.startDate} to ${state.semester.endDate})`;

  // Hero Safe-to-Spend
  if (metrics.remainingBalance < 0) {
    els.safeDailyAmount.textContent = 'KES 0 / day (Overspent)';
    els.safeDailyAmount.className =
      'mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-red-700';
  } else {
    els.safeDailyAmount.textContent = `${formatKES(metrics.safeDailyLimit)} / day`;
    els.safeDailyAmount.className =
      'mt-1 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900';
  }

  // Key metrics
  els.metricRemaining.textContent = formatKES(metrics.remainingBalance);
  els.metricRemaining.className =
    metrics.remainingBalance < 0
      ? 'mt-1 text-base sm:text-lg font-bold text-red-700'
      : 'mt-1 text-base sm:text-lg font-bold text-slate-900';

  els.metricSpent.textContent = formatKES(metrics.totalSpent);
  els.metricDaysLeft.textContent = metrics.isSemesterEnded
    ? 'Semester ended'
    : `${metrics.displayDaysLeft} ${metrics.displayDaysLeft === 1 ? 'day' : 'days'}`;

  // Overall progress bar
  const clampedPercent = Math.min(100, Math.max(0, Math.round(metrics.percentUsed)));
  els.budgetSummaryLabel.textContent = `Budget: ${formatKES(metrics.totalBudget)}`;
  els.budgetPercentLabel.textContent = `${Math.round(metrics.percentUsed)}% used`;
  els.overallProgressTrack.setAttribute('aria-valuenow', String(clampedPercent));
  els.overallProgressBar.style.width = `${clampedPercent}%`;

  els.overallProgressBar.classList.remove('bg-emerald-700', 'bg-amber-500', 'bg-red-600');
  if (metrics.percentUsed >= 100) {
    els.overallProgressBar.classList.add('bg-red-600');
  } else if (metrics.percentUsed >= 80) {
    els.overallProgressBar.classList.add('bg-amber-500');
  } else {
    els.overallProgressBar.classList.add('bg-emerald-700');
  }

  renderWarningAlerts(metrics, breakdown);
  renderCategoryBars(breakdown);
  renderExpenseLedger();
}

function renderWarningAlerts(metrics, breakdown) {
  els.warningAlertsContainer.replaceChildren();

  if (metrics.remainingBalance < 0) {
    const overspentAlert = document.createElement('div');
    overspentAlert.className =
      'rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900';
    overspentAlert.textContent = `Semester budget exceeded by ${formatKES(Math.abs(metrics.remainingBalance))}.`;
    els.warningAlertsContainer.appendChild(overspentAlert);
  }

  const flagged = breakdown.filter((cat) => cat.capAmount > 0 && cat.percent >= 80);
  for (const cat of flagged) {
    const alertDiv = document.createElement('div');
    const isOver = cat.percent >= 100;
    alertDiv.className = isOver
      ? 'rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900'
      : 'rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900';

    alertDiv.textContent = isOver
      ? `Alert: ${cat.label} reached ${Math.round(cat.percent)}% of its ${formatKES(cat.capAmount)} cap.`
      : `Warning: ${cat.label} is at ${Math.round(cat.percent)}% of its ${formatKES(cat.capAmount)} cap.`;

    els.warningAlertsContainer.appendChild(alertDiv);
  }
}

function renderCategoryBars(breakdown) {
  els.categoryBarsContainer.replaceChildren();

  for (const cat of breakdown) {
    const wrapper = document.createElement('div');

    const headerRow = document.createElement('div');
    headerRow.className = 'flex flex-wrap items-center justify-between gap-1 text-xs mb-1';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'font-semibold text-slate-800';
    labelSpan.textContent = cat.label;

    const valueSpan = document.createElement('span');
    valueSpan.className = 'font-medium text-slate-600';
    valueSpan.textContent = `${formatKES(cat.spent)} / ${formatKES(cat.capAmount)} (${Math.round(cat.percent)}%)`;

    headerRow.appendChild(labelSpan);
    headerRow.appendChild(valueSpan);

    const track = document.createElement('div');
    track.className = 'h-2.5 w-full overflow-hidden rounded-full bg-slate-100';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', `${cat.label} spending`);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(Math.min(100, Math.round(cat.percent))));

    const fill = document.createElement('div');
    const barColor =
      cat.percent >= 100
        ? 'bg-red-600'
        : cat.percent >= 80
          ? 'bg-amber-500'
          : 'bg-emerald-700';
    fill.className = `h-full rounded-full transition-all duration-300 ${barColor}`;
    fill.style.width = `${Math.min(100, Math.max(0, cat.percent))}%`;

    track.appendChild(fill);
    wrapper.appendChild(headerRow);
    wrapper.appendChild(track);
    els.categoryBarsContainer.appendChild(wrapper);
  }
}

function renderExpenseLedger() {
  const filter = els.ledgerFilterCategory.value || 'ALL';
  const filtered = state.expenses
    .filter((item) => filter === 'ALL' || item.category === filter)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  els.ledgerCountLabel.textContent = `${filtered.length} ${filtered.length === 1 ? 'expense' : 'expenses'} shown`;
  els.expenseList.replaceChildren();

  if (filtered.length === 0) {
    els.ledgerEmptyState.classList.remove('hidden');
    return;
  }

  els.ledgerEmptyState.classList.add('hidden');

  for (const item of filtered) {
    const li = document.createElement('li');
    li.className = 'flex flex-wrap items-center justify-between gap-3 py-3.5';

    const leftCol = document.createElement('div');
    leftCol.className = 'min-w-0 flex-1';

    const noteEl = document.createElement('p');
    noteEl.className = 'truncate text-sm font-semibold text-slate-900';
    noteEl.textContent = item.note;

    const metaEl = document.createElement('p');
    metaEl.className = 'mt-0.5 text-xs text-slate-600';
    metaEl.textContent = `${item.category} · ${item.method || 'M-Pesa'} · ${item.date}`;

    leftCol.appendChild(noteEl);
    leftCol.appendChild(metaEl);

    const rightCol = document.createElement('div');
    rightCol.className = 'flex items-center gap-3';

    const amountEl = document.createElement('span');
    amountEl.className = 'text-sm font-bold text-slate-900 whitespace-nowrap';
    amountEl.textContent = `-${formatKES(item.amount)}`;

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className =
      'delete-expense-btn rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800 cursor-pointer';
    deleteBtn.textContent = 'Delete';
    deleteBtn.setAttribute('aria-label', `Delete expense ${item.note} of ${formatKES(item.amount)}`);
    deleteBtn.addEventListener('click', () => handleDeleteExpense(item.id));

    rightCol.appendChild(amountEl);
    rightCol.appendChild(deleteBtn);

    li.appendChild(leftCol);
    li.appendChild(rightCol);
    els.expenseList.appendChild(li);
  }
}

/* ============================================================================
   Event Handlers (Budget, Expenses, Sample Data, CSV Export)
   ============================================================================ */

function handleSaveBudget(event) {
  event.preventDefault();
  const name = els.semesterNameInput.value.trim() || 'Current Semester';
  const totalBudget = Number(els.semesterBudgetInput.value);
  const startDate = els.semesterStartInput.value;
  const endDate = els.semesterEndInput.value;

  if (!Number.isFinite(totalBudget) || totalBudget <= 0) {
    showBanner('Please enter a valid semester budget greater than 0 KES.', 'error');
    return;
  }

  if (!startDate || !endDate || parseLocalDate(endDate) < parseLocalDate(startDate)) {
    showBanner('Semester end date must be on or after the start date.', 'error');
    return;
  }

  state.semester = { name, totalBudget, startDate, endDate };
  saveState();
  renderDashboard();
  toggleBudgetPanel(false);
  showBanner(`Semester budget updated to ${formatKES(totalBudget)}.`, 'success');
}

function handleAddExpense(event) {
  event.preventDefault();
  els.expenseFormError.classList.add('hidden');

  const amount = Number(els.expenseAmountInput.value);
  const category = els.expenseCategorySelect.value;
  const note = els.expenseNoteInput.value.trim();
  const method = els.expenseMethodSelect.value;
  const date = els.expenseDateInput.value || getTodayISO();

  if (!Number.isFinite(amount) || amount <= 0) {
    els.expenseFormError.textContent = 'Enter a valid amount greater than 0 KES.';
    els.expenseFormError.classList.remove('hidden');
    els.expenseAmountInput.focus();
    return;
  }

  if (!note) {
    els.expenseFormError.textContent = 'Please add a short note describing the expense.';
    els.expenseFormError.classList.remove('hidden');
    els.expenseNoteInput.focus();
    return;
  }

  const newExpense = {
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    amount: Math.round(amount),
    category,
    note,
    method,
    date,
  };

  state.expenses.unshift(newExpense);
  saveState();
  renderDashboard();

  els.expenseAmountInput.value = '';
  els.expenseNoteInput.value = '';
  els.expenseAmountInput.focus();
  announce(`Logged ${formatKES(newExpense.amount)} for ${newExpense.note}.`);
}

function handleDeleteExpense(id) {
  const target = state.expenses.find((item) => item.id === id);
  state.expenses = state.expenses.filter((item) => item.id !== id);
  saveState();
  renderDashboard();
  if (target) {
    announce(`Deleted expense ${target.note}.`);
  }
}

function handleResetLedger() {
  if (state.expenses.length === 0) {
    showBanner('Your expense ledger is already empty.', 'info');
    return;
  }
  state.expenses = [];
  saveState();
  renderDashboard();
  showBanner('All expenses cleared from your local ledger.', 'info');
}

function toggleBudgetPanel(forceState) {
  const isHidden = els.budgetSettingsPanel.classList.contains('hidden');
  const shouldShow = typeof forceState === 'boolean' ? forceState : isHidden;

  els.budgetSettingsPanel.classList.toggle('hidden', !shouldShow);
  els.toggleBudgetFormBtn.setAttribute('aria-expanded', String(shouldShow));

  if (shouldShow) {
    syncBudgetFormInputs();
    els.semesterBudgetInput.focus();
  }
}

function escapeCsvField(value) {
  const text = String(value ?? '');
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function handleExportCsv() {
  if (state.expenses.length === 0) {
    showBanner('Add at least one expense before exporting to CSV.', 'info');
    return;
  }

  const headers = ['Date', 'Category', 'Note', 'Payment Method', 'Amount (KES)'];
  const rows = state.expenses.map((item) => [
    escapeCsvField(item.date),
    escapeCsvField(item.category),
    escapeCsvField(item.note),
    escapeCsvField(item.method || 'M-Pesa'),
    escapeCsvField(item.amount),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `campusledger-${getTodayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showBanner('Exported semester expenses to CSV.', 'success');
}

/* ============================================================================
   Async Data Loading: Local JSON Presets (data/presets.json)
   ============================================================================ */

async function fetchPresets() {
  try {
    const response = await fetch(PRESETS_URL);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} while loading presets`);
    }
    const data = await response.json();
    if (Array.isArray(data?.categories) && data.categories.length > 0) {
      categories = data.categories;
    }
    cachedPresets = data;
    populateCategorySelects();
    renderDashboard();
  } catch {
    // Graceful fallback if opened via file:// without a local server
    categories = [...FALLBACK_CATEGORIES];
    populateCategorySelects();
    renderDashboard();
  }
}

async function handleLoadSampleSemester() {
  try {
    if (!cachedPresets) {
      const response = await fetch(PRESETS_URL);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      cachedPresets = await response.json();
    }

    const sample = cachedPresets?.sampleSemester;
    if (!sample) {
      throw new Error('Sample semester dataset not found.');
    }

    const today = getTodayISO();
    const daysElapsed = Number(sample.daysElapsed) || 40;
    const durationDays = Number(sample.durationDays) || 98;
    const startDate = addDaysToISO(today, -daysElapsed);
    const endDate = addDaysToISO(startDate, durationDays);

    state = {
      semester: {
        name: sample.name || 'Sample Semester',
        totalBudget: Number(sample.totalBudget) || 36000,
        startDate,
        endDate,
      },
      expenses: (sample.expenses || []).map((exp, index) => ({
        id: exp.id || `sample-${index}`,
        amount: Number(exp.amount) || 0,
        category: exp.category || 'Other',
        note: exp.note || 'Campus expense',
        method: exp.method || 'M-Pesa',
        date: addDaysToISO(today, -(Number(exp.daysAgo) || 0)),
      })),
    };

    saveState();
    syncBudgetFormInputs();
    renderDashboard();
    showBanner('Loaded realistic Kenyan sample semester data.', 'success');
  } catch {
    showBanner(
      'Could not load data/presets.json. Open the app with VS Code Live Server or your deployed URL.',
      'error'
    );
  }
}

/* ============================================================================
   Async Live Stipend Currency Converter (Frankfurter + Open ER API for KES)
   ============================================================================ */

function setConverterUIState(uiState) {
  els.fxLoading.classList.toggle('hidden', uiState !== 'loading');
  els.fxLoading.classList.toggle('flex', uiState === 'loading');
  els.fxSuccess.classList.toggle('hidden', uiState !== 'success');
  els.fxError.classList.toggle('hidden', uiState !== 'error');
  els.fxSubmitBtn.disabled = uiState === 'loading';
}

async function fetchLiveExchangeRate(fromCurrency, toCurrency) {
  if (fromCurrency === toCurrency) {
    return { rate: 1, date: getTodayISO(), source: 'Same currency' };
  }

  const encodedFrom = encodeURIComponent(fromCurrency);
  const encodedTo = encodeURIComponent(toCurrency);

  // Primary: Frankfurter API (free, no key — supports EUR, USD, GBP, etc.)
  if (toCurrency !== 'KES') {
    const frankfurterUrl = `https://api.frankfurter.dev/v1/latest?base=${encodedFrom}&symbols=${encodedTo}`;
    const response = await fetch(frankfurterUrl);
    if (!response.ok) {
      throw new Error(`Exchange rate service returned HTTP ${response.status}.`);
    }
    const data = await response.json();
    const rate = data?.rates?.[toCurrency];
    if (typeof rate !== 'number') {
      throw new Error('Selected currency rate was not available in the response.');
    }
    return {
      rate,
      date: data?.date || getTodayISO(),
      source: 'Frankfurter API',
    };
  }

  // KES Conversion: ECB/Frankfurter does not publish KES, so we use open.er-api.com (free, no key)
  const kesUrl = `https://open.er-api.com/v6/latest/${encodedFrom}`;
  const response = await fetch(kesUrl);
  if (!response.ok) {
    throw new Error(`KES exchange rate service returned HTTP ${response.status}.`);
  }
  const data = await response.json();
  const rate = data?.rates?.[toCurrency];
  if (typeof rate !== 'number') {
    throw new Error('KES exchange rate was not found in the API response.');
  }

  return {
    rate,
    date: data?.time_last_update_utc?.slice(0, 16) || getTodayISO(),
    source: 'Live FX API',
  };
}

async function handleConvertCurrency(event) {
  if (event) event.preventDefault();

  const amount = Number(els.fxAmountInput.value);
  const from = els.fxFromSelect.value;
  const to = els.fxToSelect.value;

  if (!Number.isFinite(amount) || amount <= 0) {
    setConverterUIState('error');
    els.fxErrorMessage.textContent = 'Please enter a valid stipend amount greater than 0.';
    return;
  }

  setConverterUIState('loading');
  announce(`Fetching live ${from} to ${to} exchange rate.`);

  try {
    const { rate, date, source } = await fetchLiveExchangeRate(from, to);
    const converted = amount * rate;

    els.fxResultValue.textContent = formatCurrency(converted, to);
    els.fxRateMeta.textContent = `1 ${from} = ${rate.toFixed(2)} ${to} · Updated ${date} (${source})`;

    if (to === 'KES') {
      lastConvertedKesAmount = Math.round(converted);
      els.fxAddBudgetBtn.classList.remove('hidden');
      els.fxAddBudgetBtn.textContent = `+ Add ${formatKES(lastConvertedKesAmount)} to Semester Budget`;
    } else {
      lastConvertedKesAmount = null;
      els.fxAddBudgetBtn.classList.add('hidden');
    }

    setConverterUIState('success');
    announce(`Converted ${amount} ${from} to ${formatCurrency(converted, to)}.`);
  } catch (error) {
    lastConvertedKesAmount = null;
    setConverterUIState('error');
    const offlineHint = !navigator.onLine
      ? 'You appear to be offline. Your KES expense tracker still works normally.'
      : error?.message || 'Network request failed. Please try again.';
    els.fxErrorMessage.textContent = offlineHint;
    announce(`Currency conversion failed. ${offlineHint}`);
  }
}

function handleAddConvertedToBudget() {
  if (!lastConvertedKesAmount || lastConvertedKesAmount <= 0) return;

  state.semester.totalBudget = (Number(state.semester.totalBudget) || 0) + lastConvertedKesAmount;
  saveState();
  syncBudgetFormInputs();
  renderDashboard();
  showBanner(
    `Added ${formatKES(lastConvertedKesAmount)} stipend to your semester budget.`,
    'success'
  );
}

/* ============================================================================
   Initialization
   ============================================================================ */

function bindEvents() {
  els.appBannerClose.addEventListener('click', hideBanner);
  els.loadSampleBtn.addEventListener('click', handleLoadSampleSemester);
  els.exportCsvBtn.addEventListener('click', handleExportCsv);

  els.toggleBudgetFormBtn.addEventListener('click', () => toggleBudgetPanel());
  els.cancelBudgetBtn.addEventListener('click', () => toggleBudgetPanel(false));
  els.budgetForm.addEventListener('submit', handleSaveBudget);

  els.expenseForm.addEventListener('submit', handleAddExpense);
  els.ledgerFilterCategory.addEventListener('change', renderExpenseLedger);
  els.clearAllBtn.addEventListener('click', handleResetLedger);

  els.converterForm.addEventListener('submit', handleConvertCurrency);
  els.fxRetryBtn.addEventListener('click', () => handleConvertCurrency());
  els.fxAddBudgetBtn.addEventListener('click', handleAddConvertedToBudget);
}

function init() {
  els.expenseDateInput.value = getTodayISO();
  syncBudgetFormInputs();
  populateCategorySelects();
  bindEvents();
  renderDashboard();
  fetchPresets();
}

document.addEventListener('DOMContentLoaded', init);