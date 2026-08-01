"use client";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarPlus,
  Check,
  ChevronDown,
  CircleAlert,
  CircleDollarSign,
  Copy,
  LayoutDashboard,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import type { ChangeEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

type View = "overview" | "expenses" | "budget";
type ExpenseStatus = "all" | "paid" | "pending";

type Category = {
  id: string;
  name: string;
  description: string;
  color: string;
};

type MonthBudget = {
  income: number;
  expectedIncome: number;
  allocations: Record<string, number>;
};

type Expense = {
  id: string;
  date: string;
  categoryId: string;
  description: string;
  amount: number;
  paid: boolean;
  method: string;
  source?: string;
};

type AppData = {
  version: number;
  currency: string;
  categories: Category[];
  budgets: Record<string, MonthBudget>;
  expenses: Expense[];
};

type ExpenseDraft = {
  date: string;
  categoryId: string;
  description: string;
  amount: string;
  paid: boolean;
  method: string;
};

type BudgetDraft = {
  income: string;
  allocations: Record<string, string>;
};

const STORAGE_KEY = "budget-desk-data-v2";
const LEGACY_STORAGE_KEY = "budget-desk-data-v1";
const METHODS = ["Bank transfer", "Cash", "Card", "Mobile money", "Imported"];

const EMPTY_DATA: AppData = {
  version: 2,
  currency: "NGN",
  categories: [],
  budgets: {},
  expenses: [],
};

const formatCurrency = (value: number, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const formatMonth = (monthKey: string) => {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
    new Date(year, month - 1, 1),
  );
};

const formatShortMonth = (monthKey: string) => {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { month: "short", year: "2-digit" }).format(
    new Date(year, month - 1, 1),
  );
};

const formatDate = (dateValue: string) => {
  const [year, month, day] = dateValue.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).format(
    new Date(year, month - 1, day),
  );
};

const sortMonths = (months: string[]) => [...months].sort((a, b) => b.localeCompare(a));

const nextMonth = (monthKey: string) => {
  const [year, month] = monthKey.split("-").map(Number);
  const next = new Date(year, month, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
};

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `expense-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const isValidData = (value: unknown): value is AppData => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AppData>;
  return (
    Array.isArray(candidate.categories) &&
    Array.isArray(candidate.expenses) &&
    !!candidate.budgets &&
    typeof candidate.budgets === "object"
  );
};

function Modal({
  title,
  description,
  children,
  footer,
  onClose,
  width = "regular",
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer: ReactNode;
  onClose: () => void;
  width?: "regular" | "narrow";
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className={`modal modal-${width}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close" title="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        <footer className="modal-footer">{footer}</footer>
      </section>
    </div>
  );
}

