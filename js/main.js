"use strict";

/* =========================================================
   Formularios, botones e inicio de la app
   ========================================================= */

let editingId = null;          // movimiento que se está editando
let editingRecurringId = null; // recurrente que se está editando
let dialogMode = "tx";         // "tx" | "recurring"
let editingTransferId = null;
let editingAccountId = null;
let accountKind = "bank";
let editingGoalId = null;
let movingGoalId = null;

const num = (el) => round2(parseFloat($(el).value));
const focusLater = (el) => setTimeout(() => $(el).focus(), 50);

/* ---------- Navegación ---------- */
function closePeriodReport() {
  summaryOpen = false;
  renderSummary();
  window.scrollTo({ top: 0 });
}

function setView(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  document.body.dataset.view = name;
  window.scrollTo({ top: 0 });
}

/* =========================================================
   Movimiento / recurrente
   ========================================================= */
function fillCategorySelect(type, selected) {
  $("#txCategory").innerHTML = state.categories[type]
    .map((c) => `<option value="${c.id}" ${c.id === selected ? "selected" : ""}>${c.icon} ${escapeHtml(c.name)}</option>`).join("");
}

function accountOptgroups(selected) {
  const opt = (a) => `<option value="${a.id}" ${a.id === selected ? "selected" : ""}>${escapeHtml(a.name)} (${a.currency})</option>`;
  return (banks().length ? `<optgroup label="Cuentas">${banks().map(opt).join("")}</optgroup>` : "") +
         (cards().length ? `<optgroup label="Tarjetas de crédito">${cards().map(opt).join("")}</optgroup>` : "");
}

function fillAccountSelect(selected) {
  $("#txAccount").innerHTML = `<option value="">Sin cuenta · ${mainCurrency()}</option>` + accountOptgroups(selected);
  $("#txAccount").value = accountById(selected) ? selected : "";
  $("#txCurrency").textContent = accCurrency($("#txAccount").value);
}

function fillDialog({ title, type, category, amount, date, note, account }) {
  $("#txTitle").textContent = title;
  document.querySelector(`input[name="type"][value="${type}"]`).checked = true;
  fillCategorySelect(type, category);
  fillAccountSelect(account);
  $("#txAmount").value = amount ?? "";
  $("#txDate").value = date;
  $("#txNote").value = note || "";
}

function showHint(text) {
  $("#recurringHint").hidden = !text;
  $("#recurringHint").textContent = text || "";
}

function setPayExtra(visible) {
  $("#payExtra").hidden = !visible;
  updateModeHint();
}

function updateModeHint() {
  const manual = document.querySelector('input[name="payMode"]:checked').value === "manual";
  $("#payModeHint").textContent = manual
    ? "Te avisamos antes de la fecha y tú lo marcas como pagado. Si no lo marcas, aparece como vencido."
    : "Se registra solo como gasto en su fecha, sin que hagas nada.";
  $("#payAlarmDays").disabled = !$("#payAlarm").checked;
}

function openTxDialog(tx, preset = {}) {
  dialogMode = "tx";
  editingId = tx ? tx.id : null;
  editingRecurringId = null;
  fillDialog({
    title: tx ? "Editar movimiento" : "Nuevo movimiento",
    type: tx ? tx.type : preset.type || "expense",
    category: tx?.category,
    amount: tx?.amount,
    date: tx ? tx.date : (todayStr().startsWith(currentMonth) ? todayStr() : currentMonth + "-01"),
    note: tx?.note,
    account: tx ? tx.account : preset.account,
  });
  $("#txDateLabel").textContent = "Fecha";
  $("#payNameRow").hidden = true;
  $("#noteField").hidden = false;
  $("#repeatBox").hidden = !!tx;
  $("#repeatCheck").hidden = false;
  $("#txRepeat").checked = false;
  $("#txFreq").hidden = true;
  $("#txFreq").value = "monthly";
  document.querySelector('input[name="payMode"][value="auto"]').checked = true;
  $("#payAlarm").checked = true;
  $("#payAlarmDays").value = 3;
  $("#payTotal").value = "";
  $("#payPaid").value = 0;
  setPayExtra(false);
  const r = tx?.recurringId && state.recurring.find((x) => x.id === tx.recurringId);
  showHint(r ? `📅 Es un pago de “${paymentName(r)}”. Los cambios aquí solo afectan a este movimiento.` : "");
  $("#txDelete").hidden = !tx;
  $("#txDialog").showModal();
  focusLater("#txAmount");
}

// Nuevo pago / editar pago. `templateIndex` rellena nombre, icono y categoría (carro, alquiler…)
function openRecurringDialog(r, templateIndex) {
  dialogMode = "recurring";
  editingRecurringId = r ? r.id : null;
  editingId = null;
  const tpl = templateIndex != null ? PAYMENT_TEMPLATES[templateIndex] : null;
  const tplCategory = tpl && (tpl[2].find((id) => state.categories.expense.some((c) => c.id === id)) || "otros-g");
  fillDialog({
    title: r ? "Editar pago" : tpl ? `Nuevo pago: ${tpl[1]}` : "Nuevo pago programado",
    type: r ? r.type : "expense",
    category: r ? r.category : tplCategory,
    amount: r?.amount,
    date: r ? r.nextDate : todayStr(),
    note: "",
    account: r?.account,
  });
  $("#payNameRow").hidden = false;
  $("#noteField").hidden = true;
  $("#payIcon").value = r ? r.icon : tpl ? tpl[0] : "";
  $("#payName").value = r ? r.note : tpl ? tpl[1] : "";
  $("#txDateLabel").textContent = r ? "Próxima fecha de pago" : "Fecha del próximo pago";
  $("#repeatBox").hidden = false;
  $("#repeatCheck").hidden = true;
  $("#txFreq").hidden = false;
  $("#txFreq").value = r ? r.freq : "monthly";
  document.querySelector(`input[name="payMode"][value="${r ? r.mode : "manual"}"]`).checked = true;
  $("#payAlarm").checked = r ? r.alarm : true;
  $("#payAlarmDays").value = r ? r.alarmDays : 3;
  $("#payTotal").value = r?.total || "";
  $("#payPaid").value = r ? r.paidCount : 0;
  setPayExtra(true);
  showHint(r ? "Los cambios se aplican a los próximos pagos; los ya registrados no cambian." : "");
  $("#txDelete").hidden = !r;
  $("#txDialog").showModal();
  focusLater(tpl || r ? "#txAmount" : "#payName");
}

