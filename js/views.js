"use strict";

/* =========================================================
   Pantallas: todo lo que se dibuja en cada pestaña
   ========================================================= */

let currentMonth = monthKey(new Date()); // "YYYY-MM"

function render() {
  $("#monthLabel").textContent = cap(parseDate(currentMonth + "-01").toLocaleDateString(LOCALE, { month: "long", year: "numeric" }));
  renderAlerts();
  renderSummary();
  renderRecurring();
  renderTransactions();
  renderAccounts();
  renderCards();
  renderGoals();
  renderControl();
  renderSettings();
}

const sign = (type) => (type === "income" ? "+" : "−");
const emptyLi = (html) => `<li class="empty">${html}</li>`;

/* ---------- Alertas ---------- */
function renderAlerts() {
  const alerts = computeAlerts();
  $("#alertsCard").hidden = !alerts.length;
  $("#alertsList").innerHTML = alerts.map((a) =>
    `<li class="alert ${a.level}" ${a.action ? `data-goto-view="${a.action}"` : ""}><span class="alert-icon">${a.icon}</span><span class="alert-text">${a.text}</span>${
      a.pay ? `<button class="btn sm pay-btn" data-pay="${a.pay}">✔ Pagado</button>` : ""}</li>`).join("");
  const important = alerts.filter((a) => a.level !== "info").length;
  $("#bellCount").hidden = !alerts.length;
  $("#bellCount").textContent = alerts.length;
  $("#bellCount").classList.toggle("hot", important > 0);
}

/* ---------- Resumen ---------- */
// Periodo elegido en el Resumen (se recuerda en Ajustes)
let summaryPeriod = "month";
let summaryAnchor = todayStr();
let summaryOpen = false; // false = pantalla para elegir qué resumen ver

// Calendario de rango (selStart/selEnd en "YYYY-MM-DD"; nunca después de hoy)
let calMonth = monthKey(new Date());
let selStart = null;
let selEnd = null;

function renderCalendar() {
  const today = todayStr();
  const thisMonth = today.slice(0, 7);
  if (calMonth > thisMonth) calMonth = thisMonth;
  const first = parseDate(calMonth + "-01");
  const y = first.getFullYear(), m = first.getMonth();
  $("#calMonthLabel").textContent = cap(first.toLocaleDateString(LOCALE, { month: "long", year: "numeric" }));
  $("#calNext").disabled = calMonth >= thisMonth;

  const withTx = new Set(state.transactions.filter((t) => t.date.startsWith(calMonth)).map((t) => t.date));
  const lead = (first.getDay() + 6) % 7; // semana empieza en lunes
  const end = selEnd || selStart;
  let html = "<span></span>".repeat(lead);
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const ds = `${calMonth}-${pad(d)}`;
    const cls = ["cal-day"];
    if (ds === today) cls.push("today");
    if (withTx.has(ds)) cls.push("has-tx");
    if (selStart && ds >= selStart && ds <= end) cls.push("in-range");
    if (ds === selStart) cls.push("sel-start");
    if (ds === end) cls.push("sel-end");
    html += `<button class="${cls.join(" ")}" data-day="${ds}" ${ds > today ? 'disabled title="Todavía no llega esta fecha"' : ""}>${d}</button>`;
  }
  $("#calGrid").innerHTML = html;

  if (!selStart) {
    $("#calSel").innerHTML = `<span class="muted">Ninguna fecha elegida.</span>`;
  } else {
    setCustomRange(selStart, end);
    $("#calSel").innerHTML = selEnd
      ? `Del <b>${shortDate(selStart)}</b> al <b>${shortDate(selEnd)}</b> · ${plural(customDays, "día", "días")}`
      : `Desde <b>${shortDate(selStart)}</b> · <span class="muted">ahora toca el día final (o ve solo ese día)</span>`;
  }
  $("#calGo").disabled = !selStart;
}

// Al tocar un día: primero el inicio, luego el final (si el final es antes, se invierten)
function pickCalendarDay(ds) {
  if (ds > todayStr()) return;
  if (!selStart || selEnd) { selStart = ds; selEnd = null; }
  else if (ds < selStart) { selEnd = selStart; selStart = ds; }
  else selEnd = ds;
  renderCalendar();
}

