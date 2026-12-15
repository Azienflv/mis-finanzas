"use strict";

/* =========================================================
   Lógica: recurrentes, saldos, tarjetas, metas y alertas
   ========================================================= */

/* ---------- Fechas por día del mes ---------- */
// Fecha del `day` en ese mes; si el mes es más corto, usa su último día (31 → 30 o 28).
function dayInMonth(y, m0, day) {
  return dateStr(new Date(y, m0, Math.min(day, daysInMonth(y, m0))));
}
// Primera fecha con ese día que sea >= from
function nextOnDay(day, from) {
  const d = parseDate(from);
  let c = dayInMonth(d.getFullYear(), d.getMonth(), day);
  if (c < from) {
    const n = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    c = dayInMonth(n.getFullYear(), n.getMonth(), day);
  }
  return c;
}
// Última fecha con ese día que sea <= from
function prevOnDay(day, from) {
  const d = parseDate(from);
  let c = dayInMonth(d.getFullYear(), d.getMonth(), day);
  if (c > from) {
    const p = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    c = dayInMonth(p.getFullYear(), p.getMonth(), day);
  }
  return c;
}

/* ---------- Recurrentes ---------- */
// Siguiente fecha según la frecuencia. Para "cada mes", el día 31 pasa a ser el último día en meses más cortos.
function advanceDate(r, str) {
  const d = parseDate(str);
  if (r.freq === "weekly") { d.setDate(d.getDate() + 7); return dateStr(d); }
  let y = d.getFullYear() + (r.freq === "yearly" ? 1 : 0);
  let m = d.getMonth() + (r.freq === "monthly" ? 1 : 0);
  if (m > 11) { y += 1; m -= 12; }
  return dayInMonth(y, m, r.day);
}

const isActive = (r) => !r.paused && !r.done;
const paymentsLeft = (r) => (r.total ? Math.max(0, r.total - r.paidCount) : Infinity);
const paymentName = (r) => r.note || findCategory(r.type, r.category).name;
const paymentIcon = (r) => r.icon || findCategory(r.type, r.category).icon;

// Crea el movimiento de un pago y pasa a la siguiente fecha (y cuenta la cuota)
function registerPayment(r, date) {
  const tx = {
    id: uid() + Math.random().toString(36).slice(2, 5), type: r.type, amount: r.amount, category: r.category, date,
    note: r.note, account: accountById(r.account) ? r.account : "", recurringId: r.id,
  };
  state.transactions.push(tx);
  r.nextDate = advanceDate(r, r.nextDate);
  r.paidCount += 1;
  if (r.total && r.paidCount >= r.total) r.done = true;
  return tx;
}

// Registra los pagos AUTOMÁTICOS cuya fecha ya llegó (también los atrasados).
// Los pagos "manuales" no se registran solos: esperan a que los marques como pagados.
function runRecurring() {
  const today = todayStr();
  let created = 0;
  for (const r of state.recurring) {
    if (!isActive(r) || r.mode === "manual") continue;
    let guard = 0;
    while (!r.done && r.nextDate <= today && guard++ < 600) {
      registerPayment(r, r.nextDate);
      created++;
    }
  }
  if (created) save();
  return created;
}

// Equivalente mensual en moneda principal
function monthlyEquivalent(r) {
  const amt = toMain(r.amount, accCurrency(r.account));
  return r.freq === "weekly" ? (amt * 52) / 12 : r.freq === "yearly" ? amt / 12 : amt;
}

