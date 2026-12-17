"use strict";

/* =========================================================
   Mis Finanzas — datos, monedas y utilidades
   Todo se guarda en localStorage (solo en este dispositivo).
   ========================================================= */

const STORAGE_KEY = "mis-finanzas:v1";
const PALETTE = ["#0f766e", "#2563eb", "#d97706", "#db2777", "#7c3aed", "#059669", "#dc2626", "#0891b2", "#65a30d", "#ea580c", "#4f46e5", "#be185d"];

// Monedas del continente americano + euro
const CURRENCIES = [
  ["USD", "Dólar estadounidense"],
  ["CAD", "Dólar canadiense"],
  ["MXN", "Peso mexicano"],
  ["GTQ", "Quetzal guatemalteco"],
  ["BZD", "Dólar beliceño"],
  ["HNL", "Lempira hondureño"],
  ["NIO", "Córdoba nicaragüense"],
  ["CRC", "Colón costarricense"],
  ["PAB", "Balboa panameño"],
  ["CUP", "Peso cubano"],
  ["DOP", "Peso dominicano"],
  ["HTG", "Gourde haitiano"],
  ["JMD", "Dólar jamaiquino"],
  ["BSD", "Dólar bahameño"],
  ["BBD", "Dólar de Barbados"],
  ["TTD", "Dólar de Trinidad y Tobago"],
  ["XCD", "Dólar del Caribe Oriental"],
  ["AWG", "Florín arubeño"],
  ["COP", "Peso colombiano"],
  ["VES", "Bolívar venezolano"],
  ["GYD", "Dólar guyanés"],
  ["SRD", "Dólar surinamés"],
  ["BRL", "Real brasileño"],
  ["PEN", "Sol peruano"],
  ["BOB", "Boliviano"],
  ["PYG", "Guaraní paraguayo"],
  ["UYU", "Peso uruguayo"],
  ["ARS", "Peso argentino"],
  ["CLP", "Peso chileno"],
  ["EUR", "Euro"],
];
const CURRENCY_NAME = Object.fromEntries(CURRENCIES);