function renderSummary() {
  const w = wealth();
  $("#sumAccounts").textContent = money(w.inAccounts);
  $("#sumCards").textContent = money(w.cardDebt);
  $("#sumGoals").textContent = money(w.inGoals);

  renderCalendar();
  $("#periodPicker").hidden = summaryOpen;
  $("#periodReport").hidden = !summaryOpen;
  document.querySelectorAll("#view-resumen > .cards, #view-resumen > .card:not(.alerts-card)").forEach((el) => (el.hidden = summaryOpen));
  if (!summaryOpen) return;

  const p = summaryPeriod;
  const today = todayStr();
  // Nunca se muestra nada después de hoy: si el periodo aún no termina, se corta en hoy
  if (summaryAnchor > today) summaryAnchor = p === "custom" ? addDays(today, -(customDays - 1)) : today;
  const full = periodRange(p, summaryAnchor);
  const r = { start: full.start, end: full.end > today ? today : full.end };
  const prevAnchor = shiftPeriod(p, summaryAnchor, -1);
  const pr = periodRange(p, prevAnchor);
  const list = txInRange(r.start, r.end);
  const t = totals(list);
  const tp = totals(txInRange(pr.start, pr.end));
  const isCur = isCurrentPeriod(p, summaryAnchor);
  const future = false;

  document.querySelectorAll("#periodSeg button").forEach((b) => b.classList.toggle("active", b.dataset.period === p));
  $("#periodLabel").textContent = periodLabel(p, summaryAnchor);
  $("#periodToday").hidden = isCur;
  $("#periodNext").disabled = isCur;
  $("#periodNext").title = isCur ? "No se pueden ver fechas después de hoy" : "";
  $("#periodCut").hidden = full.end <= today || p === "day";
  $("#periodCut").textContent = `Hasta hoy (${shortDate(today)}). Los días que faltan todavía no se pueden ver.`;

  // Totales y comparación con el periodo anterior
  $("#sumIncome").textContent = money(t.income);
  $("#sumExpense").textContent = money(t.expense);
  $("#sumBalance").textContent = money(t.balance);
  $("#sumBalance").style.color = t.balance < 0 ? "var(--expense)" : "";
  $("#savingRate").textContent = t.income > 0 ? `Ahorras el ${Math.max(0, Math.round((t.balance / t.income) * 100))}% de tus ingresos` : "";
  const cmp = (now, prev, upIsGood) => {
    const c = pctChange(now, prev);
    if (c === null) return now ? "" : "";
    if (Math.abs(c) < 1) return `<span class="muted">= igual que ${PREV_PERIOD[p]}</span>`;
    const good = c > 0 === upIsGood;
    return `<span class="${good ? "pos" : "neg"}">${c > 0 ? "▲" : "▼"} ${Math.abs(Math.round(c))}%</span> <span class="muted">vs ${PREV_PERIOD[p]}</span>`;
  };
  $("#cmpIncome").innerHTML = cmp(t.income, tp.income, true);
  $("#cmpExpense").innerHTML = cmp(t.expense, tp.expense, false);

  // Datos rápidos
  const daysTotal = daysBetween(r.start, r.end) + 1;
  const daysElapsed = future ? 0 : isCur ? daysBetween(r.start, today) + 1 : daysTotal;
  const expenses = list.filter((t) => t.type === "expense").sort((a, b) => txMain(b) - txMain(a));
  const byCat = Object.entries(expenseByCategoryIn(list)).sort((a, b) => b[1] - a[1]);
  const biggest = expenses[0];
  const topCat = byCat[0] && findCategory("expense", byCat[0][0]);
  const stats = [];
  if (p !== "day") stats.push(["Gasto promedio por día", daysElapsed ? money(t.expense / daysElapsed) : "—"]);
  if (p !== "day" && isCur && daysTotal > daysElapsed) {
    const left = daysTotal - daysElapsed;
    stats.push(["Días que faltan", String(left)]);
  }
  stats.push(["Movimientos", String(list.length)]);
  stats.push(["Gasto más grande", biggest ? `${money(txMain(biggest))} <span class="muted small">· ${escapeHtml(biggest.note || findCategory("expense", biggest.category).name)}</span>` : "—"]);
  stats.push(["Categoría con más gasto", topCat ? `${topCat.icon} ${escapeHtml(topCat.name)} <span class="muted small">· ${Math.round((byCat[0][1] / t.expense) * 100)}%</span>` : "—"]);
  $("#miniStats").innerHTML = stats.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");

  // Resumen en una frase
  let insight;
  if (future) insight = "Este periodo todavía no empieza.";
  else if (!list.length) insight = `No hay movimientos ${isCur ? THIS_PERIOD[p].toLowerCase() : "en este periodo"}.`;
  else {
    const who = isCur ? THIS_PERIOD[p] : "En este periodo";
    insight = `${who} gastaste <b>${money(t.expense)}</b>`;
    const c = pctChange(t.expense, tp.expense);
    if (c !== null) insight += Math.abs(c) < 1 ? `, lo mismo que ${PREV_PERIOD[p]}` : `, <b class="${c > 0 ? "neg" : "pos"}">${Math.abs(Math.round(c))}% ${c > 0 ? "más" : "menos"}</b> que ${PREV_PERIOD[p]}`;
    insight += ".";
    if (topCat) insight += ` Lo que más pesó fue <b>${topCat.icon} ${escapeHtml(topCat.name)}</b> (${money(byCat[0][1])}).`;
    if (t.income > 0) {
      insight += t.balance >= 0
        ? ` Te quedaron <b class="pos">${money(t.balance)}</b> a favor.`
        : ` Saliste <b class="neg">${money(-t.balance)}</b> por encima de tus ingresos.`;
    }
  }
  $("#periodInsight").innerHTML = insight;

  renderDonut(byCat, t.expense);
  renderBreakdown(p, r);
  renderTrend(p);

  $("#topExpenses").innerHTML = expenses.length ? expenses.slice(0, 5).map(txItem).join("") : emptyLi("Sin gastos en este periodo.");

  const sorted = [...list].sort(sortTx);
  $("#periodTxTitle").textContent = `Movimientos · ${periodLabel(p, summaryAnchor).replace(/^Hoy · |^Ayer · /, (m) => m)} (${list.length})`;
  $("#recentList").innerHTML = sorted.length
    ? sorted.slice(0, 10).map(txItem).join("") + (sorted.length > 10 ? `<li class="empty">y ${sorted.length - 10} más…</li>` : "")
    : emptyLi("No hay movimientos en este periodo. Pulsa <b>+</b> para añadir uno.");

}