function saveTx(e) {
  e.preventDefault();
  const amount = num("#txAmount");
  if (!(amount > 0)) { toast("Escribe un monto válido"); return; }
  const f = {
    type: document.querySelector('input[name="type"]:checked').value,
    amount,
    category: $("#txCategory").value,
    date: $("#txDate").value || todayStr(),
    note: $("#txNote").value.trim(),
    account: $("#txAccount").value,
  };

  if (dialogMode === "recurring" || (!editingId && $("#txRepeat").checked)) {
    const isPayDialog = dialogMode === "recurring";
    const name = (isPayDialog ? $("#payName").value : f.note).trim().slice(0, 80);
    if (isPayDialog && !name) { toast("Ponle un nombre al pago"); $("#payName").focus(); return; }
    const old = state.recurring.find((r) => r.id === editingRecurringId);
    const total = Math.max(0, parseInt($("#payTotal").value, 10) || 0);
    const paidCount = Math.max(0, parseInt($("#payPaid").value, 10) || 0);
    const r = {
      id: old ? old.id : uid(), type: f.type, amount: f.amount, category: f.category, note: name, account: f.account,
      icon: isPayDialog ? $("#payIcon").value.trim().slice(0, 4) : old?.icon || "",
      freq: $("#txFreq").value, day: parseDate(f.date).getDate(), nextDate: f.date, paused: old ? old.paused : false,
      mode: document.querySelector('input[name="payMode"]:checked').value,
      alarm: $("#payAlarm").checked,
      alarmDays: Math.min(30, Math.max(0, parseInt($("#payAlarmDays").value, 10) || 0)),
      total, paidCount, done: !!total && paidCount >= total,
    };
    if (old) state.recurring = state.recurring.map((x) => (x.id === old.id ? r : x));
    else state.recurring.push(r);
    const created = runRecurring();
    save();
    $("#txDialog").close();
    if (created && !old) currentMonth = f.date.slice(0, 7);
    render();
    toast(old ? "Pago actualizado" : created ? `Pago agregado · ${created} registrado${created > 1 ? "s" : ""}` : `Pago agregado · ${r.alarm ? "te avisaremos antes" : "sin aviso"}`);
    return;
  }

  const tx = { id: editingId || uid(), ...f };
  if (editingId) {
    const prev = state.transactions.find((t) => t.id === editingId);
    if (prev?.recurringId) tx.recurringId = prev.recurringId;
    state.transactions = state.transactions.map((t) => (t.id === editingId ? tx : t));
  } else {
    state.transactions.push(tx);
  }
  save();
  $("#txDialog").close();
  currentMonth = tx.date.slice(0, 7);
  render();
  toast(editingId ? "Movimiento actualizado" : "Movimiento guardado");
}

// "✔ Marcar pagado": registra el gasto hoy y pasa a la siguiente fecha (con opción de deshacer)
function markPaid(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r || !isActive(r)) return;
  const before = { nextDate: r.nextDate, paidCount: r.paidCount, done: r.done };
  const tx = registerPayment(r, todayStr());
  save();
  render();
  const name = paymentName(r);
  toast(r.done ? `🎉 ¡Último pago de ${name}!` : `✔ ${name} pagado · próximo: ${shortDate(r.nextDate)}`, {
    label: "Deshacer",
    fn: () => {
      state.transactions = state.transactions.filter((t) => t.id !== tx.id);
      Object.assign(r, before);
      save();
      render();
      toast("Pago deshecho");
    },
  });
}

function toggleRecurringPause(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  r.paused = !r.paused;
  if (!r.paused) {
    // Al reanudar no se registran los pagos del tiempo en pausa
    const today = todayStr();
    let guard = 0;
    while (r.nextDate < today && guard++ < 600) r.nextDate = advanceDate(r, r.nextDate);
    runRecurring();
  }
  save();
  render();
  toast(r.paused ? "Pago en pausa" : "Pago reanudado");
}

function downloadPaymentIcs(r) {
  const slug = paymentName(r).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pago";
  download(`pago-${slug}.ics`, paymentIcs(r), "text/calendar;charset=utf-8");
  toast("Abre el archivo para añadir el pago a tu calendario");
}

/* =========================================================
   Transferencias y pagos de tarjeta
   ========================================================= */