const FREQ_LABEL = { monthly: "Cada mes", weekly: "Cada semana", yearly: "Cada año" };
const BANK_TYPES = { debito: "Débito", nomina: "Nómina", ahorro: "Ahorro", efectivo: "Efectivo", inversion: "Inversión", otra: "Otra" };
const CARD_NETWORKS = ["Visa", "Mastercard", "American Express", "Otra"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Plantillas rápidas para "Nuevo pago": icono, nombre y categorías preferidas (se usa la primera que exista)
const PAYMENT_TEMPLATES = [
  ["🚗", "Pago del carro", ["creditos", "transporte"]],
  ["🏠", "Alquiler", ["casa"]],
  ["🏡", "Hipoteca", ["casa", "creditos"]],
  ["💡", "Luz", ["servicios"]],
  ["💧", "Agua", ["servicios"]],
  ["🔥", "Gas", ["servicios"]],
  ["🌐", "Internet", ["servicios"]],
  ["📱", "Teléfono", ["servicios"]],
  ["🛡️", "Seguro", ["otros-g"]],
  ["🎓", "Colegiatura", ["educacion"]],
  ["💳", "Préstamo", ["creditos"]],
  ["🏋️", "Gimnasio", ["salud", "ocio"]],
  ["📺", "Streaming", ["suscripciones"]],
];

const DEFAULT_CATEGORIES = {
  expense: [
    ["comida", "Comida", "🍔"],
    ["super", "Supermercado", "🛒"],
    ["casa", "Vivienda", "🏠"],
    ["servicios", "Servicios", "💡"],
    ["transporte", "Transporte", "🚗"],
    ["salud", "Salud", "💊"],
    ["ocio", "Ocio", "🎬"],
    ["ropa", "Ropa", "👕"],
    ["educacion", "Educación", "📚"],
    ["suscripciones", "Suscripciones", "📱"],
    ["creditos", "Créditos y préstamos", "🏦"],
    ["otros-g", "Otros", "📦"],
  ],
  income: [
    ["sueldo", "Sueldo", "💼"],
    ["extra", "Trabajos extra", "🧾"],
    ["regalos", "Regalos", "🎁"],
    ["inversion", "Inversiones", "📈"],
    ["otros-i", "Otros", "💰"],
  ],
};

function defaultState() {
  const categories = {};
  for (const type of ["expense", "income"]) {
    categories[type] = DEFAULT_CATEGORIES[type].map(([id, name, icon], i) => ({ id, name, icon, color: PALETTE[i % PALETTE.length] }));
  }
  return {
    version: 2,
    transactions: [],
    recurring: [],
    accounts: [],   // cuentas de banco y tarjetas de crédito
    transfers: [],  // transferencias entre cuentas y pagos de tarjeta
    goals: [],      // metas de ahorro
    categories,
    budgets: {},
    settings: { currency: "USD", rates: {}, monthlyLimit: 0, limitCurrency: "", notify: false, notified: {} },
  };
}

/* ---------- Estado ---------- */
let state; // se carga al iniciar (main.js)

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalize(JSON.parse(raw)) : defaultState();
  } catch {
    return defaultState();
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// Limpia y valida datos (de localStorage o de un respaldo). También migra datos de versiones anteriores.
function normalize(data) {
  const base = defaultState();
  if (!data || typeof data !== "object") return base;
  const arr = (x) => (Array.isArray(x) ? x : []);
  const isType = (t) => t === "income" || t === "expense";
  const num = (x) => (Number.isFinite(Number(x)) ? round2(Number(x)) : 0);
  const str = (x, n) => String(x ?? "").trim().slice(0, n);
  const day = (x, def) => Math.min(31, Math.max(1, parseInt(x, 10) || def));
  const color = (x, i) => (/^#[0-9a-f]{6}$/i.test(x) ? x : PALETTE[i % PALETTE.length]);

  const settings = { ...base.settings, ...(data.settings || {}) };
  if (!CURRENCY_NAME[settings.currency]) settings.currency = "USD";
  const rates = {};
  for (const [k, v] of Object.entries(settings.rates || {})) if (CURRENCY_NAME[k] && Number(v) > 0) rates[k] = Number(v);
  settings.rates = rates;
  settings.monthlyLimit = Math.max(0, num(settings.monthlyLimit));
  // "" = la moneda principal (datos viejos no tienen este campo)
  if (!CURRENCY_NAME[settings.limitCurrency]) settings.limitCurrency = "";
  settings.notify = !!settings.notify;
  settings.notified = settings.notified && typeof settings.notified === "object" ? settings.notified : {};
  const cur = (c) => (CURRENCY_NAME[c] ? c : settings.currency);

  const accounts = arr(data.accounts)
    .filter((a) => a && a.id && (a.kind === "bank" || a.kind === "card"))
    .map((a, i) => ({
      id: String(a.id),
      kind: a.kind,
      name: str(a.name, 40) || (a.kind === "card" ? "Tarjeta" : "Cuenta"),
      currency: cur(a.currency),
      color: color(a.color, i),
      initial: num(a.initial), // cuenta: saldo inicial · tarjeta: deuda inicial
      subtype: BANK_TYPES[a.subtype] ? a.subtype : "debito",
      network: CARD_NETWORKS.includes(a.network) ? a.network : "Visa",
      limit: Math.max(0, num(a.limit)),
      cutDay: day(a.cutDay, 15),
      payDay: day(a.payDay, 5),
      alarm: a.alarm !== false,
      alarmDays: Number.isFinite(parseInt(a.alarmDays, 10)) ? Math.min(15, Math.max(0, parseInt(a.alarmDays, 10))) : 3,
      createdAt: DATE_RE.test(a.createdAt) ? a.createdAt : "", // desde cuándo la app conoce sus movimientos
    }));
  const accIds = new Set(accounts.map((a) => a.id));
  const acc = (id) => (accIds.has(String(id)) ? String(id) : "");

  return {
    version: 2,
    transactions: arr(data.transactions)
      .filter((t) => t && t.id && isType(t.type) && Number(t.amount) > 0 && DATE_RE.test(t.date))
      .map((t) => ({
        id: String(t.id), type: t.type, amount: num(t.amount), category: String(t.category), date: t.date,
        note: str(t.note, 80), account: acc(t.account), ...(t.recurringId ? { recurringId: String(t.recurringId) } : {}),
      })),
    recurring: arr(data.recurring)
      .filter((r) => r && r.id && isType(r.type) && Number(r.amount) > 0 && FREQ_LABEL[r.freq] && DATE_RE.test(r.nextDate))
      .map((r) => ({
        id: String(r.id), type: r.type, amount: num(r.amount), category: String(r.category), note: str(r.note, 80), account: acc(r.account),
        freq: r.freq, day: day(r.day, parseDate(r.nextDate).getDate()), nextDate: r.nextDate, paused: !!r.paused,
        icon: str(r.icon, 4),
        // "auto": se registra solo en su fecha · "manual": te avisa y tú lo marcas como pagado
        mode: r.mode === "manual" ? "manual" : "auto",
        alarm: r.alarm !== false,
        alarmDays: Number.isFinite(parseInt(r.alarmDays, 10)) ? Math.min(30, Math.max(0, parseInt(r.alarmDays, 10))) : 3,
        total: Math.max(0, parseInt(r.total, 10) || 0),      // número de pagos (0 = sin fin)
        paidCount: Math.max(0, parseInt(r.paidCount, 10) || 0),
        done: !!r.done,
      })),
    accounts,
    transfers: arr(data.transfers)
      .filter((x) => x && x.id && accIds.has(String(x.from)) && accIds.has(String(x.to)) && x.from !== x.to && Number(x.amount) > 0 && DATE_RE.test(x.date))
      .map((x) => ({
        id: String(x.id), from: String(x.from), to: String(x.to), amount: num(x.amount),
        amountTo: Number(x.amountTo) > 0 ? num(x.amountTo) : num(x.amount), date: x.date, note: str(x.note, 80),
      })),
    goals: arr(data.goals)
      .filter((g) => g && g.id && Number(g.target) > 0)
      .map((g, i) => ({
        id: String(g.id), name: str(g.name, 40) || "Meta", icon: str(g.icon, 4) || "🎯", target: num(g.target), currency: cur(g.currency),
        deadline: DATE_RE.test(g.deadline) ? g.deadline : "", color: color(g.color, i),
        history: arr(g.history).filter((h) => h && h.id && Number.isFinite(Number(h.amount)) && DATE_RE.test(h.date))
          .map((h) => ({ id: String(h.id), date: h.date, amount: num(h.amount) })),
      })),
    categories: {
      expense: withCreditCategory(arr(data.categories?.expense).length ? data.categories.expense : base.categories.expense),
      income: arr(data.categories?.income).length ? data.categories.income : base.categories.income,
    },
    budgets: data.budgets && typeof data.budgets === "object" ? data.budgets : {},
    settings,
  };
}

// Datos de versiones anteriores: agrega "Créditos y préstamos" (para el pago del carro, hipoteca…) si no existe
function withCreditCategory(list) {
  if (list.some((c) => c.id === "creditos")) return list;
  const out = [...list];
  const at = out.findIndex((c) => c.id === "otros-g");
  out.splice(at < 0 ? out.length : at, 0, { id: "creditos", name: "Créditos y préstamos", icon: "🏦", color: "#4f46e5" });
  return out;
}

/* ---------- Utilidades ---------- */
const $ = (sel) => document.querySelector(sel);
const round2 = (n) => Math.round(n * 100) / 100;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const LOCALE = (navigator.language || "").toLowerCase().startsWith("es") ? navigator.language : "es-419";

function pad(n) { return String(n).padStart(2, "0"); }
function dateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function todayStr() { return dateStr(new Date()); }
function monthKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function parseDate(str) { const [y, m, d] = str.split("-").map(Number); return new Date(y, m - 1, d || 1); }
function shiftMonth(key, delta) { const d = parseDate(key + "-01"); d.setMonth(d.getMonth() + delta); return monthKey(d); }
function daysInMonth(y, m0) { return new Date(y, m0 + 1, 0).getDate(); }
function addDays(str, n) { const d = parseDate(str); d.setDate(d.getDate() + n); return dateStr(d); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 864e5); }

function shortDate(str) {
  return parseDate(str).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
}
function longDate(str) {
  return parseDate(str).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Aviso breve abajo. `action` opcional: { label: "Deshacer", fn }
function toast(msg, action) {
  const el = $("#toast");
  const btn = $("#toastAction");
  $("#toastMsg").textContent = msg;
  btn.hidden = !action;
  btn.textContent = action ? action.label : "";
  btn.onclick = action ? () => { el.classList.remove("show"); action.fn(); } : null;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), action ? 6000 : 2400);
}