function renderDonut(entries, total) {
  const svg = $("#donut");
  const legend = $("#donutLegend");
  if (!total) {
    svg.innerHTML = `<circle cx="60" cy="60" r="45" fill="none" stroke="var(--border)" stroke-width="18"/>
      <text x="60" y="64" text-anchor="middle" font-size="10" fill="var(--muted)">Sin gastos</text>`;
    legend.innerHTML = `<li class="muted">No hay gastos en este periodo.</li>`;
    return;
  }
  const r = 45, circ = 2 * Math.PI * r;
  let offset = 0, arcs = "";
  for (const [id, val] of entries) {
    const cat = findCategory("expense", id);
    const len = (val / total) * circ;
    arcs += `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${cat.color}" stroke-width="18"
      stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"><title>${escapeHtml(cat.name)}: ${money(val)}</title></circle>`;
    offset += len;
  }
  svg.innerHTML = arcs + `<text x="60" y="57" text-anchor="middle" font-size="8" fill="var(--muted)">Total</text>
    <text x="60" y="70" text-anchor="middle" font-size="9" font-weight="700" fill="var(--text)">${escapeHtml(money(total))}</text>`;
  legend.innerHTML = entries.slice(0, 7).map(([id, val]) => {
    const cat = findCategory("expense", id);
    return `<li><span class="swatch" style="background:${cat.color}"></span>${cat.icon} ${escapeHtml(cat.name)}
      <span class="amt">${Math.round((val / total) * 100)}% · ${money(val)}</span></li>`;
  }).join("") + (entries.length > 7 ? `<li class="muted">+${entries.length - 7} categorías más</li>` : "");
}

// Barras de ingresos y gastos. data: [{ label, income, expense, hl, title }]
function drawBars(svg, data) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.income, d.expense)));
  const W = 320, H = 180, top = 10, bottom = 24, left = 6;
  const chartH = H - top - bottom;
  const slot = (W - left * 2) / data.length;
  const bw = Math.max(2, Math.min(16, slot / 2.6));
  const step = Math.ceil(data.length / 8); // no amontonar etiquetas
  let out = `<line x1="${left}" y1="${H - bottom}" x2="${W - left}" y2="${H - bottom}" stroke="var(--border)"/>`;
  data.forEach((d, i) => {
    const cx = left + slot * i + slot / 2;
    const hi = (d.income / max) * chartH;
    const he = (d.expense / max) * chartH;
    const tip = escapeHtml(d.title || d.label);
    if (d.hl) out += `<rect x="${cx - slot / 2 + 1}" y="${top - 4}" width="${slot - 2}" height="${chartH + 4}" rx="4" fill="var(--primary-soft)" opacity=".55"/>`;
    out += `<rect x="${cx - bw - 0.5}" y="${H - bottom - hi}" width="${bw}" height="${hi}" rx="2" fill="var(--income)"><title>${tip} · Ingresos: ${money(d.income)}</title></rect>`;
    out += `<rect x="${cx + 0.5}" y="${H - bottom - he}" width="${bw}" height="${he}" rx="2" fill="var(--expense)"><title>${tip} · Gastos: ${money(d.expense)}</title></rect>`;
    if (i % step === 0 || d.hl) out += `<text x="${cx}" y="${H - 8}" text-anchor="middle" ${d.hl ? 'font-weight="700" style="fill:var(--text)"' : ""}>${escapeHtml(d.label)}</text>`;
  });
  svg.innerHTML = out;
}

// Desglose dentro del periodo: día por día (o mes por mes en el año)
function renderBreakdown(p, r) {
  const today = todayStr();
  const data = [];
  const longRange = p === "year" || (p === "custom" && daysBetween(r.start, r.end) > 62);
  if (longRange) {
    for (let key = r.start.slice(0, 7); key <= r.end.slice(0, 7) && key <= today.slice(0, 7); key = shiftMonth(key, 1)) {
      const ms = key + "-01", me = `${key}-${pad(daysInMonth(+key.slice(0, 4), +key.slice(5) - 1))}`;
      const t = totals(txInRange(ms < r.start ? r.start : ms, me > r.end ? r.end : me));
      data.push({ label: parseDate(key + "-01").toLocaleDateString(LOCALE, { month: p === "year" ? "narrow" : "short" }).replace(".", ""), title: cap(parseDate(key + "-01").toLocaleDateString(LOCALE, { month: "long" })), ...t, hl: today.startsWith(key) });
    }
    $("#breakdownTitle").textContent = "Mes por mes";
  } else {
    // Para "día" se muestra la semana a la que pertenece, resaltando ese día
    const range = p === "day" ? periodRange("week", summaryAnchor) : r;
    for (let d = range.start; d <= range.end && d <= today; d = addDays(d, 1)) {
      const t = totals(txInRange(d, d));
      const date = parseDate(d);
      const label = p === "day" || p === "week" ? date.toLocaleDateString(LOCALE, { weekday: "short" }).replace(".", "") : String(date.getDate()) + (p === "custom" && date.getDate() === 1 ? " " + date.toLocaleDateString(LOCALE, { month: "short" }).replace(".", "") : "");
      data.push({ label, title: shortDate(d), ...t, hl: p === "day" ? d === summaryAnchor : d === today });
    }
    $("#breakdownTitle").textContent = p === "day" ? "Su semana, día por día" : "Día por día";
  }
  drawBars($("#breakdown"), data);
}

// Comparación con los periodos anteriores (para "día": el mismo día de la semana en las semanas anteriores)
function renderTrend(p) {
  const data = [];
  for (let i = 5; i >= 0; i--) {
    const a = p === "day" ? addDays(summaryAnchor, -7 * i) : shiftPeriod(p, summaryAnchor, -i);
    const r = periodRange(p, a);
    data.push({ label: p === "day" ? String(parseDate(a).getDate()) : periodShort(p, a), title: periodLabel(p, a), ...totals(txInRange(r.start, r.end)), hl: i === 0 });
  }
  const weekday = parseDate(summaryAnchor).toLocaleDateString(LOCALE, { weekday: "long" });
  $("#trendTitle").textContent = {
    day: `Los últimos 6 ${weekday.endsWith("s") ? weekday : weekday + "s"}`,
    custom: `Este rango y los 5 anteriores (${customDays} días c/u)`,
    week: "Últimas 6 semanas", fortnight: "Últimas 6 quincenas", month: "Últimos 6 meses", year: "Últimos 6 años",
  }[p];
  drawBars($("#bars"), data);
}