export default function Home() {
  const [data, setData] = useState<AppData | null>(null);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [view, setView] = useState<View>("overview");
  const [expenseDraft, setExpenseDraft] = useState<ExpenseDraft | null>(null);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [deleteExpense, setDeleteExpense] = useState<Expense | null>(null);
  const [monthDraft, setMonthDraft] = useState<string | null>(null);
  const [copyCurrentPlan, setCopyCurrentPlan] = useState(true);
  const [showReset, setShowReset] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [budgetDraft, setBudgetDraft] = useState<BudgetDraft | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const loadedRef = useRef(false);

  const loadSeed = async () => {
    const response = await fetch("/expenses.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Seed data could not be loaded.");
    const seed = (await response.json()) as AppData;
    if (!isValidData(seed)) throw new Error("Seed data is invalid.");
    return seed;
  };

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        const stored = window.localStorage.getItem(STORAGE_KEY);
        const parsed = stored ? (JSON.parse(stored) as unknown) : null;
        const initialData = isValidData(parsed) ? parsed : await loadSeed();
        if (!active) return;
        setData(initialData);
        setSelectedMonth(sortMonths(Object.keys(initialData.budgets))[0] ?? "");
        loadedRef.current = true;
      } catch {
        if (!active) return;
        setData(EMPTY_DATA);
        loadedRef.current = true;
      }
    };
    hydrate();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (data && loadedRef.current) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  }, [data]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!data || !selectedMonth) return;
    const month = data.budgets[selectedMonth];
    if (!month) return;
    setBudgetDraft({
      income: String(month.income),
      allocations: Object.fromEntries(
        data.categories.map((category) => [category.id, String(month.allocations[category.id] ?? 0)]),
      ),
    });
  }, [data, selectedMonth]);

  const months = useMemo(
    () => (data ? sortMonths(Object.keys(data.budgets)) : []),
    [data],
  );

  const monthBudget = data?.budgets[selectedMonth];

  const monthExpenses = useMemo(
    () =>
      data
        ? data.expenses
            .filter((expense) => expense.date.slice(0, 7) === selectedMonth)
            .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        : [],
    [data, selectedMonth],
  );

  const filteredExpenses = useMemo(() => {
    const term = search.trim().toLowerCase();
    return monthExpenses.filter((expense) => {
      const matchesSearch =
        !term ||
        expense.description.toLowerCase().includes(term) ||
        expense.method.toLowerCase().includes(term);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "paid" && expense.paid) ||
        (statusFilter === "pending" && !expense.paid);
      const matchesCategory = categoryFilter === "all" || expense.categoryId === categoryFilter;
      return matchesSearch && matchesStatus && matchesCategory;
    });
  }, [categoryFilter, monthExpenses, search, statusFilter]);

  const totals = useMemo(() => {
    const paid = monthExpenses.filter((expense) => expense.paid).reduce((sum, expense) => sum + expense.amount, 0);
    const pending = monthExpenses
      .filter((expense) => !expense.paid)
      .reduce((sum, expense) => sum + expense.amount, 0);
    const income = monthBudget?.income ?? 0;
    const planned = Object.values(monthBudget?.allocations ?? {}).reduce((sum, amount) => sum + amount, 0);
    return { paid, pending, income, planned, cashBalance: income - paid };
  }, [monthBudget, monthExpenses]);

  const categoryMetrics = useMemo(
    () =>
      (data?.categories ?? []).map((category) => {
        const categoryExpenses = monthExpenses.filter((expense) => expense.categoryId === category.id);
        const paid = categoryExpenses
          .filter((expense) => expense.paid)
          .reduce((sum, expense) => sum + expense.amount, 0);
        const pending = categoryExpenses
          .filter((expense) => !expense.paid)
          .reduce((sum, expense) => sum + expense.amount, 0);
        const budget = monthBudget?.allocations[category.id] ?? 0;
        const remaining = budget - paid;
        const used = budget > 0 ? (paid / budget) * 100 : paid > 0 ? 100 : 0;
        return { ...category, paid, pending, budget, remaining, used };
      }),
    [data, monthBudget, monthExpenses],
  );

  const recentMonths = useMemo(() => {
    if (!data) return [];
    return [...Object.keys(data.budgets)]
      .sort()
      .slice(-6)
      .map((month) => {
        const budget = data.budgets[month];
        const paid = data.expenses
          .filter((expense) => expense.paid && expense.date.slice(0, 7) === month)
          .reduce((sum, expense) => sum + expense.amount, 0);
        return { month, income: budget.income, paid };
      });
  }, [data]);

  const showToast = (message: string) => setToast(message);

  const openNewExpense = (categoryId?: string) => {
    if (!data || !selectedMonth) return;
    setEditingExpenseId(null);
    setExpenseDraft({
      date: `${selectedMonth}-01`,
      categoryId: categoryId ?? data.categories[0]?.id ?? "",
      description: "",
      amount: "",
      paid: false,
      method: "Bank transfer",
    });
  };

  const openEditExpense = (expense: Expense) => {
    setEditingExpenseId(expense.id);
    setExpenseDraft({
      date: expense.date,
      categoryId: expense.categoryId,
      description: expense.description,
      amount: String(expense.amount),
      paid: expense.paid,
      method: expense.method,
    });
  };

  const saveExpense = () => {
    if (!data || !expenseDraft) return;
    const amount = Number(expenseDraft.amount);
    if (!expenseDraft.date || !expenseDraft.categoryId || !expenseDraft.description.trim() || amount <= 0) {
      showToast("Complete the date, category, item and amount.");
      return;
    }
    const expenseMonth = expenseDraft.date.slice(0, 7);
    const expense: Expense = {
      id: editingExpenseId ?? makeId(),
      date: expenseDraft.date,
      categoryId: expenseDraft.categoryId,
      description: expenseDraft.description.trim(),
      amount,
      paid: expenseDraft.paid,
      method: expenseDraft.method,
      source: editingExpenseId ? data.expenses.find((item) => item.id === editingExpenseId)?.source : undefined,
    };

    setData((current) => {
      if (!current) return current;
      const nextExpenses = editingExpenseId
        ? current.expenses.map((item) => (item.id === editingExpenseId ? expense : item))
        : [expense, ...current.expenses];
      const nextBudgets = current.budgets[expenseMonth]
        ? current.budgets
        : {
            ...current.budgets,
            [expenseMonth]: {
              income: 0,
              expectedIncome: 0,
              allocations: Object.fromEntries(current.categories.map((category) => [category.id, 0])),
            },
          };
      return { ...current, expenses: nextExpenses, budgets: nextBudgets };
    });
    setSelectedMonth(expenseMonth);
    setExpenseDraft(null);
    showToast(editingExpenseId ? "Expense updated." : "Expense added.");
  };

  const togglePaid = (expenseId: string) => {
    setData((current) =>
      current
        ? {
            ...current,
            expenses: current.expenses.map((expense) =>
              expense.id === expenseId ? { ...expense, paid: !expense.paid } : expense,
            ),
          }
        : current,
    );
  };

  const confirmDelete = () => {
    if (!deleteExpense) return;
    setData((current) =>
      current
        ? { ...current, expenses: current.expenses.filter((expense) => expense.id !== deleteExpense.id) }
        : current,
    );
    setDeleteExpense(null);
    showToast("Expense deleted.");
  };

  const createMonth = () => {
    if (!data || !monthDraft) return;
    if (data.budgets[monthDraft]) {
      showToast("That month already exists.");
      return;
    }
    const currentPlan = data.budgets[selectedMonth];
    const allocations = Object.fromEntries(
      data.categories.map((category) => [
        category.id,
        copyCurrentPlan ? currentPlan?.allocations[category.id] ?? 0 : 0,
      ]),
    );
    setData({
      ...data,
      budgets: {
        ...data.budgets,
        [monthDraft]: { income: 0, expectedIncome: 0, allocations },
      },
    });
    setSelectedMonth(monthDraft);
    setView("budget");
    setMonthDraft(null);
    showToast("Month created.");
  };

  const copyPreviousBudget = () => {
    if (!data || !budgetDraft) return;
    const earlier = Object.keys(data.budgets)
      .filter((month) => month < selectedMonth)
      .sort()
      .at(-1);
    if (!earlier) {
      showToast("No earlier budget is available.");
      return;
    }
    const previous = data.budgets[earlier];
    setBudgetDraft({
      ...budgetDraft,
      allocations: Object.fromEntries(
        data.categories.map((category) => [category.id, String(previous.allocations[category.id] ?? 0)]),
      ),
    });
    showToast(`Copied ${formatMonth(earlier)} plan.`);
  };

  const saveBudget = () => {
    if (!data || !budgetDraft || !selectedMonth) return;
    const current = data.budgets[selectedMonth];
    const allocations = Object.fromEntries(
      data.categories.map((category) => [category.id, Math.max(0, Number(budgetDraft.allocations[category.id]) || 0)]),
    );
    setData({
      ...data,
      budgets: {
        ...data.budgets,
        [selectedMonth]: {
          income: Math.max(0, Number(budgetDraft.income) || 0),
          expectedIncome: current?.expectedIncome ?? 0,
          allocations,
        },
      },
    });
    showToast("Budget saved.");
  };

  const exportData = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `budget-desk-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("JSON exported.");
  };

  const importData = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text()) as unknown;
      if (!isValidData(imported)) throw new Error("Invalid file");
      setData(imported);
      setSelectedMonth(sortMonths(Object.keys(imported.budgets))[0] ?? "");
      showToast("JSON imported.");
    } catch {
      showToast("That JSON file is not valid.");
    }
  };

  const resetData = async () => {
    try {
      const seed = await loadSeed();
      window.localStorage.removeItem(STORAGE_KEY);
      setData(seed);
      setSelectedMonth(sortMonths(Object.keys(seed.budgets))[0] ?? "");
      setView("overview");
      setShowReset(false);
      showToast("Mock data restored.");
    } catch {
      showToast("Mock data could not be restored.");
    }
  };

  if (!data || !selectedMonth || !monthBudget) {
    return (
      <main className="loading-screen">
        <div className="loading-mark"><WalletCards size={24} /></div>
        <p>Loading Budget Desk</p>
      </main>
    );
  }

  const budgetDraftTotal = Object.values(budgetDraft?.allocations ?? {}).reduce(
    (sum, value) => sum + (Number(value) || 0),
    0,
  );
  const budgetDraftIncome = Number(budgetDraft?.income) || 0;
  const unallocatedDraft = budgetDraftIncome - budgetDraftTotal;
  const maxTrendIncome = Math.max(...recentMonths.map((month) => month.income), 1);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><WalletCards size={20} /></span>
          <span><strong>Budget Desk</strong><small>Personal finance</small></span>
        </div>

        <nav className="primary-nav" aria-label="Primary navigation">
          <button className={view === "overview" ? "active" : ""} onClick={() => setView("overview")}>
            <LayoutDashboard size={18} /><span>Overview</span>
          </button>
          <button className={view === "expenses" ? "active" : ""} onClick={() => setView("expenses")}>
            <ReceiptText size={18} /><span>Expenses</span><b>{monthExpenses.length}</b>
          </button>
          <button className={view === "budget" ? "active" : ""} onClick={() => setView("budget")}>
            <SlidersHorizontal size={18} /><span>Budget plan</span>
          </button>
        </nav>

        <div className="sidebar-tools">
          <span className="nav-label">Data</span>
          <button type="button" onClick={exportData}><ArrowDownToLine size={17} /><span>Export JSON</span></button>
          <button type="button" onClick={() => importInputRef.current?.click()}><ArrowUpFromLine size={17} /><span>Import JSON</span></button>
          <button type="button" onClick={() => setShowReset(true)}><RotateCcw size={17} /><span>Restore mock data</span></button>
          <input ref={importInputRef} type="file" accept="application/json,.json" hidden onChange={importData} />
        </div>

        <div className="sidebar-status">
          <span className="status-dot" />
          <span><strong>Saved locally</strong><small>{data.expenses.length} expense records</small></span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand"><WalletCards size={19} /><strong>Budget Desk</strong></div>
          <div className="month-control">
            <label htmlFor="month-select">Reporting month</label>
            <div className="select-wrap">
              <select id="month-select" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value)}>
                {months.map((month) => <option key={month} value={month}>{formatMonth(month)}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </div>
          </div>
          <div className="topbar-actions">
            <button
              className="button secondary-button compact-button"
              type="button"
              onClick={() => setMonthDraft(nextMonth(selectedMonth))}
              aria-label="Create new month"
              title="New month"
            >
              <CalendarPlus size={17} /><span>New month</span>
            </button>
            <button className="button primary-button compact-button" type="button" onClick={() => openNewExpense()} aria-label="Add expense" title="Add expense">
              <Plus size={17} /><span>Add expense</span>
            </button>
          </div>
        </header>

        <div className="mobile-nav" role="navigation" aria-label="Mobile navigation">
          <button className={view === "overview" ? "active" : ""} onClick={() => setView("overview")}><LayoutDashboard size={17} />Overview</button>
          <button className={view === "expenses" ? "active" : ""} onClick={() => setView("expenses")}><ReceiptText size={17} />Expenses</button>
          <button className={view === "budget" ? "active" : ""} onClick={() => setView("budget")}><SlidersHorizontal size={17} />Budget</button>
        </div>

        <div className="content">
          {view === "overview" ? (
            <>
              <section className="page-heading">
                <div>
                  <p className="eyebrow">{formatMonth(selectedMonth)}</p>
                  <h1>Monthly overview</h1>
                </div>
                <span className={`health-badge ${totals.cashBalance < 0 ? "danger" : "healthy"}`}>
                  {totals.cashBalance < 0 ? <CircleAlert size={15} /> : <Check size={15} />}
                  {totals.cashBalance < 0 ? "Overdrawn" : "On balance"}
                </span>
              </section>

              <section className="metric-grid" aria-label="Monthly totals">
                <article className="metric-card">
                  <span className="metric-icon income"><CircleDollarSign size={18} /></span>
                  <div><p>Available income</p><strong>{formatCurrency(totals.income, data.currency)}</strong></div>
                </article>
                <article className="metric-card">
                  <span className="metric-icon spent"><ReceiptText size={18} /></span>
                  <div><p>Paid spending</p><strong>{formatCurrency(totals.paid, data.currency)}</strong></div>
                </article>
                <article className={`metric-card ${totals.cashBalance < 0 ? "metric-danger" : ""}`}>
                  <span className="metric-icon balance"><WalletCards size={18} /></span>
                  <div><p>Cash balance</p><strong>{formatCurrency(totals.cashBalance, data.currency)}</strong></div>
                </article>
                <article className="metric-card">
                  <span className="metric-icon pending"><CircleAlert size={18} /></span>
                  <div><p>Pending</p><strong>{formatCurrency(totals.pending, data.currency)}</strong></div>
                </article>
              </section>

              <div className="overview-grid">
                <section className="workspace-panel balance-panel">
                  <div className="section-heading">
                    <div><h2>Category balances</h2><p>Paid items reduce their matching category.</p></div>
                    <button className="text-button" type="button" onClick={() => setView("budget")}>Edit budget</button>
                  </div>
                  <div className="category-list">
                    {categoryMetrics.map((category) => (
                      <div className="category-row" key={category.id}>
                        <span className="category-swatch" style={{ backgroundColor: category.color }} />
                        <div className="category-main">
                          <div className="category-title">
                            <strong>{category.name}</strong>
                            <span className={category.remaining < 0 ? "negative" : ""}>
                              {formatCurrency(category.remaining, data.currency)} left
                            </span>
                          </div>
                          <div className="progress-track" aria-label={`${category.name} ${Math.round(category.used)} percent used`}>
                            <span
                              className={category.remaining < 0 ? "over" : ""}
                              style={{ width: `${Math.min(Math.max(category.used, 0), 100)}%`, backgroundColor: category.remaining < 0 ? undefined : category.color }}
                            />
                          </div>
                          <div className="category-meta">
                            <span>{formatCurrency(category.paid, data.currency)} paid</span>
                            <span>{formatCurrency(category.budget, data.currency)} budget</span>
                            {category.pending > 0 ? <span>{formatCurrency(category.pending, data.currency)} pending</span> : null}
                          </div>
                        </div>
                        <button
                          className="icon-button add-row-button"
                          type="button"
                          onClick={() => openNewExpense(category.id)}
                          aria-label={`Add ${category.name} expense`}
                          title={`Add ${category.name} expense`}
                        ><Plus size={17} /></button>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="workspace-panel trend-panel">
                  <div className="section-heading"><div><h2>Six-month trend</h2><p>Income compared with paid spending.</p></div></div>
                  <div className="trend-chart" aria-label="Six month income and spending chart">
                    {recentMonths.map((month) => (
                      <div className="trend-column" key={month.month}>
                        <div className="trend-bars">
                          <span className="income-bar" style={{ height: `${(month.income / maxTrendIncome) * 100}%` }} title={`Income ${formatCurrency(month.income, data.currency)}`} />
                          <span className="expense-bar" style={{ height: `${(month.paid / maxTrendIncome) * 100}%` }} title={`Paid ${formatCurrency(month.paid, data.currency)}`} />
                        </div>
                        <small>{formatShortMonth(month.month)}</small>
                      </div>
                    ))}
                  </div>
                  <div className="chart-legend"><span><i className="income-key" />Income</span><span><i className="expense-key" />Paid spending</span></div>
                  <div className="plan-summary">
                    <span>Budgeted</span><strong>{formatCurrency(totals.planned, data.currency)}</strong>
                    <span>Unallocated</span><strong className={totals.income - totals.planned < 0 ? "negative" : ""}>{formatCurrency(totals.income - totals.planned, data.currency)}</strong>
                  </div>
                </section>
              </div>

              <section className="workspace-panel recent-panel">
                <div className="section-heading">
                  <div><h2>Recent expenses</h2><p>{monthExpenses.length} entries this month.</p></div>
                  <button className="text-button" type="button" onClick={() => setView("expenses")}>View all</button>
                </div>
                <div className="recent-list">
                  {monthExpenses.slice(0, 6).map((expense) => {
                    const category = data.categories.find((item) => item.id === expense.categoryId);
                    return (
                      <button className="recent-row" key={expense.id} type="button" onClick={() => openEditExpense(expense)}>
                        <span className="recent-date">{formatDate(expense.date)}</span>
                        <span className="recent-swatch" style={{ backgroundColor: category?.color ?? "#647169" }} />
                        <span className="recent-copy"><strong>{expense.description}</strong><small>{category?.name ?? "Uncategorised"}</small></span>
                        <span className={`status-pill ${expense.paid ? "paid" : "pending"}`}>{expense.paid ? "Paid" : "Pending"}</span>
                        <strong className="recent-amount">{formatCurrency(expense.amount, data.currency)}</strong>
                      </button>
                    );
                  })}
                  {monthExpenses.length === 0 ? <div className="empty-state"><ReceiptText size={26} /><p>No expenses in this month.</p><button className="button primary-button" onClick={() => openNewExpense()}>Add expense</button></div> : null}
                </div>
              </section>
            </>
          ) : null}

          {view === "expenses" ? (
            <>
              <section className="page-heading">
                <div><p className="eyebrow">{formatMonth(selectedMonth)}</p><h1>Expense ledger</h1></div>
                <span className="page-total">
                  <span>
                    <small>Paid</small>
                    <strong>{formatCurrency(totals.paid, data.currency)}</strong>
                  </span>
                  <span>
                    <small>Pending</small>
                    <strong>{formatCurrency(totals.pending, data.currency)}</strong>
                  </span>
                </span>
              </section>

              <section className="ledger-toolbar">
                <label className="search-field">
                  <Search size={17} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search items or methods" aria-label="Search expenses" />
                </label>
                <div className="segmented-control" aria-label="Expense status filter">
                  {(["all", "paid", "pending"] as ExpenseStatus[]).map((status) => (
                    <button key={status} className={statusFilter === status ? "active" : ""} onClick={() => setStatusFilter(status)} type="button">
                      {status[0].toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>
                <div className="select-wrap category-filter">
                  <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter by category">
                    <option value="all">All categories</option>
                    {data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                  <ChevronDown size={15} />
                </div>
              </section>

              <section className="ledger-table-wrap">
                <table className="ledger-table">
                  <thead><tr><th className="paid-column">Paid</th><th>Date</th><th>Item</th><th>Category</th><th>Method</th><th className="amount-column">Amount</th><th className="actions-column"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {filteredExpenses.map((expense) => {
                      const category = data.categories.find((item) => item.id === expense.categoryId);
                      return (
                        <tr key={expense.id} className={expense.paid ? "paid-row" : "pending-row"}>
                          <td data-label="Paid">
                            <label className="table-check" title={expense.paid ? "Mark pending" : "Mark paid"}>
                              <input type="checkbox" checked={expense.paid} onChange={() => togglePaid(expense.id)} aria-label={`${expense.paid ? "Mark pending" : "Mark paid"}: ${expense.description}`} />
                              <span><Check size={14} /></span>
                            </label>
                          </td>
                          <td data-label="Date">{formatDate(expense.date)}</td>
                          <td data-label="Item"><strong>{expense.description}</strong>{expense.source ? <small>{expense.source}</small> : null}</td>
                          <td data-label="Category"><span className="category-tag"><i style={{ backgroundColor: category?.color ?? "#647169" }} />{category?.name ?? "Unknown"}</span></td>
                          <td data-label="Method">{expense.method}</td>
                          <td data-label="Amount" className="amount-cell">{formatCurrency(expense.amount, data.currency)}</td>
                          <td className="row-actions">
                            <button className="icon-button" type="button" onClick={() => openEditExpense(expense)} aria-label={`Edit ${expense.description}`} title="Edit"><Pencil size={16} /></button>
                            <button className="icon-button danger-button" type="button" onClick={() => setDeleteExpense(expense)} aria-label={`Delete ${expense.description}`} title="Delete"><Trash2 size={16} /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredExpenses.length === 0 ? <div className="empty-state"><Search size={25} /><p>No expenses match these filters.</p><button className="text-button" onClick={() => { setSearch(""); setStatusFilter("all"); setCategoryFilter("all"); }}>Clear filters</button></div> : null}
              </section>
            </>
          ) : null}

          {view === "budget" && budgetDraft ? (
            <>
              <section className="page-heading budget-page-heading">
                <div><p className="eyebrow">{formatMonth(selectedMonth)}</p><h1>Budget plan</h1></div>
                <div className="heading-actions">
                  <button className="button secondary-button" type="button" onClick={copyPreviousBudget}><Copy size={16} />Copy previous</button>
                  <button className="button primary-button" type="button" onClick={saveBudget}><Save size={16} />Save budget</button>
                </div>
              </section>

              <section className="budget-summary-band">
                <label className="income-input">
                  <span>Available income</span>
                  <div><small>NGN</small><input type="number" min="0" step="1000" value={budgetDraft.income} onChange={(event) => setBudgetDraft({ ...budgetDraft, income: event.target.value })} /></div>
                </label>
                <div><span>Planned</span><strong>{formatCurrency(budgetDraftTotal, data.currency)}</strong></div>
                <div><span>{unallocatedDraft >= 0 ? "Unallocated" : "Overallocated"}</span><strong className={unallocatedDraft < 0 ? "negative" : ""}>{formatCurrency(unallocatedDraft, data.currency)}</strong></div>
              </section>

              <section className="budget-editor">
                <div className="budget-editor-header"><span>Category</span><span>Current spending</span><span>Allocation</span><span>Share</span></div>
                {categoryMetrics.map((category) => {
                  const allocationValue = Number(budgetDraft.allocations[category.id]) || 0;
                  const share = budgetDraftIncome > 0 ? (allocationValue / budgetDraftIncome) * 100 : 0;
                  return (
                    <div className="budget-editor-row" key={category.id}>
                      <div className="budget-category"><span className="category-swatch" style={{ backgroundColor: category.color }} /><span><strong>{category.name}</strong><small>{category.description}</small></span></div>
                      <div className="budget-spent"><small>Paid</small><strong>{formatCurrency(category.paid, data.currency)}</strong></div>
                      <label className="money-input"><small>NGN</small><input type="number" min="0" step="500" value={budgetDraft.allocations[category.id] ?? ""} onChange={(event) => setBudgetDraft({ ...budgetDraft, allocations: { ...budgetDraft.allocations, [category.id]: event.target.value } })} aria-label={`${category.name} allocation`} /></label>
                      <div className="share-cell"><strong>{Math.round(share)}%</strong><span className="share-track"><i style={{ width: `${Math.min(Math.max(share, 0), 100)}%`, backgroundColor: category.color }} /></span></div>
                    </div>
                  );
                })}
              </section>
            </>
          ) : null}
        </div>
      </main>

      {expenseDraft ? (
        <Modal
          title={editingExpenseId ? "Edit expense" : "Add expense"}
          description={editingExpenseId ? "Update this ledger item." : formatMonth(expenseDraft.date.slice(0, 7))}
          onClose={() => setExpenseDraft(null)}
          footer={<><button className="button secondary-button" type="button" onClick={() => setExpenseDraft(null)}>Cancel</button><button className="button primary-button" type="button" onClick={saveExpense}>{editingExpenseId ? "Save changes" : "Add expense"}</button></>}
        >
          <div className="form-grid">
            <label className="form-field full-field"><span>Item</span><input autoFocus value={expenseDraft.description} onChange={(event) => setExpenseDraft({ ...expenseDraft, description: event.target.value })} placeholder="e.g. Groceries" /></label>
            <label className="form-field"><span>Amount</span><div className="amount-input"><small>NGN</small><input type="number" min="0" step="100" value={expenseDraft.amount} onChange={(event) => setExpenseDraft({ ...expenseDraft, amount: event.target.value })} placeholder="0" /></div></label>
            <label className="form-field"><span>Date</span><input type="date" value={expenseDraft.date} onChange={(event) => setExpenseDraft({ ...expenseDraft, date: event.target.value })} /></label>
            <label className="form-field full-field"><span>Category</span><select value={expenseDraft.categoryId} onChange={(event) => setExpenseDraft({ ...expenseDraft, categoryId: event.target.value })}>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label className="form-field full-field"><span>Payment method</span><select value={expenseDraft.method} onChange={(event) => setExpenseDraft({ ...expenseDraft, method: event.target.value })}>{METHODS.filter((method) => method !== "Imported" || editingExpenseId).map((method) => <option key={method}>{method}</option>)}</select></label>
            <label className="paid-toggle full-field"><input type="checkbox" checked={expenseDraft.paid} onChange={(event) => setExpenseDraft({ ...expenseDraft, paid: event.target.checked })} /><span className="toggle-ui"><i /></span><span><strong>Paid</strong><small>Deduct this amount from its category balance.</small></span></label>
          </div>
        </Modal>
      ) : null}

      {deleteExpense ? (
        <Modal
          title="Delete expense?"
          description={deleteExpense.description}
          width="narrow"
          onClose={() => setDeleteExpense(null)}
          footer={<><button className="button secondary-button" type="button" onClick={() => setDeleteExpense(null)}>Cancel</button><button className="button destructive-button" type="button" onClick={confirmDelete}><Trash2 size={16} />Delete</button></>}
        >
          <div className="confirm-message"><span><CircleAlert size={20} /></span><p>This removes {formatCurrency(deleteExpense.amount, data.currency)} from the ledger and recalculates the month.</p></div>
        </Modal>
      ) : null}

      {monthDraft ? (
        <Modal
          title="Create month"
          description="Start a new monthly budget."
          width="narrow"
          onClose={() => setMonthDraft(null)}
          footer={<><button className="button secondary-button" type="button" onClick={() => setMonthDraft(null)}>Cancel</button><button className="button primary-button" type="button" onClick={createMonth}>Create month</button></>}
        >
          <div className="form-grid">
            <label className="form-field full-field"><span>Month</span><input type="month" value={monthDraft} onChange={(event) => setMonthDraft(event.target.value)} /></label>
            <label className="paid-toggle full-field"><input type="checkbox" checked={copyCurrentPlan} onChange={(event) => setCopyCurrentPlan(event.target.checked)} /><span className="toggle-ui"><i /></span><span><strong>Copy current allocations</strong><small>Income starts at zero.</small></span></label>
          </div>
        </Modal>
      ) : null}

      {showReset ? (
        <Modal
          title="Restore mock data?"
          description="This replaces your local changes."
          width="narrow"
          onClose={() => setShowReset(false)}
          footer={<><button className="button secondary-button" type="button" onClick={() => setShowReset(false)}>Cancel</button><button className="button destructive-button" type="button" onClick={resetData}><RotateCcw size={16} />Restore</button></>}
        >
          <div className="confirm-message"><span><CircleAlert size={20} /></span><p>Export a JSON backup first if you want to keep your current records.</p></div>
        </Modal>
      ) : null}

      {toast ? <div className="toast" role="status"><Check size={16} />{toast}</div> : null}
    </div>
  );
}