function openTransferDialog(x, preset = {}) {
  if (!x && state.accounts.length < 2) {
    toast(preset.pay ? "Primero agrega la cuenta de banco desde la que pagas" : "Necesitas al menos dos cuentas o tarjetas");
    if (preset.pay) setTimeout(() => openAccountDialog(null, "bank"), 600);
    return;
  }
  editingTransferId = x ? x.id : null;
  const all = (sel) => state.accounts.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${escapeHtml(accountLabel(a.id))} (${a.currency})</option>`).join("");
  let from = x ? x.from : preset.from || banks()[0]?.id || state.accounts[0].id;
  let to = x ? x.to : preset.to || state.accounts.find((a) => a.id !== from).id;
  if (from === to) from = state.accounts.find((a) => a.id !== to).id;
  $("#trFrom").innerHTML = all(from);
  $("#trTo").innerHTML = all(to);
  $("#trAmount").value = x ? x.amount : preset.amount || "";
  $("#trAmountTo").value = x && x.amountTo !== x.amount ? x.amountTo : "";
  $("#trDate").value = x ? x.date : todayStr();
  $("#trNote").value = x ? x.note : "";
  const isPay = accountById(to)?.kind === "card";
  $("#trTitle").textContent = x ? (isPay ? "Editar pago de tarjeta" : "Editar transferencia") : isPay ? "Pagar tarjeta" : "Transferir";
  $("#trDelete").hidden = !x;
  updateTransferForm();
  $("#trDialog").showModal();
  focusLater("#trAmount");
}

function updateTransferForm() {
  const from = $("#trFrom").value, to = $("#trTo").value;
  const cf = accCurrency(from), ct = accCurrency(to);
  $("#trCurFrom").textContent = cf;
  $("#trCurTo").textContent = ct;
  $("#trAmountToWrap").hidden = cf === ct;
  $("#trAmountTo").placeholder = cf !== ct && rateOf(cf) && rateOf(ct) && num("#trAmount") > 0
    ? String(round2((num("#trAmount") * rateOf(cf)) / rateOf(ct))) : "0.00";
  const card = accountById(to);
  if (card?.kind === "card") {
    const i = cardInfo(card);
    $("#trHint").hidden = false;
    $("#trHint").innerHTML = `Deuda total: <b>${money(i.debt, card.currency)}</b>` + (i.statement === null
      ? ` · Fecha límite de pago: <b>${shortDate(i.nextPay)}</b>`
      : ` · A pagar del último corte: <b>${money(i.statement, card.currency)}</b>${i.statement > 0 ? ` (antes del ${shortDate(i.dueDate)})` : ""}`);
  } else {
    $("#trHint").hidden = true;
  }
}

function saveTransfer(e) {
  e.preventDefault();
  const from = $("#trFrom").value, to = $("#trTo").value;
  if (from === to) { toast("Elige dos cuentas distintas"); return; }
  const amount = num("#trAmount");
  if (!(amount > 0)) { toast("Escribe un monto válido"); return; }
  let amountTo = amount;
  if (accCurrency(from) !== accCurrency(to)) {
    amountTo = num("#trAmountTo") || parseFloat($("#trAmountTo").placeholder) || 0;
    if (!(amountTo > 0)) { toast("Escribe cuánto se recibe en la otra moneda"); return; }
  }
  const x = { id: editingTransferId || uid(), from, to, amount, amountTo: round2(amountTo), date: $("#trDate").value || todayStr(), note: $("#trNote").value.trim() };
  if (editingTransferId) state.transfers = state.transfers.map((t) => (t.id === x.id ? x : t));
  else state.transfers.push(x);
  save();
  $("#trDialog").close();
  render();
  toast(accountById(to)?.kind === "card" ? "Pago registrado" : "Transferencia guardada");
}

/* =========================================================
   Cuentas de banco y tarjetas
   ========================================================= */
function openAccountDialog(a, kind) {
  editingAccountId = a ? a.id : null;
  accountKind = a ? a.kind : kind;
  const isCard = accountKind === "card";
  $("#accForm").classList.toggle("is-card", isCard);
  $("#accTitle").textContent = a ? (isCard ? "Editar tarjeta" : "Editar cuenta") : isCard ? "Nueva tarjeta de crédito" : "Nueva cuenta de banco";
  $("#accName").placeholder = isCard ? "Ej. Visa Oro, Tarjeta del súper" : "Ej. BBVA Nómina, Ahorros";
  $("#accName").value = a ? a.name : "";
  $("#accCurrency").innerHTML = currencyOptions(a ? a.currency : mainCurrency());
  $("#accColor").value = a ? a.color : PALETTE[(state.accounts.length + (isCard ? 3 : 0)) % PALETTE.length];
  $("#accSubtype").innerHTML = Object.entries(BANK_TYPES).map(([k, v]) => `<option value="${k}" ${a?.subtype === k ? "selected" : ""}>${v}</option>`).join("");
  $("#accNetwork").innerHTML = CARD_NETWORKS.map((n) => `<option ${a?.network === n ? "selected" : ""}>${n}</option>`).join("");
  // Al editar se muestra el saldo/deuda de hoy (con los movimientos ya registrados)
  $("#accInitialBank").value = a && !isCard ? bankBalance(a) : "";
  $("#accInitialCard").value = a && isCard ? cardDebt(a) : "";
  $("#accLimit").value = a?.limit || "";
  $("#accCutDay").value = a ? a.cutDay : 15;
  $("#accPayDay").value = a ? a.payDay : 5;
  $("#accAlarm").checked = a ? a.alarm : true;
  $("#accAlarmDays").value = a ? a.alarmDays : 3;
  $("#accHint").hidden = !isCard;
  $("#accHint").textContent = isCard
    ? "El día de corte es cuando el banco cierra el periodo; el día límite de pago es cuando debes pagar lo del último corte. Los encuentras en tu estado de cuenta."
    : "";
  $("#accDelete").hidden = !a;
  $("#accDialog").showModal();
  focusLater("#accName");
}

function saveAccount(e) {
  e.preventDefault();
  const name = $("#accName").value.trim();
  if (!name) { toast("Ponle un nombre"); return; }
  const isCard = accountKind === "card";
  const old = accountById(editingAccountId);
  const dayVal = (el) => Math.min(31, Math.max(1, parseInt($(el).value, 10) || 1));
  const a = {
    ...(old || {}),
    id: old ? old.id : uid(),
    kind: accountKind,
    name: name.slice(0, 40),
    currency: $("#accCurrency").value,
    color: $("#accColor").value,
    subtype: $("#accSubtype").value,
    network: $("#accNetwork").value,
    limit: Math.max(0, num("#accLimit") || 0),
    cutDay: dayVal("#accCutDay"),
    payDay: dayVal("#accPayDay"),
    alarm: $("#accAlarm").checked,
    alarmDays: Math.min(15, Math.max(0, parseInt($("#accAlarmDays").value, 10) || 0)),
    initial: 0,
  };
  // El usuario escribe el saldo/deuda de HOY: el saldo inicial se calcula restando los movimientos registrados
  const entered = num(isCard ? "#accInitialCard" : "#accInitialBank") || 0;
  if (old) {
    const f = accountFlows(old.id);
    a.initial = round2(isCard ? entered - (f.exp - f.inc - f.tin + f.tout) : entered - (f.inc - f.exp + f.tin - f.tout));
    state.accounts = state.accounts.map((x) => (x.id === old.id ? a : x));
  } else {
    a.initial = entered;
    a.createdAt = todayStr();
    state.accounts.push(a);
  }
  save();
  $("#accDialog").close();
  render();
  toast(old ? "Cambios guardados" : isCard ? "Tarjeta agregada" : "Cuenta agregada");
}

function deleteAccount() {
  const a = accountById(editingAccountId);
  if (!a) return;
  const nTx = state.transactions.filter((t) => t.account === a.id).length;
  const nTr = state.transfers.filter((x) => x.from === a.id || x.to === a.id).length;
  const msg = `¿Eliminar "${a.name}"?` +
    (nTx ? `\n\nSus ${nTx} movimientos se conservarán como "Sin cuenta".` : "") +
    (nTr ? `\nSe eliminarán ${nTr} transferencias o pagos relacionados.` : "");
  if (!confirm(msg)) return;
  for (const t of state.transactions) if (t.account === a.id) t.account = "";
  for (const r of state.recurring) if (r.account === a.id) r.account = "";
  state.transfers = state.transfers.filter((x) => x.from !== a.id && x.to !== a.id);
  state.accounts = state.accounts.filter((x) => x.id !== a.id);
  save();
  $("#accDialog").close();
  render();
  toast(a.kind === "card" ? "Tarjeta eliminada" : "Cuenta eliminada");
}

function showAccountHistory(id) {
  setView("movimientos");
  $("#filterType").value = "all";
  $("#filterAccount").value = id;
  renderTransactions();
}

/* =========================================================
   Metas de ahorro
   ========================================================= */
function openGoalDialog(g) {
  editingGoalId = g ? g.id : null;
  $("#goalTitle").textContent = g ? "Editar meta" : "Nueva meta de ahorro";
  $("#goalIcon").value = g ? g.icon : "";
  $("#goalName").value = g ? g.name : "";
  $("#goalTarget").value = g ? g.target : "";
  $("#goalCurrency").innerHTML = currencyOptions(g ? g.currency : mainCurrency());
  $("#goalDeadline").value = g ? g.deadline : "";
  $("#goalColor").value = g ? g.color : PALETTE[(state.goals.length + 5) % PALETTE.length];
  $("#goalStart").value = "";
  $("#goalStartWrap").hidden = !!g;
  $("#goalDelete").hidden = !g;
  $("#goalDialog").showModal();
  focusLater(g ? "#goalTarget" : "#goalName");
}

function saveGoal(e) {
  e.preventDefault();
  const target = num("#goalTarget");
  if (!(target > 0)) { toast("Escribe cuánto quieres juntar"); return; }
  const old = state.goals.find((g) => g.id === editingGoalId);
  const g = {
    id: old ? old.id : uid(),
    name: $("#goalName").value.trim().slice(0, 40) || "Meta",
    icon: $("#goalIcon").value.trim() || "🎯",
    target,
    currency: $("#goalCurrency").value,
    deadline: $("#goalDeadline").value,
    color: $("#goalColor").value,
    history: old ? old.history : [],
  };
  const start = num("#goalStart");
  if (!old && start > 0) g.history.push({ id: uid(), date: todayStr(), amount: start });
  if (old) state.goals = state.goals.map((x) => (x.id === old.id ? g : x));
  else state.goals.push(g);
  save();
  $("#goalDialog").close();
  render();
  toast(old ? "Meta actualizada" : "Meta creada");
}

function openMoveDialog(g) {
  movingGoalId = g.id;
  $("#moveTitle").textContent = `${g.icon} ${g.name}`;
  document.querySelector('input[name="moveType"][value="in"]').checked = true;
  $("#moveCurrency").textContent = g.currency;
  $("#moveAmount").value = "";
  $("#moveDate").value = todayStr();
  renderMoveHistory(g);
  $("#moveDialog").showModal();
  focusLater("#moveAmount");
}

function renderMoveHistory(g) {
  const items = [...g.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  $("#moveHistory").innerHTML = items.length
    ? `<li class="muted small">Últimos movimientos</li>` + items.map((h) =>
        `<li><span>${shortDate(h.date)}</span><b class="${h.amount >= 0 ? "pos" : "neg"}">${h.amount >= 0 ? "+" : "−"}${money(Math.abs(h.amount), g.currency)}</b>
          <button type="button" class="mini-btn" data-del-move="${h.id}" title="Borrar" aria-label="Borrar">×</button></li>`).join("")
    : "";
}

function saveMove(e) {
  e.preventDefault();
  const g = state.goals.find((x) => x.id === movingGoalId);
  if (!g) return;
  const amount = num("#moveAmount");
  if (!(amount > 0)) { toast("Escribe un monto válido"); return; }
  const out = document.querySelector('input[name="moveType"]:checked').value === "out";
  if (out && amount > goalSaved(g)) { toast("No puedes retirar más de lo ahorrado"); return; }
  const wasDone = goalInfo(g).done;
  g.history.push({ id: uid(), date: $("#moveDate").value || todayStr(), amount: out ? -amount : amount });
  save();
  $("#moveDialog").close();
  render();
  toast(!wasDone && goalInfo(g).done ? "🎉 ¡Cumpliste tu meta!" : out ? "Retiro registrado" : "Aporte registrado");
}

/* =========================================================
   Respaldo y exportación
   ========================================================= */
function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportCsv() {
  const rows = [["Fecha", "Tipo", "Categoría", "Monto", "Moneda", "Cuenta", "Nota"]];
  for (const t of [...state.transactions].sort(sortTx)) {
    rows.push([t.date, t.type === "income" ? "Ingreso" : "Gasto", findCategory(t.type, t.category).name, t.amount.toFixed(2), txCurrency(t), t.account ? accountById(t.account).name : "", t.note]);
  }
  for (const x of state.transfers) {
    rows.push([x.date, "Transferencia", "", x.amount.toFixed(2), accCurrency(x.from), `${accountById(x.from).name} → ${accountById(x.to).name}`, x.note]);
  }
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  download(`finanzas-${todayStr()}.csv`, "﻿" + csv, "text/csv;charset=utf-8");
}

/* ---------- Datos de ejemplo ---------- */
function loadDemo() {
  const thisMonth = monthKey(new Date());
  const today = todayStr();
  let nomina = "", ahorro = "", visa = "";
  if (!state.accounts.length) {
    const cur = mainCurrency();
    nomina = uid() + "n"; ahorro = uid() + "a"; visa = uid() + "v";
    state.accounts.push(
      { id: nomina, kind: "bank", name: "Cuenta Nómina", currency: cur, color: "#2563eb", initial: 1500, subtype: "nomina", network: "Visa", limit: 0, cutDay: 15, payDay: 5, alarm: true, alarmDays: 3 },
      { id: ahorro, kind: "bank", name: "Ahorros", currency: cur, color: "#059669", initial: 3000, subtype: "ahorro", network: "Visa", limit: 0, cutDay: 15, payDay: 5, alarm: true, alarmDays: 3 },
      { id: visa, kind: "card", name: "Visa Oro", currency: cur, color: "#7c3aed", initial: 0, subtype: "debito", network: "Visa", limit: 3000, cutDay: 15, payDay: 5, alarm: true, alarmDays: 3, createdAt: `${shiftMonth(thisMonth, -6)}-01` },
    );
  }
  const onCard = new Set(["super", "comida", "transporte", "ocio", "ropa"]);
  const tx = [];
  const add = (type, amount, category, date, note = "") => {
    if (date > today) return;
    tx.push({ id: uid() + tx.length, type, amount, category, date, note, account: onCard.has(category) ? visa : nomina });
  };
  for (let i = 5; i >= 0; i--) {
    const m = shiftMonth(thisMonth, -i);
    const day = (d) => `${m}-${pad(d)}`;
    const v = (base) => round2(base * (0.85 + Math.random() * 0.3));
    add("income", 1800, "sueldo", day(1), "Sueldo mensual");
    if (i % 2 === 0) add("income", v(250), "extra", day(15), "Proyecto freelance");
    add("expense", 600, "casa", day(2), "Alquiler");
    add("expense", v(85), "servicios", day(5), "Luz y agua");
    add("expense", 12.99, "suscripciones", day(6), "Streaming");
    add("expense", v(120), "super", day(4), "Compra semanal");
    add("expense", v(110), "super", day(18), "Compra quincenal");
    add("expense", v(45), "comida", day(9), "Cena con amigos");
    add("expense", v(60), "transporte", day(10), "Gasolina");
    add("expense", v(35), "ocio", day(20), "Cine");
    if (i % 3 === 0) add("expense", v(70), "ropa", day(22), "Zapatos");
  }
  state.transactions.push(...tx);

  if (visa) {
    // Pagos mensuales de la tarjeta desde la nómina (lo del corte anterior) y un ahorro mensual
    for (let i = 4; i >= 0; i--) {
      const m = shiftMonth(thisMonth, -i);
      const cut = `${shiftMonth(m, -1)}-15`, prevCut = `${shiftMonth(m, -2)}-15`;
      const owed = round2(tx.filter((t) => t.account === visa && t.date > prevCut && t.date <= cut).reduce((s, t) => s + t.amount, 0));
      const date = `${m}-05`;
      if (owed > 0 && date <= today) state.transfers.push({ id: uid() + i, from: nomina, to: visa, amount: owed, amountTo: owed, date, note: "Pago de tarjeta" });
      if (`${m}-03` <= today) state.transfers.push({ id: uid() + "s" + i, from: nomina, to: ahorro, amount: 200, amountTo: 200, date: `${m}-03`, note: "Ahorro del mes" });
    }
  }

  if (!state.goals.length) {
    const ago = (n) => `${shiftMonth(thisMonth, -n)}-03`;
    state.goals.push(
      { id: uid() + "g1", name: "Fondo de emergencia", icon: "🛟", target: 3000, currency: mainCurrency(), deadline: "", color: "#0f766e",
        history: [600, 300, 300, 300].map((amount, i) => ({ id: uid() + i, date: ago(3 - i), amount })) },
      { id: uid() + "g2", name: "Vacaciones", icon: "🏖️", target: 1500, currency: mainCurrency(), deadline: `${shiftMonth(thisMonth, 7)}-01`, color: "#d97706",
        history: [150, 150].map((amount, i) => ({ id: uid() + "v" + i, date: ago(1 - i), amount })) },
      { id: uid() + "g3", name: "Audífonos", icon: "🎧", target: 120, currency: mainCurrency(), deadline: "", color: "#db2777",
        history: [{ id: uid() + "a", date: ago(2), amount: 120 }] },
    );
  }

  if (!Object.keys(state.budgets).length) Object.assign(state.budgets, { super: 250, comida: 80, ocio: 50, transporte: 70 });
  if (!state.settings.monthlyLimit) state.settings.monthlyLimit = 1300;
  if (!state.recurring.length) {
    for (const [type, amount, category, day, note, icon, mode] of [
      ["income", 1800, "sueldo", 1, "Sueldo mensual", "💼", "auto"],
      ["expense", 600, "casa", 2, "Alquiler", "🏠", "manual"],
      ["expense", 12.99, "suscripciones", 6, "Streaming", "📺", "auto"],
    ]) {
      const r = { id: uid() + category, type, amount, category, note, icon, account: nomina, freq: "monthly", day, paused: false,
        mode, alarm: true, alarmDays: 3, total: 0, paidCount: 6, done: false };
      r.nextDate = advanceDate(r, `${thisMonth}-${pad(day)}`);
      if (`${thisMonth}-${pad(day)}` > today) r.nextDate = `${thisMonth}-${pad(day)}`;
      state.recurring.push(r);
    }
    // Pago del carro: 36 cuotas, vence en 2 días (para ver el aviso)
    const carDate = addDays(today, 2);
    const carCat = state.categories.expense.some((c) => c.id === "creditos") ? "creditos" : "transporte";
    state.recurring.push({ id: uid() + "car", type: "expense", amount: 320, category: carCat, note: "Pago del carro", icon: "🚗", account: nomina,
      freq: "monthly", day: parseDate(carDate).getDate(), nextDate: carDate, paused: false, mode: "manual", alarm: true, alarmDays: 3,
      total: 36, paidCount: 14, done: false });
  }
  save();
  currentMonth = thisMonth;
  render();
  setView("resumen");
  toast("Datos de ejemplo cargados");
}

/* =========================================================
   Eventos
   ========================================================= */
function bindEvents() {
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.view === "resumen" && summaryOpen) closePeriodReport();
    setView(b.dataset.view);
  }));
  document.addEventListener("click", (e) => {
    const go = e.target.closest("[data-goto]");
    if (go) setView(go.dataset.goto);
    const close = e.target.closest("[data-close]");
    if (close) close.closest("dialog").close();
    const nw = e.target.closest("[data-new]");
    if (nw) nw.dataset.new === "goal" ? openGoalDialog(null) : openAccountDialog(null, nw.dataset.new);
  });

  $("#prevMonth").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, -1); render(); });
  $("#nextMonth").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, 1); render(); });
  $("#monthLabel").addEventListener("click", () => { currentMonth = monthKey(new Date()); render(); });
  $("#settingsBtn").addEventListener("click", () => setView("ajustes"));

  // Tema claro / oscuro / automático
  $("#themeSelect").value = applyTheme();
  $("#themeSelect").addEventListener("change", (e) => {
    try { localStorage.setItem("mis-finanzas:tema", e.target.value); } catch {}
    applyTheme(e.target.value);
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());

  // Periodo del Resumen: día, semana, quincena, mes, año
  $("#periodSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-period]");
    if (!b) return;
    if (isCurrentPeriod(summaryPeriod, summaryAnchor)) summaryAnchor = todayStr();
    summaryPeriod = b.dataset.period;
    renderSummary();
  });
  $("#periodPicker").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open-period]");
    if (!b) return;
    summaryPeriod = b.dataset.openPeriod;
    summaryAnchor = todayStr();
    summaryOpen = true;
    renderSummary();
    window.scrollTo({ top: 0 });
  });
  $("#periodBack").addEventListener("click", closePeriodReport);
  $("#periodPrev").addEventListener("click", () => { summaryAnchor = shiftPeriod(summaryPeriod, summaryAnchor, -1); renderSummary(); });
  $("#periodNext").addEventListener("click", () => {
    if (isCurrentPeriod(summaryPeriod, summaryAnchor)) return; // nunca después de hoy
    summaryAnchor = shiftPeriod(summaryPeriod, summaryAnchor, 1);
    renderSummary();
  });
  $("#periodToday").addEventListener("click", () => {
    summaryAnchor = summaryPeriod === "custom" ? addDays(todayStr(), -(customDays - 1)) : todayStr();
    renderSummary();
  });

  // Calendario de rango
  $("#calGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-day]");
    if (b && !b.disabled) pickCalendarDay(b.dataset.day);
  });
  $("#calPrev").addEventListener("click", () => { calMonth = shiftMonth(calMonth, -1); renderCalendar(); });
  $("#calNext").addEventListener("click", () => {
    if (calMonth >= monthKey(new Date())) return;
    calMonth = shiftMonth(calMonth, 1);
    renderCalendar();
  });
  document.querySelector(".cal-quick").addEventListener("click", (e) => {
    const b = e.target.closest("[data-quick]");
    if (!b) return;
    const today = todayStr();
    selEnd = today;
    selStart = b.dataset.quick === "month" ? today.slice(0, 8) + "01" : addDays(today, -(Number(b.dataset.quick) - 1));
    calMonth = today.slice(0, 7);
    renderCalendar();
  });
  $("#calGo").addEventListener("click", () => {
    if (!selStart) return;
    const end = selEnd || selStart;
    if (end > todayStr()) { toast("No puedes elegir fechas después de hoy"); return; }
    summaryPeriod = "custom";
    summaryAnchor = setCustomRange(selStart, end);
    summaryOpen = true;
    renderSummary();
    window.scrollTo({ top: 0 });
  });
  $("#bellBtn").addEventListener("click", () => {
    setView("resumen");
    if ($("#alertsCard").hidden) toast("No tienes alertas 🎉");
    else $("#alertsCard").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#alertsList").addEventListener("click", (e) => {
    const pay = e.target.closest("[data-pay]");
    if (pay) { markPaid(pay.dataset.pay); return; }
    const li = e.target.closest("[data-goto-view]");
    if (li) setView(li.dataset.gotoView);
  });

  // Movimientos
  $("#addBtn").addEventListener("click", () => openTxDialog(null));
  $("#txForm").addEventListener("submit", saveTx);
  $("#txDelete").addEventListener("click", () => {
    if (dialogMode === "recurring") {
      if (!confirm("¿Eliminar este pago programado? Dejará de avisarte y de registrarse, pero los pagos ya registrados se mantienen.")) return;
      state.recurring = state.recurring.filter((r) => r.id !== editingRecurringId);
      toast("Pago eliminado");
    } else {
      if (!confirm("¿Eliminar este movimiento?")) return;
      state.transactions = state.transactions.filter((t) => t.id !== editingId);
      toast("Movimiento eliminado");
    }
    save();
    $("#txDialog").close();
    render();
  });
  document.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener("change", () => fillCategorySelect(r.value)));
  $("#txAccount").addEventListener("change", () => { $("#txCurrency").textContent = accCurrency($("#txAccount").value); });
  $("#txRepeat").addEventListener("change", (e) => {
    $("#txFreq").hidden = !e.target.checked;
    setPayExtra(e.target.checked);
    showHint(e.target.checked ? "Se guardará como pago programado: lo verás en la pestaña 📅 Pagos." : "");
  });
  document.querySelectorAll('input[name="payMode"]').forEach((r) => r.addEventListener("change", updateModeHint));
  $("#payAlarm").addEventListener("change", updateModeHint);

  // Pagos programados
  $("#addRecurring").addEventListener("click", () => openRecurringDialog(null));
  $("#templateChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-template]");
    if (b) openRecurringDialog(null, Number(b.dataset.template));
  });
  $("#exportAllIcs").addEventListener("click", () => {
    if (!state.recurring.some(isActive) && !cards().length) { toast("Primero agrega un pago o una tarjeta"); return; }
    download(`mis-finanzas-calendario.ics`, allIcs(), "text/calendar;charset=utf-8");
    toast("Abre el archivo para añadir tus pagos y tarjetas al calendario");
  });
  $("#paymentSections").addEventListener("click", (e) => {
    if (e.target.closest("#emptyAddPay")) { openRecurringDialog(null); return; }
    const box = e.target.closest("[data-rid]");
    const r = box && state.recurring.find((x) => x.id === box.dataset.rid);
    if (!r) return;
    if (e.target.closest("[data-pay]")) markPaid(r.id);
    else if (e.target.closest("[data-toggle]")) toggleRecurringPause(r.id);
    else if (e.target.closest('[data-act="ics"]')) downloadPaymentIcs(r);
    else if (e.target.closest('[data-act="edit"]')) openRecurringDialog(r);
  });

  const openFromList = (e) => {
    const li = e.target.closest(".tx");
    if (!li) return;
    if (e.type === "keydown" && e.key !== "Enter") return;
    if (li.dataset.rid) {
      if (e.target.closest("[data-pay]")) { markPaid(li.dataset.rid); return; }
      const r = state.recurring.find((x) => x.id === li.dataset.rid);
      if (r) openRecurringDialog(r);
    } else if (li.dataset.trid) {
      const x = state.transfers.find((t) => t.id === li.dataset.trid);
      if (x) openTransferDialog(x);
    } else {
      const tx = state.transactions.find((t) => t.id === li.dataset.id);
      if (tx) openTxDialog(tx);
    }
  };
  for (const id of ["#recentList", "#txGroups", "#upcomingList"]) {
    $(id).addEventListener("click", openFromList);
    $(id).addEventListener("keydown", openFromList);
  }
  $("#search").addEventListener("input", renderTransactions);
  $("#filterType").addEventListener("change", renderTransactions);
  $("#filterAccount").addEventListener("change", renderTransactions);

  // Transferencias
  $("#transferBtn").addEventListener("click", () => openTransferDialog(null));
  $("#trForm").addEventListener("submit", saveTransfer);
  $("#trFrom").addEventListener("change", updateTransferForm);
  $("#trTo").addEventListener("change", updateTransferForm);
  $("#trAmount").addEventListener("input", updateTransferForm);
  $("#trDelete").addEventListener("click", () => {
    if (!confirm("¿Eliminar esta transferencia?")) return;
    state.transfers = state.transfers.filter((x) => x.id !== editingTransferId);
    save();
    $("#trDialog").close();
    render();
    toast("Transferencia eliminada");
  });

  // Cuentas y tarjetas
  $("#addAccount").addEventListener("click", () => openAccountDialog(null, "bank"));
  $("#addCard").addEventListener("click", () => openAccountDialog(null, "card"));
  $("#accForm").addEventListener("submit", saveAccount);
  $("#accDelete").addEventListener("click", deleteAccount);
  const accountActions = (e) => {
    const btn = e.target.closest("[data-act]");
    const box = e.target.closest("[data-acc]");
    if (!btn || !box) return;
    const a = accountById(box.dataset.acc);
    if (!a) return;
    const act = btn.dataset.act;
    if (act === "edit") openAccountDialog(a);
    else if (act === "tx") openTxDialog(null, { account: a.id, type: "expense" });
    else if (act === "history") showAccountHistory(a.id);
    else if (act === "transfer") openTransferDialog(null, { from: a.id });
    else if (act === "pay") {
      const from = banks()[0]?.id;
      if (!from) { openTransferDialog(null, { pay: true }); return; }
      openTransferDialog(null, { from, to: a.id, amount: cardInfo(a).statement || "", pay: true });
    } else if (act === "ics") {
      const slug = a.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tarjeta";
      download(`tarjeta-${slug}.ics`, cardIcs(a), "text/calendar;charset=utf-8");
      toast("Abre el archivo para añadir el corte y el pago a tu calendario");
    }
  };
  $("#accountList").addEventListener("click", accountActions);
  $("#cardList").addEventListener("click", accountActions);

  // Metas
  $("#addGoal").addEventListener("click", () => openGoalDialog(null));
  $("#goalForm").addEventListener("submit", saveGoal);
  $("#goalDelete").addEventListener("click", () => {
    const g = state.goals.find((x) => x.id === editingGoalId);
    if (!g || !confirm(`¿Eliminar la meta "${g.name}" y su historial de aportes?`)) return;
    state.goals = state.goals.filter((x) => x.id !== g.id);
    save();
    $("#goalDialog").close();
    render();
    toast("Meta eliminada");
  });
  $("#goalList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    const box = e.target.closest("[data-goal]");
    if (!btn || !box) return;
    const g = state.goals.find((x) => x.id === box.dataset.goal);
    if (!g) return;
    btn.dataset.act === "edit" ? openGoalDialog(g) : openMoveDialog(g);
  });
  $("#moveForm").addEventListener("submit", saveMove);
  $("#moveHistory").addEventListener("click", (e) => {
    const id = e.target.closest("[data-del-move]")?.dataset.delMove;
    const g = state.goals.find((x) => x.id === movingGoalId);
    if (!id || !g || !confirm("¿Borrar este aporte?")) return;
    g.history = g.history.filter((h) => h.id !== id);
    save();
    renderMoveHistory(g);
    render();
  });

  // Control de gastos
  $("#monthlyLimit").addEventListener("change", (e) => {
    state.settings.monthlyLimit = Math.max(0, round2(parseFloat(e.target.value)) || 0);
    save();
    render();
  });
  $("#limitCurrency").addEventListener("change", (e) => {
    state.settings.limitCurrency = e.target.value === mainCurrency() ? "" : e.target.value;
    save();
    render();
  });
  $("#budgetList").addEventListener("change", (e) => {
    const id = e.target.dataset.budget;
    if (!id) return;
    const val = round2(parseFloat(e.target.value));
    if (val > 0) state.budgets[id] = val; else delete state.budgets[id];
    save();
    render();
  });

  // Ajustes: moneda principal y tipos de cambio
  $("#currency").addEventListener("change", (e) => {
    const oldMain = mainCurrency(), newMain = e.target.value;
    const rates = state.settings.rates;
    // Si conocemos el cambio entre la moneda vieja y la nueva, se recalculan los demás tipos de cambio
    const r = rates[newMain];
    if (r) {
      for (const c of Object.keys(rates)) rates[c] = round2((rates[c] / r) * 1e4) / 1e4;
      rates[oldMain] = Math.round((1 / r) * 1e6) / 1e6;
      delete rates[newMain];
    }
    state.settings.currency = newMain;
    save();
    render();
    toast(`Moneda principal: ${newMain}`);
  });
  $("#ratesList").addEventListener("change", (e) => {
    const c = e.target.dataset.rate;
    if (!c) return;
    const v = parseFloat(e.target.value);
    if (v > 0) state.settings.rates[c] = v; else delete state.settings.rates[c];
    save();
    render();
  });
  $("#ratesList").addEventListener("click", (e) => {
    const c = e.target.closest("[data-del-rate]")?.dataset.delRate;
    if (!c) return;
    delete state.settings.rates[c];
    save();
    render();
  });
  $("#rateForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const c = $("#rateCurrency").value;
    if (!c) return;
    state.settings.rates[c] = 0; // aparece en la lista para que escribas su valor
    renderSettings();
    document.querySelector(`[data-rate="${c}"]`)?.focus();
  });

  // Notificaciones
  $("#notifyBtn").addEventListener("click", async () => {
    if (state.settings.notify && Notification.permission === "granted") {
      state.settings.notify = false;
      save();
      render();
      return;
    }
    const perm = await Notification.requestPermission();
    state.settings.notify = perm === "granted";
    save();
    render();
    if (perm === "granted") { toast("Notificaciones activadas"); notifyAlerts(); }
  });
  $("#testNotify").addEventListener("click", () => showNotification("Así te avisaremos del corte y el pago de tus tarjetas 💳", "prueba"));

  // Categorías
  $("#catForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#catName").value.trim();
    const type = $("#catType").value;
    if (!name) return;
    if (state.categories[type].some((c) => c.name.toLowerCase() === name.toLowerCase())) { toast("Esa categoría ya existe"); return; }
    const icon = $("#catIcon").value.trim() || (type === "expense" ? "🏷️" : "💵");
    state.categories[type].push({ id: uid(), name, icon, color: PALETTE[state.categories[type].length % PALETTE.length] });
    save();
    $("#catName").value = "";
    $("#catIcon").value = "";
    render();
    toast("Categoría añadida");
  });
  $("#view-ajustes").addEventListener("click", (e) => {
    const ref = e.target.dataset.delCat;
    if (!ref) return;
    const [type, id] = ref.split(":");
    if (state.transactions.some((t) => t.type === type && t.category === id)) { toast("Tiene movimientos: no se puede eliminar"); return; }
    if (state.categories[type].length <= 1) { toast("Debe quedar al menos una categoría"); return; }
    state.categories[type] = state.categories[type].filter((c) => c.id !== id);
    delete state.budgets[id];
    save();
    render();
  });

  // Respaldo
  $("#exportJson").addEventListener("click", () => download(`finanzas-respaldo-${todayStr()}.json`, JSON.stringify(state, null, 2), "application/json"));
  $("#exportCsv").addEventListener("click", exportCsv);
  $("#importJson").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.transactions)) throw new Error("formato");
      if (!confirm(`Se reemplazarán tus datos actuales por los del respaldo (${data.transactions.length} movimientos). ¿Continuar?`)) return;
      state = normalize(data);
      runRecurring();
      save();
      render();
      toast("Respaldo restaurado");
    } catch {
      toast("El archivo no es un respaldo válido");
    }
  });
  $("#loadDemo").addEventListener("click", () => {
    if (state.transactions.length && !confirm("Se añadirán datos de ejemplo a tus datos actuales. ¿Continuar?")) return;
    loadDemo();
  });
  $("#resetAll").addEventListener("click", () => {
    if (!confirm("Esto borrará TODOS tus movimientos, cuentas, tarjetas, metas y presupuestos. No se puede deshacer. ¿Seguro?")) return;
    state = defaultState();
    save();
    render();
    toast("Datos borrados");
  });
}

/* ---------- Inicio ---------- */
state = load();
runRecurring();
document.body.dataset.view = "resumen";
// iPhone ignora user-scalable=no: se bloquea el gesto de pellizcar
document.addEventListener("gesturestart", (e) => e.preventDefault());
bindEvents();
render();
notifyAlerts();

// Si la app queda abierta varios días, al volver a ella se registran los recurrentes y se revisan las alertas
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  runRecurring();
  render();
  notifyAlerts();
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