/* ---------- Movimientos ---------- */
function txItem(t) {
  const cat = findCategory(t.type, t.category);
  const date = parseDate(t.date).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
  const sub = [t.note || date, t.account ? accountLabel(t.account) : ""].filter(Boolean).map(escapeHtml).join(" · ");
  return `<li class="tx" data-id="${t.id}" tabindex="0">
    <span class="tx-icon" style="background:${cat.color}22">${cat.icon}</span>
    <span class="tx-main"><b>${escapeHtml(cat.name)}${t.recurringId ? ` <span class="rec-badge" title="Registrado automáticamente">🔁</span>` : ""}</b><small>${sub}</small></span>
    <span class="tx-amt ${t.type}">${sign(t.type)}${money(t.amount, txCurrency(t))}</span>
  </li>`;
}

function transferItem(x) {
  const to = accountById(x.to);
  const isPay = to?.kind === "card";
  return `<li class="tx" data-trid="${x.id}" tabindex="0">
    <span class="tx-icon" style="background:var(--primary-soft)">${isPay ? "💳" : "↔"}</span>
    <span class="tx-main"><b>${isPay ? `Pago de ${escapeHtml(to.name)}` : "Transferencia"}</b>
      <small>${escapeHtml(accountLabel(x.from))} → ${escapeHtml(accountLabel(x.to))}${x.note ? " · " + escapeHtml(x.note) : ""}</small></span>
    <span class="tx-amt">${money(x.amount, accCurrency(x.from))}</span>
  </li>`;
}

// Fila compacta (Resumen → Próximos pagos)
function recurringItem(r, date) {
  const cat = findCategory(r.type, r.category);
  const isNext = date === r.nextDate;
  const late = r.mode === "manual" && date < todayStr();
  const d = daysBetween(todayStr(), date);
  const when = late ? `Vencido · ${shortDate(date)}` : d === 0 ? "Hoy" : d === 1 ? "Mañana" : shortDate(date);
  const acc = r.account ? ` · ${escapeHtml(accountLabel(r.account))}` : "";
  const canPay = r.mode === "manual" && isNext && d <= Math.max(7, r.alarmDays);
  return `<li class="tx ${late ? "late" : ""}" data-rid="${r.id}" tabindex="0">
    <span class="tx-icon" style="background:${cat.color}22">${paymentIcon(r)}</span>
    <span class="tx-main"><b>${escapeHtml(paymentName(r))}</b><small class="${late ? "neg" : ""}">${when}${acc}</small></span>
    <span class="tx-amt ${r.type}">${sign(r.type)}${money(r.amount, accCurrency(r.account))}</span>
    ${canPay ? `<button class="mini-btn ok" data-pay="${r.id}" title="Marcar como pagado" aria-label="Marcar ${escapeHtml(paymentName(r))} como pagado">✔</button>` : ""}
  </li>`;
}

// Tarjeta completa (pestaña Pagos)
function paymentCard(r) {
  const cat = findCategory(r.type, r.category);
  const st = paymentStatus(r);
  const cur = accCurrency(r.account);
  const active = isActive(r);
  const acc = r.account ? ` · ${escapeHtml(accountLabel(r.account))}` : "";
  let progress = "";
  if (r.total) {
    const left = paymentsLeft(r);
    progress = `<div class="progress" title="${r.paidCount} de ${r.total} pagos"><div style="width:${Math.min(100, (r.paidCount / r.total) * 100)}%"></div></div>
      <div class="detail-row"><span>${r.paidCount} de ${r.total} pagos</span><span>${left ? `Faltan ${plural(left, "pago", "pagos")} · ${money(left * r.amount, cur)}` : "¡Completado! 🎉"}</span></div>`;
  }
  return `<div class="card pay-card ${st.cls}" data-rid="${r.id}">
    <div class="pay-top">
      <span class="tx-icon big" style="background:${cat.color}22">${paymentIcon(r)}</span>
      <div class="tx-main"><b>${escapeHtml(paymentName(r))}</b><small>${FREQ_LABEL[r.freq]} · ${escapeHtml(cat.name)}${acc}</small></div>
      <div class="pay-amt tx-amt ${r.type}">${sign(r.type)}${money(r.amount, cur)}</div>
    </div>
    <div class="pay-mid">
      <span class="due-chip ${st.cls}">${st.text}</span>
      ${active ? `<span class="small">${r.mode === "manual" && st.days < 0 ? "Era el" : "Próximo:"} <b>${longDate(r.nextDate)}</b></span>` : ""}
    </div>
    <div class="pay-badges">
      <span class="pill">${r.mode === "manual" ? "🔔 Te lo recordamos" : "🔁 Se registra solo"}</span>
      <span class="pill">${r.alarm ? `⏰ ${r.alarmDays === 0 ? "Aviso el mismo día" : `Aviso ${plural(r.alarmDays, "día", "días")} antes`}` : "🔕 Sin aviso"}</span>
    </div>
    ${progress}
    <div class="btn-row sm">
      ${active && r.mode === "manual" ? `<button class="btn sm" data-pay="${r.id}">✔ Marcar pagado</button>` : ""}
      ${r.done ? "" : `<button class="btn secondary sm" data-toggle>${r.paused ? "▶ Reanudar" : "⏸ Pausar"}</button>`}
      ${active ? `<button class="btn secondary sm" data-act="ics" title="Añadir a tu calendario con recordatorio">📅 Calendario</button>` : ""}
      <button class="btn secondary sm" data-act="edit">Editar</button>
    </div>
  </div>`;
}

