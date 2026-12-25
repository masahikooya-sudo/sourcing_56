{
const $ = id => document.getElementById(id), esc = Engine.esc;
const KEY = "sourcing56.data2", OLDKEY = "sourcing56.data", DRAFT = "sourcing56.form", CALC = "sourcing56.calc";
const FIELDS = ["title", "type", "item", "qty", "budget", "years", "due", "lead", "vendors", "known", "spec", "differ", "adjust", "impact", "special", "repeat", "incumbent", "annual", "contractEnd", "auto", "notice", "frozen", "switchCost", "deal", "sellerCapital", "sellerStaff", "solo", "build", "demand", "memo"];
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// データの種類ごとの入力欄。[項目, 表示名, 種類, 必須, 選択肢・説明]
const TABLES = {
  rules: { label: "社内規程", cols: ["kind", "doc", "range", "text"], fields: [
    ["kind", "種類", "select", 1, ["相見積", "例外承認", "随意契約", "契約更新", "決裁"]], ["doc", "文書名", "text", 1], ["clause", "条番号", "text", 1], ["date", "改定（年-月）", "month", 1],
    ["min", "金額：以上（万円）", "number"], ["max", "金額：未満（万円、上限なしは空欄）", "number"], ["quotes", "必要社数（相見積のみ）", "int"], ["cond", "認められる条件（随意契約のみ）", "select", 0, ["", "少額", "1社限定", "互換性", "緊急", "応募なし"]],
    ["approver", "承認者・決裁者", "text"], ["text", "本文", "area", 1]] },
  cases: { label: "過去案件", cols: ["name", "method", "replies", "note"], fields: [
    ["name", "案件名", "text", 1], ["item", "品目", "text", 1], ["category", "品目の種類", "select", 0, ["", ...Engine.TYPES]], ["amount", "金額（万円）", "number", 1], ["method", "手法", "method", 1], ["asked", "依頼社数", "int"], ["answered", "回答社数", "int"],
    ["weeks", "期間（週）", "number", 1], ["date", "完了（年-月）", "month", 1], ["result", "結果", "select", 1, ["成功", "課題あり"]], ["note", "振り返り（手法を選んだ理由、よかった点、困った点）", "area", 1]] },
  methods: { label: "手法の型", fixed: true, cols: ["name", "fit", "period", "weak", "steps"], fields: [
    ["lo", "所要期間：最短（週）", "number", 1], ["hi", "所要期間：最長（週）", "number", 1], ["fit", "向く条件", "area", 1], ["weak", "主な弱点", "area", 1], ["guard", "弱点への備え", "area", 1], ["steps", "標準の日程（「手順:週数」を読点で区切る。週数は0.5なども可）", "pairs", 1]] },
  evals: { label: "配点の目安", fixed: true, cols: ["type", "items"], fields: [["items", "配点（「項目:点」を読点で区切る。合計100点）", "pairs", 1]] },
};
const HEAD = { kind: "種類", doc: "文書", range: "金額", text: "本文", name: "名称", method: "手法・結果", replies: "回答・期間", note: "振り返り・進め方", fit: "向いている条件", steps: "手順", caution: "注意点", spec: "仕様", type: "品目の種類", items: "配点", period: "期間", weak: "弱点と備え" };
const SETTINGS = [
  ["small", "簡易な価格確認でよい上限（総額・万円、未満）", "number", 1], ["large", "二段階の相見積か RFP を検討する下限（総額・万円、以上）", "number", 1], ["need", "有効な見積の最低数（社）", "int", 1],
  ["approver", "随意契約の承認者", "text", 1], ["approverHigh", "随意契約の承認者（上の下限以上）", "text", 1], ["gap", "随意契約で許容する検証価格との差（%）", "number", 1], ["low", "異常に安いとみなす水準（他社平均より%）", "number", 1], ["depend", "注意を要する売上依存度（%）", "number", 1],
  ["yearsPart", "総費用の年数：加工部品", "int", 1], ["yearsSystem", "総費用の年数：システム", "int", 1], ["yearsFacility", "総費用の年数：設備・工事", "int", 1], ["extend", "現行契約を延長する目安（か月）", "int", 1], ["keep", "選定記録の保存期間", "text"],
  ["capital", "自社の資本金（万円）", "number"], ["staff", "自社の従業員数", "int"]];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
// 登録データの形を確かめる。問題があれば説明を返す
function check(d) {
  if (!d || typeof d !== "object") return "JSON の形式が違います";
  for (const [t, { label, fields }] of Object.entries(TABLES)) {
    if (!Array.isArray(d[t])) return `「${label}」（${t}）がありません`;
    if (TABLES[t].fixed && SAMPLE_DATA[t].some(s => !d[t].some(r => r && (t === "methods" ? r.id === s.id && r.name === s.name : r.type === s.type)))) return `「${label}」に足りない型があります`;
    for (const [i, r] of d[t].entries()) for (const [k, name, type, must, opts] of fields) {
      const v = r?.[k], empty = v === undefined || v === null || v === "", at = `「${label}」${i + 1} 件目の「${name}」`;
      if (empty) { if (must || (r && t === "rules" && ((k === "quotes" && r.kind === "相見積") || (k === "cond" && r.kind === "随意契約") || (k === "approver" && r.kind === "決裁")))) return `${at}がありません`; continue; }
      if (typeof v === "object" || (/number|int/.test(type) && !(Number.isFinite(+v) && +v >= 0)) || (type === "month" && !MONTH.test(v)) || (type === "select" && !opts.includes(v)) || (type === "method" && !SAMPLE_DATA.methods.some(m => m.name === v)) || (type === "pairs" && !pairsOK(v, k))) return `${at}の形式が違います`;
    }
  }
  if (!d.settings || typeof d.settings !== "object") return "「自社の値」（settings）がありません";
  for (const [k, name, type, must] of SETTINGS) { const v = d.settings[k], empty = v === undefined || v === null || v === ""; if (empty ? must : typeof v === "object" || (type !== "text" && !(Number.isFinite(+v) && +v >= 0)) || (k === "need" && +v < 1)) return `「自社の値」の「${name}」の形式が違います`; }
  return "";
}
// 旧版のデータは、規程と過去案件を引き継ぎ、手法の型などはガイドの値に替える
const RENAMED = { "既存契約の条件見直し・更新交渉": "現行先との更改協議＋参考見積", "単価契約・年間契約・まとめ発注": "枠組契約（単価契約）", 随意契約: "随意契約＋価格検証" };
function upgrade(d) {
  if (!d || typeof d !== "object" || d.settings || !Array.isArray(d.rules) || !Array.isArray(d.cases)) return d;
  return { ...SAMPLE_DATA, rules: d.rules, cases: d.cases.map(c => ({ ...c, method: RENAMED[c?.method] || c?.method, category: Engine.TYPES.includes(c?.category) ? c.category : "" })) };
}
const pairsOK = (s, k) => { const p = Engine.pairs(s); return p.length && p.length === String(s).split(/[、,，]/).length && (k !== "items" || p.reduce((a, x) => a + x.n, 0) === 100); };

const saved = load(KEY) || upgrade(load(OLDKEY));
let data = saved && !check(saved) ? saved : SAMPLE_DATA, before = null, tab = "rules", editing = null, current = "", run = 0, preset = null;

// ---- 提案 ----
const form = () => Object.fromEntries(FIELDS.map(k => [k, $(k).disabled ? "" : $(k).value.trim()]));
const valid = () => { $("known").setCustomValidity($("known").value && $("vendors").value && +$("known").value > +$("vendors").value ? "候補の社数以下にしてください" : ""); return $("ask").reportValidity(); };
function show(md, msg) { current = md; $("answer").innerHTML = Engine.render(md); $("msg").textContent = msg; }
function bars(r) {
  const list = [r.first, r.second], lim = r.weeksTo(r.limit), max = Math.max(0.1, lim ?? 0, ...list.map(o => o.total)) * 1.02, ends = list.map(o => o.limit);
  $("bars").innerHTML = list.map((o, i) => `<div class="bar"><span><b>第${i + 1}案</b> ${esc(o.name)}<br>${Engine.span(o.total)}${o.late ? "・間に合わない" : ""}${o.except ? "・例外承認が必要" : ""}</span><span class="track">${o.plan.map((s, k) => `<i${k >= o.k ? ' class="over"' : ""} style="width:${s.w / max * 100}%" title="${esc(s.name)} ${Engine.span(s.w)}"></i>`).join("")}${o.left === null || o.left > max ? "" : `<u style="left:${Math.max(0, o.left) / max * 100}%"></u>`}</span></div>`).join("")
    + `<p class="note">${ends[0] ? `赤い線が期限（${[...new Set(ends.filter(Boolean).map(l => `${l.why}：${l.d.getMonth() + 1}/${l.d.getDate()}`))].map(esc).join("、")}）。` : "使用開始日を入れると、期限と比べられます。"}${list.some(o => o.before) ? "斜線は期限のあとに行う手順。" : ""}</p>`;
}
function propose() {
  run++; // 実行中の AI の提案があれば結果を捨てる
  const r = Engine.propose(form(), data);
  $("flow").innerHTML = r.trace.map(t => `<li><span>${esc(t.q)}</span><b>${t.a}</b><small>${esc(t.why)}</small></li>`).join("") + `<li><b class="to">起点の手法：${esc(r.start.name)}</b>${r.moved ? `<small>${esc(r.moved)}</small>` : ""}</li>`;
  bars(r); $("flow").hidden = $("bars").hidden = $("others").hidden = false;
  $("all").innerHTML = `<table class="stack"><thead><tr><th>手法</th><th>判定</th><th>期間の目安</th><th>理由</th></tr></thead><tbody>${r.listed.map(o => `<tr><td>${esc(o.name)}</td><td>${o.verdict}</td><td>${esc(o.span)}</td><td>${esc(o.why)}</td></tr>`).join("")}</tbody></table>`;
  $("expect").hidden = preset === null;
  if (preset !== null) $("expect").textContent = `期待する動き：${PRESETS[preset].expect}`;
  show(r.markdown, "ガイドの手順と登録データから判定しました");
  return r;
}
async function askAI() {
  if (!valid()) return;
  const f = form(), r = propose(), me = ++run;
  $("ai").disabled = true; $("msg").textContent = "AI が提案を作成しています…（下は登録データからの判定）";
  try {
    const records = { rules: data.rules, cases: r.past.map(({ w, near, rel, ...c }) => ({ ...c, 今回との関係: rel })), methods: data.methods, evals: data.evals, settings: data.settings,
      判定: { 問い: r.trace.map(t => `${t.q}：${t.a}（${t.why}）`), 起点の手法: r.start.name, 期限: r.limit ? `${Engine.iso(r.limit.d)}（${r.limit.why}、あと${Engine.span(r.weeksTo(r.limit))}）` : "不明", 仮置き: r.assume, 確認が必要: r.ask } };
    const res = await fetch("api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ form: f, records }) });
    const d = await res.json();
    if (me === run) {
      if (res.ok) { $("flow").hidden = $("bars").hidden = $("others").hidden = true; show(d.markdown, "AI による提案です。規程と根拠を確認してから使ってください。"); }
      else $("msg").textContent = d.error;
    }
  } catch { if (me === run) $("msg").textContent = "サーバーに接続できません。server.py が動いているか確認してください。"; }
  $("ai").disabled = false;
}
async function copy(text, out) {
  try { await navigator.clipboard.writeText(text); out.textContent = "コピーしました"; } catch { out.textContent = "コピーできませんでした。ブラウザの許可を確認してください。"; }
}
function mark() { [...$("examples").children].forEach((b, i) => b.setAttribute("aria-pressed", i === preset)); const off = $("contract").hidden = !$("incumbent").value.trim(); for (const el of $("contract").querySelectorAll("input,select")) el.disabled = off; }
function fill(f) { for (const k of FIELDS) { const el = $(k); el.value = f[k] ?? ""; if (el.tagName === "SELECT" && el.selectedIndex < 0) el.selectedIndex = 0; } mark(); }
function usePreset(i) {
  const f = { ...PRESETS[i].form }, day = n => { const d = new Date(); d.setDate(d.getDate() + n); return Engine.iso(d); };
  if (f.dueDays) f.due = day(f.dueDays); if (f.endDays) f.contractEnd = day(f.endDays);
  preset = i; fill(f); store(DRAFT, null); propose();
}
const toResult = () => { if (innerWidth <= 860) $("result").scrollIntoView(); };
$("ask").onsubmit = e => { e.preventDefault(); if (!valid()) return; propose(); toResult(); };
$("ask").oninput = () => { $("known").setCustomValidity(""); preset = null; mark(); store(DRAFT, form()); };
$("ai").onclick = askAI;
$("clear").onclick = () => { preset = null; fill({}); store(DRAFT, form()); $("item").focus(); };
$("copymd").onclick = () => copy(current, $("msg"));
$("copytb").onclick = () => {
  const t = [...$("answer").querySelectorAll("table")].find(t => t.rows[0].cells[1]?.textContent.startsWith("第1案"));
  if (!t) { $("msg").textContent = "比較表が見つかりません"; return; }
  copy([...t.rows].map(r => [...r.cells].map(c => /^[=+\-@]/.test(c.textContent) ? "'" + c.textContent : c.textContent).join("\t")).join("\n"), $("msg")); // 数式として扱われないようにする
};
$("examples").innerHTML = PRESETS.map((p, i) => `<button type="button" data-i="${i}">${esc(p.q)}</button>`).join("");
$("examples").onclick = e => { const i = e.target.dataset.i; if (i !== undefined) { usePreset(+i); toResult(); } };

// ---- データ ----
const yen = v => (+v).toLocaleString("ja-JP");
const cell = (r, c) => c === "doc" ? `${esc(r.doc)}<br>${esc(r.clause)}`
  : c === "range" ? (r.min ? `${yen(r.min)}万円以上` : "") + (r.max ? `${yen(r.max)}万円未満` : "") || "すべて"
  : c === "kind" ? `<mark>${esc(r.kind)}</mark>${r.quotes ? `<br>${esc(r.quotes)}社以上` : ""}${r.cond ? `<br>${esc(r.cond)}` : ""}${r.approver ? `<br>${esc(r.approver)}` : ""}`
  : c === "method" ? `${esc(r.method)}<br><mark>${esc(r.result)}</mark>`
  : c === "replies" ? `${r.asked ? `依頼${esc(r.asked)}社・` : ""}回答${esc(r.answered ?? "不明")}社<br>${esc(r.weeks)}週間`
  : c === "period" ? `${esc(r.lo)}〜${esc(r.hi)}週` : c === "weak" ? `${esc(r.weak)}<br><small>→ ${esc(r.guard)}</small>`
  : c === "name" && tab === "cases" ? `${esc(r.name)}<br><small>${esc(r.item)}・${yen(r.amount)}万円・${esc(r.date)}</small>` : esc(r[c]);
function draw() {
  const T = TABLES[tab], sel = (id, key) => $(id).innerHTML = [...new Set(data.cases.map(c => c[key]))].map(x => `<option value="${esc(x)}">`).join("");
  sel("items", "item");
  $("sample").hidden = !["rules", "cases"].some(t => { const same = r => JSON.stringify({ ...r, id: 0 }), s = SAMPLE_DATA[t].map(same); return data[t].some(r => s.includes(same(r))); });
  $("tabs").innerHTML = Object.entries(TABLES).map(([k, t]) => `<button data-t="${k}" aria-pressed="${k === tab}">${t.label}（${data[k].length}）</button>`).join("") + `<button data-t="settings" aria-pressed="${tab === "settings"}">自社の値</button>`;
  $("add").hidden = !T || !!T.fixed;
  if (!T) {
    $("list").innerHTML = `<form id="sform" class="box"><p>規程に該当する条文があるときは、規程を優先します。</p><div class="two">${SETTINGS.map(([k, name, type, must]) => `<label>${name}<input id="s-${k}" value="${esc(data.settings[k] ?? "")}" ${must ? "required" : ""} ${type === "text" ? "" : `type="number" min="${k === "need" ? 1 : 0}" step="${type === "int" ? 1 : "any"}"`}></label>`).join("")}</div><div class="row"><button class="main">保存する</button></div></form>`;
    $("sform").onsubmit = e => { e.preventDefault(); commit({ ...data, settings: Object.fromEntries(SETTINGS.map(([k, , type]) => { const v = $("s-" + k).value.trim(); return [k, type === "text" ? v : v === "" ? null : +v]; })) }, "自社の値を保存しました"); };
    return;
  }
  $("list").innerHTML = data[tab].length ? `<table class="stack"><thead><tr>${T.cols.map(c => `<th>${HEAD[c]}</th>`).join("")}<th>操作</th></tr></thead><tbody>${data[tab].map(r =>
    `<tr>${T.cols.map(c => `<td>${cell(r, c)}</td>`).join("")}<td><button data-edit="${esc(r.id)}">編集</button>${T.fixed ? "" : `<button data-del="${esc(r.id)}">削除</button>`}</td></tr>`).join("")}</tbody></table>` : "<p>まだ登録がありません。</p>";
}
function commit(next, msg) {
  before = data; data = next; const ok = store(KEY, data === SAMPLE_DATA ? null : data);
  $("undo").hidden = false; $("edit").hidden = true; $("kmsg").textContent = msg + (ok ? "" : "（このブラウザには保存できないため、画面を閉じると消えます）");
  draw(); propose();
}
function openEdit(r) {
  const T = TABLES[tab]; editing = r ? r.id : null;
  $("etitle").textContent = `${T.label}を${r ? "編集" : "追加"}${T.fixed ? `：${r.name || r.type}` : ""}`;
  $("fields").innerHTML = T.fields.map(([k, name, type, must, opts]) => {
    const list = type === "method" ? data.methods.map(m => m.name) : opts, req = must ? "required" : "";
    const el = list ? `<select id="f-${k}" ${req}>${list.map(o => `<option value="${esc(o)}">${esc(o || "なし")}</option>`).join("")}</select>`
      : /area|pairs/.test(type) ? `<textarea id="f-${k}" rows="3" ${req}></textarea>`
      : `<input id="f-${k}" ${req} ${/number|int/.test(type) ? `type="number" min="0" step="${type === "int" ? 1 : "any"}"` : type === "month" ? `pattern="${MONTH.source.slice(1, -1)}" placeholder="2026-10" title="2026-10 の形で入力"` : ""}>`;
    return `<label${/area|pairs/.test(type) ? ' class="wide"' : ""}>${name}${must ? "・必須" : ""}${el}</label>`;
  }).join("");
  if (r) for (const [k] of T.fields) $("f-" + k).value = r[k] ?? "";
  $("edit").hidden = false; $("edit").scrollIntoView({ block: "start" }); $("f-" + T.fields[0][0]).focus();
}
$("edit").onsubmit = e => {
  e.preventDefault();
  const r = editing ? { ...data[tab].find(x => x.id === editing) } : { id: "u" + Date.now().toString(36) };
  for (const [k, , type] of TABLES[tab].fields) { const v = $("f-" + k).value.trim(); r[k] = /number|int/.test(type) ? (v === "" ? null : +v) : v; }
  if (tab === "rules") { if (r.kind !== "相見積") r.quotes = null; if (r.kind !== "随意契約") r.cond = ""; }
  const next = { ...data, [tab]: editing ? data[tab].map(x => x.id === editing ? r : x) : [...data[tab], r] }, bad = check(next);
  if (bad) { $("kmsg").textContent = "保存できません：" + bad; $("kmsg").scrollIntoView({ block: "center" }); return; }
  commit(next, editing ? "変更を保存しました" : "追加しました");
};
$("tabs").onclick = e => { const t = e.target.dataset.t; if (t) { tab = t; $("edit").hidden = true; draw(); } };
$("list").onclick = e => {
  const { edit, del } = e.target.dataset;
  if (edit) openEdit(data[tab].find(r => r.id === edit));
  if (del) commit({ ...data, [tab]: data[tab].filter(r => r.id !== del) }, "削除しました");
};
$("add").onclick = () => openEdit();
$("cancel").onclick = () => $("edit").hidden = true;
$("undo").onclick = () => { commit(before, "元に戻しました"); $("undo").hidden = true; };
$("reset").onclick = () => commit(SAMPLE_DATA, "サンプルに戻しました");
$("exp").onclick = () => copy(JSON.stringify(data, null, 2), $("kmsg"));
$("impb").onclick = () => $("imp").click();
$("imp").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  let d; try { d = upgrade(JSON.parse(await f.text())); } catch { d = null; }
  const bad = check(d);
  if (bad) { $("kmsg").textContent = "読み込めませんでした：" + bad; return; }
  commit({ settings: d.settings, ...Object.fromEntries(Object.keys(TABLES).map(t => [t, d[t].map((r, i) => ({ ...r, id: t === "methods" ? r.id : `${t}${i}` }))])) }, "JSON の内容に置き換えました");
};

// ---- 評価の計算 ----
const EXAMPLE = { years: 1, price: 50, formula: "比例", plan: 5000, list: [["A社", 4800, 86.67], ["B社", 4200, 73.33], ["C社", 3900, 63.33]].map(([name, init, rate]) => ({ name, init, annual: 0, sw: 0, end: 0, rate })), b: { cur: 1200, next: 1050, cost: 300, years: 3 }, i: { last: 1000, now: 1100, ms: 40, mc: 10, ls: 35, lc: 5 } };
const COLS = [["name", "取引先"], ["init", "初期費用（万円）"], ["annual", "年間費用（万円）"], ["sw", "切替費用（万円）"], ["end", "終了費用（万円）"], ["rate", "技術の得点率（%）"]];
const savedCalc = load(CALC);
let calc = savedCalc && Array.isArray(savedCalc.list) && savedCalc.b && savedCalc.i ? savedCalc : structuredClone(EXAMPLE);
const man = v => `${(+v).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円`;
function calcForm() {
  for (const k of ["years", "price", "formula", "plan"]) $("c-" + k).value = calc[k];
  for (const g of ["b", "i"]) for (const k in EXAMPLE[g]) $(`${g}-${k}`).value = calc[g][k];
  $("vrows").innerHTML = calc.list.map((v, i) => `<div class="vrow">${COLS.map(([k, name]) => `<label>${name}<input data-i="${i}" data-k="${k}" value="${esc(v[k])}" ${k === "name" ? "" : `type="number" min="0" ${k === "rate" ? 'max="100"' : ""} step="any"`}></label>`).join("")}<button type="button" data-x="${i}" aria-label="${esc(v.name || "この取引先")}を削除">削除</button></div>`).join("");
}
function calcOut() {
  const n = (v, d = 0) => v !== "" && Number.isFinite(+v) ? +v : d, years = Math.max(1, n(calc.years, 1)), price = Math.min(100, Math.max(0, n(calc.price, 40))), S = data.settings;
  $("c-planl").hidden = calc.formula !== "加算";
  const r = Engine.score(calc.list, { years, price, formula: calc.formula, plan: Math.max(1, n(calc.plan, 1)) }), f1 = x => x.toFixed(1), div = calc.formula === "除算";
  if (r.rows.length < 2) $("cout").innerHTML = "<p>費用を入れた取引先が2社以上になると、順位を計算します。</p>";
  else {
    const rank = r.main.scores.map(s => 1 + r.main.scores.filter(x => x > s + 0.005).length), same = r.table.every(t => t.best.join() === r.main.best.join());
    $("cout").innerHTML = `<table class="stack"><thead><tr><th>取引先</th><th>総費用（${years}年）</th><th>${div ? "1,000万円あたりの技術点" : "総合点"}</th><th>順位</th><th>確認</th></tr></thead><tbody>${r.rows.map((v, i) => `<tr><td><b>${esc(v.name || "名称なし")}</b></td><td>${man(v.total)}</td><td>${f1(r.main.scores[i])}</td><td>${rank[i]}位</td><td>${v.low * 100 >= S.low - 1e-9 ? `<mark>安すぎないか確認</mark>他社平均より${f1(v.low * 100)}%安い。前提の漏れ、数量の誤り、再委託先の条件を確かめる` : "―"}</td></tr>`).join("")}</tbody></table>`
      + (div ? "" : `<table class="stack"><thead><tr><th>技術：価格</th>${r.rows.map(v => `<th>${esc(v.name || "名称なし")}</th>`).join("")}<th>1位</th></tr></thead><tbody>${r.table.map(t => `<tr><td>${100 - t.price}：${t.price}</td>${t.scores.map(s => `<td>${f1(s)}</td>`).join("")}<td><b>${esc(t.best.join("、"))}</b></td></tr>`).join("")}</tbody></table>
        <p><b>${same ? "価格の配点を±10点動かしても1位は替わりません。" : "価格の配点を±10点動かすと1位が替わります。"}</b>${same ? "" : "総合点だけで決めず、価格の差で何が得られるかを決裁者に示してください。"}</p>`);
  }
  const b = calc.b, y = n(b.years, 1), e = Engine.breakeven(n(b.cur), n(b.next), n(b.cost), y);
  $("bout").textContent = e.back === null ? "新規先の年額が現行先以上のため、切替費用は回収できません。" : `${y}年で差し引き${man(e.net)}。切替費用の回収に${e.back.toFixed(1)}年かかります。${e.net <= 0 ? "この年数では切り替える利点がありません。" : ""}`;
  const x = calc.i, rest = 100 - n(x.ms) - n(x.ls), base = Engine.indexed(n(x.last), [{ share: n(x.ms), change: n(x.mc) }, { share: n(x.ls), change: n(x.lc) }]), diff = n(x.now) - base, pct = base ? diff / base * 100 : 0;
  $("iout").textContent = rest < 0 ? "割合の合計が100%を超えています。" : !base ? "前回単価を入れてください。" : `目安は${base.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}円（その他${rest}%は横ばい）。提示単価との差は${diff.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}円（${pct.toFixed(1)}%）で、${pct > S.gap ? `許容する${S.gap}%を超えています。理由の説明を求めてください。` : `許容する${S.gap}%以内です。`}`;
}
$("calc").oninput = e => {
  const { i, k } = e.target.dataset, id = e.target.id;
  if (k) calc.list[i][k] = e.target.value; else { const [g, key] = id.split("-"); if (g === "c") calc[key] = e.target.value; else calc[g][key] = e.target.value; }
  store(CALC, calc); calcOut();
};
$("vrows").onclick = e => { const x = e.target.dataset.x; if (x !== undefined) { calc.list.splice(+x, 1); store(CALC, calc); calcForm(); calcOut(); } };
$("vadd").onclick = () => { calc.list.push({ name: `${calc.list.length + 1}社目`, init: "", annual: "", sw: "", end: "", rate: "" }); store(CALC, calc); calcForm(); calcOut(); };
$("vreset").onclick = () => { calc = structuredClone(EXAMPLE); store(CALC, null); calcForm(); calcOut(); };
for (const id of ["cform", "bform", "iform"]) $(id).onsubmit = e => e.preventDefault();

// ---- 起動 ----
function route() {
  const v = { "#data-view": "data", "#calc-view": "calc" }[location.hash] || "plan";
  for (const id of ["plan", "calc", "data"]) $(id).hidden = id !== v;
  if (v === "calc") calcOut();
  document.querySelectorAll("nav a").forEach(a => a.hash === `#${v}-view` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
}
calcForm();
addEventListener("hashchange", route); route();
const labels = new MutationObserver(() => { for (const t of document.querySelectorAll("table.stack")) for (const r of t.tBodies[0].rows) [...r.cells].forEach((c, i) => c.dataset.l = t.rows[0].cells[i]?.textContent || ""); });
labels.observe(document.querySelector("main"), { childList: true, subtree: true });
draw();
const draft = load(DRAFT);
if (draft && "category" in draft) { // 旧版の入力を今の項目に合わせる
  if (draft.spec === "一部調整あり") draft.adjust = "あり";
  draft.spec = { 標準品: "確定", 一部調整あり: "確定" }[draft.spec] || draft.spec; draft.annual = draft.currentAmount;
}
if (draft && draft.item) { fill(draft); propose(); } else usePreset(0);
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname))
  fetch("api/status").then(r => r.json()).then(s => { $("ai").hidden = $("ainote").hidden = !s.ai; }).catch(() => {});
}