/* ---------- Monedas ---------- */
const mainCurrency = () => state.settings.currency;

function money(n, currency = mainCurrency()) {
  try {
    return new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${Number(n).toFixed(2)}`;
  }
}

function currencyOptions(selected) {
  return CURRENCIES.map(([code, name]) => `<option value="${code}" ${code === selected ? "selected" : ""}>${code} · ${name}</option>`).join("");
}

// Cuántas unidades de la moneda principal vale 1 unidad de `cur` (tipo de cambio manual, en Ajustes)
function rateOf(cur) {
  return cur === mainCurrency() ? 1 : state.settings.rates[cur] || null;
}

// Convierte a la moneda principal. Si falta el tipo de cambio se usa 1 y se avisa en las alertas.
function toMain(amount, cur) {
  return amount * (rateOf(cur) || 1);
}

// Moneda del límite de gasto mensual y el límite convertido a la moneda principal
const limitCurrency = () => state.settings.limitCurrency || mainCurrency();
const limitInMain = () => toMain(state.settings.monthlyLimit, limitCurrency());
// Monto en moneda principal mostrado en la moneda del límite
const moneyInLimit = (v) => money(v / (rateOf(limitCurrency()) || 1), limitCurrency());

function usedCurrencies() {
  const set = new Set();
  if (state.settings.monthlyLimit) set.add(limitCurrency());
  for (const a of state.accounts) set.add(a.currency);
  for (const g of state.goals) set.add(g.currency);
  set.delete(mainCurrency());
  return [...set];
}

function missingRates() {
  return usedCurrencies().filter((c) => !rateOf(c));
}

/* ---------- Búsquedas ---------- */
function findCategory(type, id) {
  return state.categories[type].find((c) => c.id === id) || { id, name: "Sin categoría", icon: "❔", color: "#94a3b8" };
}
function accountById(id) { return state.accounts.find((a) => a.id === id) || null; }
function accCurrency(id) { return accountById(id)?.currency || mainCurrency(); }
function txCurrency(t) { return accCurrency(t.account); }
function txMain(t) { return toMain(t.amount, txCurrency(t)); }
function accountLabel(id) {
  const a = accountById(id);
  return a ? `${a.kind === "card" ? "💳" : "🏦"} ${a.name}` : "Sin cuenta";
}

function txOfMonth(key) {
  return state.transactions.filter((t) => t.date.startsWith(key));
}

// Totales en moneda principal
function totals(list) {
  let income = 0, expense = 0;
  for (const t of list) t.type === "income" ? (income += txMain(t)) : (expense += txMain(t));
  return { income: round2(income), expense: round2(expense), balance: round2(income - expense) };
}

function sortTx(a, b) {
  return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
}