function renderRecurring() {
  let expense = 0, income = 0;
  for (const r of state.recurring) if (isActive(r)) r.type === "expense" ? (expense += monthlyEquivalent(r)) : (income += monthlyEquivalent(r));
  const has = state.recurring.length > 0;

  // Pestaña Pagos
  const today = todayStr();
  const active = state.recurring.filter(isActive).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const late = active.filter((r) => r.mode === "manual" && r.nextDate < today);
  const next = active.filter((r) => !late.includes(r));
  const rest = state.recurring.filter((r) => !isActive(r));
  const monthKeyNow = monthKey(new Date());
  let dueMonth = 0, paidMonth = 0;
  for (const { r, date } of upcomingPayments(40)) if (r.type === "expense" && date.startsWith(monthKeyNow)) dueMonth += toMain(r.amount, accCurrency(r.account));
  for (const t of txOfMonth(monthKeyNow)) if (t.recurringId && t.type === "expense") paidMonth += txMain(t);

  $("#recurringSummary").innerHTML = has
    ? `Pagos fijos al mes: <b class="neg">${money(expense)}</b>${income ? ` · ingresos fijos <b class="pos">${money(income)}</b>` : ""}<br>
       Este mes: pagado <b>${money(paidMonth)}</b> · pendiente <b>${money(dueMonth)}</b>`
    : "Agrega pagos que se repiten, como el <b>pago del carro</b> o el <b>alquiler</b>. Te avisamos antes de cada fecha y llevas la cuenta de lo pagado.";
  $("#templateChips").innerHTML = PAYMENT_TEMPLATES.map(([icon, name], i) =>
    `<li><button class="chip-btn" data-template="${i}">${icon} ${name}</button></li>`).join("");
  const section = (title, list, cls = "") => list.length
    ? `<h3 class="section-title ${cls}">${title} <span class="muted-inline">${list.length}</span></h3><div class="acc-grid">${list.map(paymentCard).join("")}</div>` : "";
  $("#paymentSections").innerHTML = has
    ? section("⛔ Vencidos", late, "neg") + section("Próximos", next) + section("Pausados y terminados", rest)
    : `<div class="card empty-big"><p>📅</p><p>Todavía no tienes pagos programados.</p><button class="btn" id="emptyAddPay">+ Agregar mi primer pago</button></div>`;
  $("#pagosDot").hidden = !computeAlerts().some((a) => a.pay);

  // Resumen → Próximos pagos
  const up = upcomingPayments(30).slice(0, 6);
  $("#fixedSummary").innerHTML = has
    ? `Pagos fijos: <b>${money(expense)}</b>/mes${income ? ` · te quedan <b>${money(income - expense)}</b> de tus ingresos fijos` : ""}`
    : "";
  $("#upcomingList").innerHTML = up.length
    ? up.map(({ r, date }) => recurringItem(r, date)).join("")
    : emptyLi(has ? "No hay pagos en los próximos 30 días." : "No tienes pagos programados. Agrégalos en la pestaña 📅 Pagos (carro, alquiler, luz…).");
}

function renderTransactions() {
  // Opciones del filtro de cuentas (conserva la elección)
  const sel = $("#filterAccount");
  const prev = sel.value || "all";
  sel.innerHTML = `<option value="all">Todas las cuentas</option><option value="none">Sin cuenta</option>` +
    state.accounts.map((a) => `<option value="${a.id}">${escapeHtml(accountLabel(a.id))}</option>`).join("");
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : "all";

  const q = $("#search").value.trim().toLowerCase();
  const type = $("#filterType").value;
  const acc = sel.value;
  const matchAcc = (id) => acc === "all" || (acc === "none" ? !id : id === acc);

  const items = [];
  if (type !== "transfer") {
    for (const t of txOfMonth(currentMonth)) {
      if (type !== "all" && t.type !== type) continue;
      if (!matchAcc(t.account)) continue;
      if (q && !t.note.toLowerCase().includes(q) && !findCategory(t.type, t.category).name.toLowerCase().includes(q)) continue;
      items.push({ kind: "tx", date: t.date, id: t.id, t });
    }
  }
  if (type === "all" || type === "transfer") {
    for (const x of state.transfers) {
      if (!x.date.startsWith(currentMonth)) continue;
      if (acc !== "all" && (acc === "none" || (x.from !== acc && x.to !== acc))) continue;
      const text = `${x.note} ${accountLabel(x.from)} ${accountLabel(x.to)} transferencia pago`.toLowerCase();
      if (q && !text.includes(q)) continue;
      items.push({ kind: "tr", date: x.date, id: x.id, x });
    }
  }
  items.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  const container = $("#txGroups");
  if (!items.length) {
    container.innerHTML = `<div class="card empty">No hay movimientos ${q || type !== "all" || acc !== "all" ? "que coincidan" : "en este mes"}.</div>`;
    return;
  }
  const groups = {};
  for (const it of items) (groups[it.date] ||= []).push(it);
  container.innerHTML = Object.entries(groups).map(([date, list]) => {
    const net = list.reduce((s, it) => s + (it.kind === "tx" ? (it.t.type === "income" ? 1 : -1) * txMain(it.t) : 0), 0);
    const label = parseDate(date).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
    return `<div class="card day-group"><h3><span>${cap(label)}</span><span>${net >= 0 ? "+" : "−"}${money(Math.abs(net))}</span></h3>
      <ul class="tx-list">${list.map((it) => (it.kind === "tx" ? txItem(it.t) : transferItem(it.x))).join("")}</ul></div>`;
  }).join("");
}

/* ---------- Cuentas de banco ---------- */
function monthFlows(id) {
  let inc = 0, exp = 0;
  for (const t of txOfMonth(monthKey(new Date()))) if (t.account === id) t.type === "income" ? (inc += t.amount) : (exp += t.amount);
  return { inc, exp };
}