// Próximas fechas de los pagos activos (incluye los manuales vencidos) dentro de `days` días
function upcomingPayments(days) {
  const limit = addDays(todayStr(), days);
  const out = [];
  for (const r of state.recurring) {
    if (!isActive(r)) continue;
    let d = r.nextDate, n = 0;
    while (d <= limit && n < 10 && n < paymentsLeft(r)) { out.push({ r, date: d }); d = advanceDate(r, d); n++; }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Estado de un pago para mostrarlo
function paymentStatus(r) {
  if (r.done) return { cls: "done", text: "Terminado" };
  if (r.paused) return { cls: "paused", text: "En pausa" };
  const d = daysBetween(todayStr(), r.nextDate);
  if (r.mode === "manual" && d < 0) return { cls: "late", text: `Vencido hace ${plural(-d, "día", "días")}`, days: d };
  if (d === 0) return { cls: "soon", text: "Hoy", days: d };
  if (d === 1) return { cls: "soon", text: "Mañana", days: d };
  return { cls: d <= r.alarmDays ? "soon" : "", text: `En ${plural(d, "día", "días")}`, days: d };
}

/* ---------- Cuentas y tarjetas ---------- */
// Entradas y salidas de una cuenta, en su propia moneda (opcionalmente hasta una fecha)
function accountFlows(id, until) {
  let inc = 0, exp = 0, tin = 0, tout = 0;
  for (const t of state.transactions) {
    if (t.account !== id || (until && t.date > until)) continue;
    t.type === "income" ? (inc += t.amount) : (exp += t.amount);
  }
  for (const x of state.transfers) {
    if (until && x.date > until) continue;
    if (x.from === id) tout += x.amount;
    if (x.to === id) tin += x.amountTo;
  }
  return { inc, exp, tin, tout };
}

function bankBalance(a) {
  const f = accountFlows(a.id);
  return round2(a.initial + f.inc - f.exp + f.tin - f.tout);
}

// Deuda de la tarjeta: deuda inicial + compras − devoluciones − pagos (+ retiros hacia otra cuenta)
function cardDebt(a, until) {
  const f = accountFlows(a.id, until);
  return round2(a.initial + f.exp - f.inc - f.tin + f.tout);
}

function cardInfo(a) {
  const today = todayStr();
  const debt = cardDebt(a);
  const lastCut = prevOnDay(a.cutDay, today);
  const nextCut = nextOnDay(a.cutDay, today);
  // Pagos hechos después del último corte
  let paidSinceCut = 0;
  for (const x of state.transfers) if (x.to === a.id && x.date > lastCut) paidSinceCut += x.amountTo;
  // Lo que hay que pagar del último corte. Si la tarjeta se agregó después de ese corte, la app aún no lo sabe:
  // se conocerá a partir del primer corte registrado en la app.
  const known = !a.createdAt || a.createdAt <= lastCut;
  const statement = known ? Math.max(0, round2(cardDebt(a, lastCut) - paidSinceCut)) : null;
  const dueDate = nextOnDay(a.payDay, addDays(lastCut, 1));
  const nextPay = nextOnDay(a.payDay, today);
  let periodSpent = 0;
  for (const t of state.transactions) if (t.account === a.id && t.type === "expense" && t.date > lastCut && t.date <= today) periodSpent += t.amount;
  return {
    debt,
    available: a.limit ? round2(a.limit - debt) : null,
    usage: a.limit ? Math.max(0, debt / a.limit) : null,
    lastCut, nextCut, dueDate, statement, nextPay,
    daysToPay: daysBetween(today, nextPay),
    periodSpent: round2(periodSpent),
    daysToCut: daysBetween(today, nextCut),
    daysToDue: daysBetween(today, dueDate),
  };
}

const banks = () => state.accounts.filter((a) => a.kind === "bank");
const cards = () => state.accounts.filter((a) => a.kind === "card");

function wealth() {
  let inAccounts = 0, cardDebtTotal = 0, inGoals = 0;
  for (const a of banks()) inAccounts += toMain(bankBalance(a), a.currency);
  for (const c of cards()) cardDebtTotal += toMain(Math.max(0, cardDebt(c)), c.currency);
  for (const g of state.goals) inGoals += toMain(goalSaved(g), g.currency);
  return { inAccounts: round2(inAccounts), cardDebt: round2(cardDebtTotal), inGoals: round2(inGoals) };
}

/* ---------- Metas ---------- */
function goalSaved(g) {
  return round2(g.history.reduce((s, h) => s + h.amount, 0));
}

function goalInfo(g) {
  const saved = goalSaved(g);
  const remaining = Math.max(0, round2(g.target - saved));
  const pct = Math.min(100, (saved / g.target) * 100);
  let monthly = null, daysLeft = null;
  if (g.deadline && remaining > 0) {
    daysLeft = daysBetween(todayStr(), g.deadline);
    const months = Math.max(1, Math.ceil(daysLeft / 30.44));
    monthly = daysLeft >= 0 ? round2(remaining / months) : null;
  }
  return { saved, remaining, pct, monthly, daysLeft, done: remaining <= 0 };
}

/* ---------- Control de gastos ---------- */
function expenseByCategory(key) {
  const out = {};
  for (const t of txOfMonth(key)) if (t.type === "expense") out[t.category] = (out[t.category] || 0) + txMain(t);
  return out;
}

/* ---------- Alertas ---------- */
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

function computeAlerts() {
  const out = [];
  const today = todayStr();

  for (const c of cards()) {
    const i = cardInfo(c);
    const name = escapeHtml(c.name);
    if (c.alarm) {
      if (i.daysToCut <= c.alarmDays) {
        out.push({
          level: i.daysToCut <= 1 ? "warn" : "info", icon: "✂️", notify: true, key: `cut:${c.id}:${i.nextCut}`,
          text: i.daysToCut === 0 ? `Hoy es la fecha de corte de <b>${name}</b>` : `Corte de <b>${name}</b> en ${plural(i.daysToCut, "día", "días")} (${shortDate(i.nextCut)})`,
        });
      }
      if (i.statement === null) {
        // Tarjeta recién agregada: recordatorio de la fecha de pago (sin monto)
        if (i.debt > 0 && i.daysToPay <= c.alarmDays) {
          out.push({ level: i.daysToPay <= 1 ? "danger" : "warn", icon: "💳", notify: true, key: `pay:${c.id}:${i.nextPay}`,
            text: `Fecha límite de pago de <b>${name}</b> ${i.daysToPay === 0 ? "hoy" : `en ${plural(i.daysToPay, "día", "días")} (${shortDate(i.nextPay)})`}. Revisa el monto en tu estado de cuenta.` });
        }
      } else if (i.statement > 0) {
        if (i.daysToDue < 0) {
          out.push({ level: "danger", icon: "⛔", notify: true, key: `late:${c.id}:${i.dueDate}`,
            text: `Pago vencido de <b>${name}</b>: ${money(i.statement, c.currency)} (vencía el ${shortDate(i.dueDate)})` });
        } else if (i.daysToDue <= c.alarmDays) {
          out.push({ level: i.daysToDue <= 1 ? "danger" : "warn", icon: "💳", notify: true, key: `due:${c.id}:${i.dueDate}`,
            text: `Paga ${money(i.statement, c.currency)} de <b>${name}</b> ${i.daysToDue === 0 ? "hoy (último día)" : `antes del ${shortDate(i.dueDate)}`}` });
        }
      }
    }
    if (i.usage !== null && i.usage >= 0.9) {
      out.push({ level: i.usage >= 1 ? "danger" : "warn", icon: "📛", key: `use:${c.id}`,
        text: `<b>${name}</b> está al ${Math.round(i.usage * 100)}% de su límite` });
    }
  }

  // Pagos programados (carro, renta…)
  for (const r of state.recurring) {
    if (!isActive(r) || !r.alarm) continue;
    const d = daysBetween(today, r.nextDate);
    const name = escapeHtml(paymentName(r));
    const amt = money(r.amount, accCurrency(r.account));
    const isIncome = r.type === "income";
    if (r.mode === "manual") {
      if (d < 0) {
        out.push({ level: "danger", icon: paymentIcon(r), notify: true, key: `pago:${r.id}:${r.nextDate}`, pay: r.id,
          text: `<b>${name}</b> está vencido: ${amt} (era el ${shortDate(r.nextDate)})` });
      } else if (d <= r.alarmDays) {
        out.push({ level: d <= 1 ? "danger" : "warn", icon: paymentIcon(r), notify: true, key: `pago:${r.id}:${r.nextDate}`, pay: r.id,
          text: `<b>${name}</b> (${amt}) ${isIncome ? "se cobra" : "vence"} ${d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días (${shortDate(r.nextDate)})`}` });
      }
    } else if (d >= 0 && d <= r.alarmDays) {
      out.push({ level: "info", icon: paymentIcon(r), notify: true, key: `pago:${r.id}:${r.nextDate}`,
        text: `<b>${name}</b>: ${amt} se ${isIncome ? "cobra" : "paga"} ${d === 0 ? "hoy" : d === 1 ? "mañana" : `el ${shortDate(r.nextDate)}`} (se registrará solo)` });
    }
  }

  // Presupuestos del mes actual
  const month = monthKey(new Date());
  const spent = expenseByCategory(month);
  for (const cat of state.categories.expense) {
    const limit = Number(state.budgets[cat.id]) || 0;
    if (!limit) continue;
    const s = spent[cat.id] || 0;
    if (s > limit) out.push({ level: "danger", icon: cat.icon, key: `bud:${cat.id}`, text: `Te pasaste del presupuesto de <b>${escapeHtml(cat.name)}</b> por ${money(s - limit)}` });
    else if (s >= limit * 0.8) out.push({ level: "warn", icon: cat.icon, key: `bud:${cat.id}`, text: `Llevas el ${Math.round((s / limit) * 100)}% del presupuesto de <b>${escapeHtml(cat.name)}</b>` });
  }
  const lim = state.settings.monthlyLimit;
  if (lim) {
    const total = totals(txOfMonth(month)).expense;
    if (total > lim) out.push({ level: "danger", icon: "🧮", key: "limit", text: `Superaste tu límite de gasto del mes por ${money(total - lim)}` });
    else if (total >= lim * 0.8) out.push({ level: "warn", icon: "🧮", key: "limit", text: `Llevas el ${Math.round((total / lim) * 100)}% de tu límite de gasto del mes` });
  }

  for (const g of state.goals) {
    const i = goalInfo(g);
    if (!i.done && g.deadline && i.daysLeft !== null && i.daysLeft <= 30) {
      out.push({ level: i.daysLeft < 0 ? "warn" : "info", icon: g.icon, key: `goal:${g.id}`,
        text: i.daysLeft < 0 ? `La meta <b>${escapeHtml(g.name)}</b> pasó su fecha; faltan ${money(i.remaining, g.currency)}`
          : `Faltan ${money(i.remaining, g.currency)} para <b>${escapeHtml(g.name)}</b> y quedan ${plural(i.daysLeft, "día", "días")}` });
    }
  }

  for (const c of missingRates()) {
    out.push({ level: "warn", icon: "💱", key: `rate:${c}`, action: "ajustes",
      text: `Falta el tipo de cambio de <b>${c}</b> a ${mainCurrency()}. Configúralo en Ajustes para que los totales sean correctos.` });
  }

  const order = { danger: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/* ---------- Notificaciones del navegador ---------- */
// Avisan de cortes y pagos de tarjeta. Solo pueden saltar mientras la app está abierta o al abrirla;
// para alarmas aunque la app esté cerrada, usa "Añadir al calendario".
async function notifyAlerts() {
  if (!state.settings.notify || !("Notification" in window) || Notification.permission !== "granted") return;
  const today = todayStr();
  const notified = state.settings.notified;
  let changed = false;
  for (const a of computeAlerts()) {
    if (!a.notify || notified[a.key]) continue;
    await showNotification(a.text.replace(/<[^>]+>/g, ""), a.key);
    notified[a.key] = today;
    changed = true;
  }
  // Limpia avisos de hace más de 60 días
  for (const [k, d] of Object.entries(notified)) if (daysBetween(d, today) > 60) { delete notified[k]; changed = true; }
  if (changed) save();
}

async function showNotification(body, tag) {
  const opts = { body, tag, icon: "icon.svg", badge: "icon.svg" };
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) return reg.showNotification("Mis Finanzas", opts);
    new Notification("Mis Finanzas", opts);
  } catch { /* el navegador no permite notificaciones aquí */ }
}

/* ---------- Calendario (.ics) con alarmas de corte y pago ---------- */
function icsEscape(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// Regla de repetición mensual; para días 29-31 se usa el último día disponible del mes
function monthlyRule(day) {
  return day > 28
    ? `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1`
    : `FREQ=MONTHLY;BYMONTHDAY=${day}`;
}

function icsEvent(lines, { uid, title, desc, start, rule, alarmDays }) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  lines.push("BEGIN:VEVENT", `UID:${uid}@mis-finanzas`, `DTSTAMP:${stamp}`, `DTSTART:${start.replace(/-/g, "")}T090000`, "DURATION:PT30M",
    `RRULE:${rule}`, `SUMMARY:${icsEscape(title)}`, `DESCRIPTION:${icsEscape(desc)}`);
  if (alarmDays > 0) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, `TRIGGER:-P${alarmDays}D`, "END:VALARM");
  lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(title)}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
}

function cardEvents(lines, c) {
  icsEvent(lines, { uid: `${c.id}-corte`, title: `✂️ Corte tarjeta ${c.name}`, start: nextOnDay(c.cutDay, todayStr()), rule: monthlyRule(c.cutDay), alarmDays: c.alarmDays,
    desc: `Hoy es la fecha de corte de tu tarjeta ${c.name}. Las compras desde mañana pasan al siguiente periodo.` });
  icsEvent(lines, { uid: `${c.id}-pago`, title: `💳 Pagar tarjeta ${c.name}`, start: nextOnDay(c.payDay, todayStr()), rule: monthlyRule(c.payDay), alarmDays: c.alarmDays,
    desc: `Fecha límite de pago de tu tarjeta ${c.name}. Paga a tiempo para evitar intereses.` });
}

function paymentEvent(lines, r) {
  const d = parseDate(r.nextDate);
  let rule = r.freq === "weekly" ? "FREQ=WEEKLY" : r.freq === "yearly" ? `FREQ=YEARLY;BYMONTH=${d.getMonth() + 1};BYMONTHDAY=${r.day}` : monthlyRule(r.day);
  if (r.total) rule += `;COUNT=${paymentsLeft(r)}`;
  const amt = money(r.amount, accCurrency(r.account));
  icsEvent(lines, {
    uid: `${r.id}-pago`, title: `${paymentIcon(r)} ${paymentName(r)} · ${amt}`, start: r.nextDate, rule, alarmDays: r.alarm ? r.alarmDays : 0,
    desc: `${r.type === "income" ? "Cobro" : "Pago"} de ${paymentName(r)} por ${amt}.${r.total ? ` Pago ${r.paidCount + 1} de ${r.total}.` : ""} Márcalo como pagado en Mis Finanzas.`,
  });
}

function buildIcs(fill) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mis Finanzas//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Mis Finanzas"];
  fill(lines);
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

const cardIcs = (c) => buildIcs((l) => cardEvents(l, c));
const paymentIcs = (r) => buildIcs((l) => paymentEvent(l, r));
// Todos los pagos activos y todas las tarjetas en un solo archivo
const allIcs = () => buildIcs((l) => {
  for (const r of state.recurring) if (isActive(r)) paymentEvent(l, r);
  for (const c of cards()) cardEvents(l, c);
});

/* ---------- Periodos del Resumen: día, semana, quincena, mes, año ---------- */
const PERIODS = { day: "Día", week: "Semana", fortnight: "Quincena", month: "Mes", year: "Año" };
const PREV_PERIOD = { day: "el día anterior", week: "la semana anterior", fortnight: "la quincena anterior", month: "el mes anterior", year: "el año anterior" };
const THIS_PERIOD = { day: "Hoy", week: "Esta semana", fortnight: "Esta quincena", month: "Este mes", year: "Este año", custom: "En esos días" };

// Rango elegido en el calendario ("custom"): el ancla es el primer día y `customDays` su largo
let customDays = 7;
function setCustomRange(start, end) {
  customDays = daysBetween(start, end) + 1;
  PREV_PERIOD.custom = customDays === 1 ? "el día anterior" : `los ${customDays} días anteriores`;
  return start;
}

// Rango de fechas (inclusive) del periodo que contiene `anchor`. Las semanas van de lunes a domingo.
function periodRange(p, anchor) {
  const d = parseDate(anchor);
  const y = d.getFullYear(), m = d.getMonth();
  switch (p) {
    case "custom": return { start: anchor, end: addDays(anchor, customDays - 1) };
    case "day": return { start: anchor, end: anchor };
    case "week": {
      const s = addDays(anchor, -((d.getDay() + 6) % 7));
      return { start: s, end: addDays(s, 6) };
    }
    case "fortnight":
      return d.getDate() <= 15
        ? { start: dateStr(new Date(y, m, 1)), end: dateStr(new Date(y, m, 15)) }
        : { start: dateStr(new Date(y, m, 16)), end: dateStr(new Date(y, m, daysInMonth(y, m))) };
    case "year": return { start: `${y}-01-01`, end: `${y}-12-31` };
    default: return { start: dateStr(new Date(y, m, 1)), end: dateStr(new Date(y, m, daysInMonth(y, m))) };
  }
}

// Mueve el periodo `delta` pasos (devuelve una fecha dentro del nuevo periodo)
function shiftPeriod(p, anchor, delta) {
  if (p === "custom") return addDays(anchor, delta * customDays);
  let a = periodRange(p, anchor).start;
  for (let i = 0; i < Math.abs(delta); i++) {
    const r = periodRange(p, a);
    if (delta < 0) a = periodRange(p, addDays(r.start, -1)).start;
    else a = addDays(r.end, 1);
  }
  return a;
}

function isCurrentPeriod(p, anchor) {
  if (p === "custom") return periodRange(p, anchor).end >= todayStr();
  return periodRange(p, anchor).start === periodRange(p, todayStr()).start;
}

function periodLabel(p, anchor) {
  const r = periodRange(p, anchor);
  const s = parseDate(r.start), e = parseDate(r.end);
  const monthYear = cap(s.toLocaleDateString(LOCALE, { month: "long", year: "numeric" }));
  switch (p) {
    case "custom": {
      if (r.start === r.end) return cap(s.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
      const sameYear = s.getFullYear() === e.getFullYear();
      const from = s.toLocaleDateString(LOCALE, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
      return `${from} – ${e.toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" })} · ${customDays} días`;
    }
    case "day": {
      const diff = daysBetween(todayStr(), anchor);
      const base = cap(s.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }));
      return diff === 0 ? `Hoy · ${base}` : diff === -1 ? `Ayer · ${base}` : `${base}${s.getFullYear() !== new Date().getFullYear() ? ` de ${s.getFullYear()}` : ""}`;
    }
    case "week": {
      const sameMonth = s.getMonth() === e.getMonth();
      const from = s.toLocaleDateString(LOCALE, sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" });
      return `${from} – ${e.toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" })}`;
    }
    case "fortnight": return `${s.getDate() === 1 ? "1ª" : "2ª"} quincena · ${monthYear}`;
    case "year": return String(s.getFullYear());
    default: return monthYear;
  }
}

// Etiqueta corta para gráficos
function periodShort(p, anchor) {
  const s = parseDate(periodRange(p, anchor).start);
  switch (p) {
    case "custom": return s.toLocaleDateString(LOCALE, { day: "numeric", month: "short" }).replace(".", "");
    case "day": return s.toLocaleDateString(LOCALE, { weekday: "short" }).replace(".", "") + " " + s.getDate();
    case "week": return s.toLocaleDateString(LOCALE, { day: "numeric", month: "short" }).replace(".", "");
    case "fortnight": return `${s.getDate() === 1 ? "1ª" : "2ª"} ${s.toLocaleDateString(LOCALE, { month: "short" }).replace(".", "")}`;
    case "year": return String(s.getFullYear());
    default: return s.toLocaleDateString(LOCALE, { month: "short" }).replace(".", "");
  }
}

function txInRange(start, end) {
  return state.transactions.filter((t) => t.date >= start && t.date <= end);
}

function expenseByCategoryIn(list) {
  const out = {};
  for (const t of list) if (t.type === "expense") out[t.category] = (out[t.category] || 0) + txMain(t);
  return out;
}

// Variación en % (null si no hay base)
function pctChange(now, prev) {
  return prev ? ((now - prev) / prev) * 100 : null;
}