function renderAccounts() {
  const list = banks();
  const w = wealth();
  $("#accountsSummary").innerHTML = list.length
    ? `Total en ${list.length === 1 ? "tu cuenta" : `tus ${list.length} cuentas`}: <b>${money(w.inAccounts)}</b>`
    : "Agrega tus cuentas (nómina, ahorro, efectivo…) con el nombre que quieras para ver cuánto tienes en cada una.";
  $("#accountList").innerHTML = list.length ? list.map((a) => {
    const bal = bankBalance(a);
    const f = monthFlows(a.id);
    return `<div class="card acc-card" style="--c:${a.color}" data-acc="${a.id}">
      <div class="acc-top"><span class="acc-name">🏦 ${escapeHtml(a.name)}</span><span class="pill">${BANK_TYPES[a.subtype]} · ${a.currency}</span></div>
      <div class="acc-balance ${bal < 0 ? "neg" : ""}">${money(bal, a.currency)}</div>
      ${a.currency !== mainCurrency() ? `<small class="muted">≈ ${money(toMain(bal, a.currency))}${rateOf(a.currency) ? "" : " (falta tipo de cambio)"}</small>` : ""}
      <div class="acc-meta">Este mes: <span class="pos">+${money(f.inc, a.currency)}</span> · <span class="neg">−${money(f.exp, a.currency)}</span></div>
      <div class="btn-row sm">
        <button class="btn sm" data-act="tx">+ Movimiento</button>
        <button class="btn secondary sm" data-act="transfer">↔ Transferir</button>
        <button class="btn secondary sm" data-act="history">Ver movimientos</button>
        <button class="btn secondary sm" data-act="edit">Editar</button>
      </div>
    </div>`;
  }).join("") : `<div class="card empty-big"><p>🏦</p><p>Todavía no tienes cuentas.</p><button class="btn" data-new="bank">+ Agregar mi primera cuenta</button></div>`;
}

/* ---------- Tarjetas de crédito ---------- */
function renderCards() {
  const list = cards();
  const w = wealth();
  $("#cardsSummary").innerHTML = list.length
    ? `Deuda total: <b class="neg">${money(w.cardDebt)}</b>`
    : "Agrega tus tarjetas con un nombre, su día de corte y su día límite de pago. Te avisamos antes de cada fecha.";
  $("#cardList").innerHTML = list.length ? list.map((c) => {
    const i = cardInfo(c);
    const pct = i.usage !== null ? Math.min(100, i.usage * 100) : 0;
    const usageCls = pct >= 90 ? "over" : pct >= 70 ? "warn" : "";
    const known = i.statement !== null;
    const late = known && i.statement > 0 && i.daysToDue < 0;
    const cutTxt = i.daysToCut === 0 ? "hoy" : `en ${plural(i.daysToCut, "día", "días")}`;
    const inDays = (n) => (n === 0 ? "hoy" : `en ${plural(n, "día", "días")}`);
    const dueTxt = !known
      ? `${shortDate(i.nextPay)} · ${inDays(i.daysToPay)}`
      : i.statement > 0
        ? `${shortDate(i.dueDate)} · ${late ? "vencido" : inDays(i.daysToDue)}`
        : "Sin saldo pendiente";
    const stmtTxt = known ? money(i.statement, c.currency) : `<span class="muted" title="Se calcula a partir del primer corte registrado en la app">Ver estado de cuenta</span>`;
    return `<div class="card acc-card" data-acc="${c.id}">
      <div class="cc" style="--c:${c.color}">
        <div class="cc-top"><span class="cc-name">${escapeHtml(c.name)}</span><span class="cc-net">${c.network}</span></div>
        <div class="cc-label">Deuda actual</div>
        <div class="cc-debt">${money(i.debt, c.currency)}</div>
        <div class="cc-bottom">
          <span>${i.available !== null ? `Disponible ${money(i.available, c.currency)}` : "Sin límite registrado"}</span>
          <span>${c.limit ? `Límite ${money(c.limit, c.currency)}` : c.currency}</span>
        </div>
      </div>
      ${i.usage !== null ? `<div class="progress ${usageCls}" title="Uso del límite"><div style="width:${pct}%"></div></div><small class="muted">Usas el ${Math.round(pct)}% de tu límite</small>` : ""}
      <div class="kv">
        <div><span>✂️ Próximo corte</span><b>${shortDate(i.nextCut)} · ${cutTxt}</b></div>
        <div><span>💳 A pagar del último corte</span><b class="${i.statement > 0 ? "neg" : ""}">${stmtTxt}</b></div>
        <div><span>📅 Fecha límite de pago</span><b class="${late ? "neg" : ""}">${dueTxt}</b></div>
        <div><span>🛍️ Compras desde el corte</span><b>${money(i.periodSpent, c.currency)}</b></div>
        <div><span>🔔 Alarma</span><b>${c.alarm ? `${c.alarmDays === 0 ? "el mismo día" : `${plural(c.alarmDays, "día", "días")} antes`}` : "Apagada"}</b></div>
      </div>
      <div class="btn-row sm">
        <button class="btn sm" data-act="pay">Pagar</button>
        <button class="btn secondary sm" data-act="tx">+ Compra</button>
        <button class="btn secondary sm" data-act="ics" title="Añade el corte y el pago a tu calendario con recordatorio">📅 Calendario</button>
        <button class="btn secondary sm" data-act="history">Movimientos</button>
        <button class="btn secondary sm" data-act="edit">Editar</button>
      </div>
    </div>`;
  }).join("") : `<div class="card empty-big"><p>💳</p><p>Todavía no tienes tarjetas.</p><button class="btn" data-new="card">+ Agregar mi primera tarjeta</button></div>`;
}

/* ---------- Metas de ahorro ---------- */
function renderGoals() {
  const list = state.goals;
  const w = wealth();
  let target = 0;
  for (const g of list) target += toMain(g.target, g.currency);
  $("#goalsSummary").innerHTML = list.length
    ? `Llevas <b class="pos">${money(w.inGoals)}</b> de <b>${money(target)}</b> (${Math.round((w.inGoals / target) * 100) || 0}%) entre todas tus metas.`
    : "Crea metas (fondo de emergencia, viaje, auto…) y registra cada aporte para ver cuánto te falta.";
  $("#goalList").innerHTML = list.length ? list.map((g) => {
    const i = goalInfo(g);
    const r = 34, circ = 2 * Math.PI * r;
    let plan = "";
    if (i.done) plan = `<p class="goal-done">🎉 ¡Meta cumplida!</p>`;
    else if (g.deadline) {
      plan = i.daysLeft < 0
        ? `<p class="neg small">La fecha (${shortDate(g.deadline)}) ya pasó.</p>`
        : `<p class="small">Para el <b>${longDate(g.deadline)}</b> ahorra <b>${money(i.monthly, g.currency)}</b> al mes.</p>`;
    } else plan = `<p class="small muted">Sin fecha objetivo.</p>`;
    return `<div class="card goal-card" data-goal="${g.id}" style="--c:${g.color}">
      <div class="goal-head">
        <svg viewBox="0 0 80 80" class="ring" aria-hidden="true">
          <circle cx="40" cy="40" r="${r}" fill="none" stroke="var(--border)" stroke-width="8"/>
          <circle cx="40" cy="40" r="${r}" fill="none" stroke="${g.color}" stroke-width="8" stroke-linecap="round"
            stroke-dasharray="${(i.pct / 100) * circ} ${circ}" transform="rotate(-90 40 40)"/>
          <text x="40" y="38" text-anchor="middle" font-size="18">${escapeHtml(g.icon)}</text>
          <text x="40" y="55" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text)">${Math.round(i.pct)}%</text>
        </svg>
        <div>
          <h3 class="goal-name">${escapeHtml(g.name)}</h3>
          <div class="goal-amt"><b>${money(i.saved, g.currency)}</b> <span class="muted">de ${money(g.target, g.currency)}</span></div>
          ${i.done ? "" : `<small class="muted">Faltan ${money(i.remaining, g.currency)}</small>`}
        </div>
      </div>
      ${plan}
      <div class="btn-row sm">
        <button class="btn sm" data-act="move">Aportar / Retirar</button>
        <button class="btn secondary sm" data-act="edit">Editar</button>
      </div>
    </div>`;
  }).join("") : `<div class="card empty-big"><p>🎯</p><p>Todavía no tienes metas de ahorro.</p><button class="btn" data-new="goal">+ Crear mi primera meta</button></div>`;
}

/* ---------- Control de gastos ---------- */
function renderControl() {
  const main = mainCurrency();
  const spentByCat = expenseByCategory(currentMonth);
  const spent = round2(Object.values(spentByCat).reduce((s, v) => s + v, 0));
  const lim = limitInMain(); // en moneda principal, para comparar con lo gastado

  // Límite total (se escribe y se muestra en la moneda que elija el usuario)
  const limInput = $("#monthlyLimit");
  if (document.activeElement !== limInput) limInput.value = state.settings.monthlyLimit || "";
  $("#limitCurrency").innerHTML = currencyOptions(limitCurrency());
  $("#limitRateHint").hidden = limitCurrency() === main || !!rateOf(limitCurrency());
  $("#limitRateHint").innerHTML = `Para comparar con tus gastos en ${main}, pon el tipo de cambio de ${limitCurrency()} en <a href="#" data-goto="ajustes">⚙️ Ajustes</a>.`;
  if (lim) {
    const pct = (spent / lim) * 100;
    const cls = pct > 100 ? "over" : pct >= 80 ? "warn" : "";
    $("#limitProgress").innerHTML = `<div class="progress big ${cls}"><div style="width:${Math.min(100, pct)}%"></div></div>
      <div class="detail-row"><span>${spent > lim ? `<span class="over-text">Te pasaste por ${moneyInLimit(spent - lim)}</span>` : `Te quedan <b>${moneyInLimit(lim - spent)}</b>`}</span><span>${moneyInLimit(spent)} de ${moneyInLimit(lim)}</span></div>`;
  } else {
    $("#limitProgress").innerHTML = `<p class="muted small">Gastado este mes: <b>${money(spent)}</b></p>`;
  }

  // Ritmo de gasto
  const now = new Date();
  const [y, m] = currentMonth.split("-").map(Number);
  const dim = daysInMonth(y, m - 1);
  const isCurrent = currentMonth === monthKey(now);
  const isFuture = currentMonth > monthKey(now);
  const elapsed = isCurrent ? now.getDate() : isFuture ? 0 : dim;
  const avg = elapsed ? spent / elapsed : 0;
  const rows = [
    ["Gastado", money(spent)],
    ["Promedio por día", money(avg)],
  ];
  if (isCurrent) {
    // Proyección: lo gastado + el ritmo de los gastos variables + los recurrentes que faltan este mes
    const left = dim - elapsed;
    let variable = 0;
    for (const t of txOfMonth(currentMonth)) if (t.type === "expense" && !t.recurringId) variable += txMain(t);
    const pendingFixed = upcomingPayments(left)
      .filter(({ r, date }) => r.type === "expense" && date.startsWith(currentMonth) && date > todayStr())
      .reduce((s, { r }) => s + toMain(r.amount, accCurrency(r.account)), 0);
    const projection = spent + (elapsed ? (variable / elapsed) * left : 0) + pendingFixed;
    rows.push(["Proyección a fin de mes", `<span class="${lim && projection > lim ? "neg" : ""}">${money(projection)}</span>`]);
    rows.push(["Días que faltan", String(left)]);
    if (lim) rows.push(["Puedes gastar por día", lim > spent && left > 0 ? `<span class="pos">${moneyInLimit((lim - spent) / left)}</span>` : `<span class="neg">${moneyInLimit(0)}</span>`]);
  }
  const prevTotal = Object.values(expenseByCategory(shiftMonth(currentMonth, -1))).reduce((s, v) => s + v, 0);
  if (prevTotal) {
    const diff = ((spent - prevTotal) / prevTotal) * 100;
    rows.push(["Vs. mes anterior", `<span class="${diff > 0 ? "neg" : "pos"}">${diff > 0 ? "▲" : "▼"} ${Math.abs(Math.round(diff))}%</span>`]);
  }
  $("#paceInfo").innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");

  // Comparación por categoría
  const prevByCat = expenseByCategory(shiftMonth(currentMonth, -1));
  const ids = new Set([...Object.keys(spentByCat), ...Object.keys(prevByCat)]);
  const cmp = [...ids].map((id) => ({ id, now: spentByCat[id] || 0, prev: prevByCat[id] || 0 }))
    .map((c) => ({ ...c, diff: c.now - c.prev }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 6);
  $("#compareList").innerHTML = cmp.length ? cmp.map((c) => {
    const cat = findCategory("expense", c.id);
    const up = c.diff > 0;
    const pct = c.prev ? `${Math.abs(Math.round((c.diff / c.prev) * 100))}%` : "nuevo";
    return `<li><span>${cat.icon} ${escapeHtml(cat.name)}</span><span class="muted small">${money(c.prev)} → ${money(c.now)}</span>
      <b class="${up ? "neg" : "pos"}">${c.diff === 0 ? "=" : up ? "▲" : "▼"} ${c.diff === 0 ? "" : pct}</b></li>`;
  }).join("") : emptyLi("Sin gastos para comparar.");

  // Presupuestos por categoría
  let totalBudget = 0, totalSpentBudgeted = 0;
  $("#budgetList").innerHTML = state.categories.expense.map((cat) => {
    const limit = Number(state.budgets[cat.id]) || 0;
    const s = round2(spentByCat[cat.id] || 0);
    if (limit) { totalBudget += limit; totalSpentBudgeted += s; }
    const pct = limit ? (s / limit) * 100 : 0;
    const cls = pct > 100 ? "over" : pct >= 80 ? "warn" : "";
    const detail = limit
      ? (s > limit
          ? `<span class="over-text">Te pasaste por ${money(s - limit)}</span><span>${money(s)} de ${money(limit)}</span>`
          : `<span>Te quedan ${money(limit - s)}</span><span>${money(s)} de ${money(limit)}</span>`)
      : `<span>Sin límite</span><span>Gastado: ${money(s)}</span>`;
    return `<div class="card budget-row">
      <span class="name"><span>${cat.icon}</span>${escapeHtml(cat.name)}</span>
      <input type="number" min="0" step="1" inputmode="decimal" placeholder="Límite" data-budget="${cat.id}" value="${limit || ""}" aria-label="Límite para ${escapeHtml(cat.name)}" />
      ${limit ? `<div class="progress ${cls}"><div style="width:${Math.min(100, pct)}%"></div></div>` : ""}
      <div class="detail">${detail}</div>
    </div>`;
  }).join("");
  $("#budgetTotal").innerHTML = totalBudget
    ? `Presupuesto total: <b>${money(totalBudget)}</b> · Gastado en esas categorías: <b>${money(totalSpentBudgeted)}</b> (${Math.round((totalSpentBudgeted / totalBudget) * 100)}%)`
    : `<span class="muted">Todavía no has definido ningún presupuesto.</span>`;
}

/* ---------- Ajustes ---------- */
function renderSettings() {
  const main = mainCurrency();
  $("#currency").innerHTML = currencyOptions(main);

  const used = new Set(usedCurrencies());
  const listed = [...new Set([...used, ...Object.keys(state.settings.rates)])].filter((c) => c !== main);
  $("#ratesList").innerHTML = listed.length ? listed.map((c) => `<div class="rate-row">
      <span>1 <b>${c}</b> =</span>
      <input type="number" min="0" step="any" inputmode="decimal" data-rate="${c}" value="${state.settings.rates[c] || ""}" placeholder="?" class="${state.settings.rates[c] ? "" : "missing"}" aria-label="Valor de 1 ${c} en ${main}" />
      <span>${main}</span>
      ${used.has(c) ? `<small class="muted">en uso</small>` : `<button class="mini-btn" data-del-rate="${c}" title="Quitar" aria-label="Quitar ${c}">×</button>`}
    </div>`).join("") : `<p class="muted small">Todas tus cuentas usan ${main}. Si agregas una cuenta en otra moneda, aparecerá aquí.</p>`;
  $("#rateCurrency").innerHTML = CURRENCIES.filter(([c]) => c !== main && !listed.includes(c))
    .map(([c, n]) => `<option value="${c}">${c} · ${n}</option>`).join("");

  const supported = "Notification" in window;
  const perm = supported ? Notification.permission : "unsupported";
  $("#notifyStatus").textContent = !supported ? "Este navegador no permite notificaciones."
    : perm === "denied" ? "Bloqueaste las notificaciones para esta página. Actívalas desde los ajustes del navegador (icono del candado)."
    : state.settings.notify && perm === "granted" ? "✅ Activadas: te avisaremos de los cortes y pagos de tus tarjetas."
    : "Desactivadas.";
  $("#notifyBtn").textContent = state.settings.notify && perm === "granted" ? "Desactivar" : "Activar notificaciones";
  $("#notifyBtn").disabled = !supported || perm === "denied";
  $("#testNotify").hidden = !(state.settings.notify && perm === "granted");

  for (const type of ["expense", "income"]) {
    const el = type === "expense" ? $("#catExpense") : $("#catIncome");
    el.innerHTML = state.categories[type].map((c) =>
      `<li style="border-color:${c.color}66">${c.icon} ${escapeHtml(c.name)}<button data-del-cat="${type}:${c.id}" aria-label="Eliminar ${escapeHtml(c.name)}" title="Eliminar">×</button></li>`).join("");
  }
}
