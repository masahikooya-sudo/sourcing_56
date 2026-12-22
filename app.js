{
const $ = id => document.getElementById(id), esc = Engine.esc;
const KEY = "sourcing56.data", DRAFT = "sourcing56.form";
const FIELDS = ["title", "item", "category", "qty", "budget", "due", "spec", "repeat", "special", "vendors", "known", "incumbent", "currentAmount", "contractEnd", "auto", "notice", "lockin", "memo"];
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// データの種類ごとの入力欄。[項目, 表示名, 種類, 必須, 選択肢・説明]
const TABLES = {
  rules: { label: "社内規程", cols: ["kind", "doc", "range", "text"], fields: [
    ["kind", "種類", "select", 1, ["相見積", "例外承認", "随意契約", "契約更新", "決裁"]], ["doc", "文書名", "text", 1], ["clause", "条番号", "text", 1], ["date", "改定（年-月）", "month", 1],
    ["min", "金額：以上（万円）", "number"], ["max", "金額：未満（万円、上限なしは空欄）", "number"], ["quotes", "必要社数（相見積のみ）", "int"], ["cond", "認められる条件（随意契約のみ）", "select", 0, ["", "少額", "1社限定", "緊急"]],
    ["approver", "承認者・決裁者", "text"], ["text", "本文", "area", 1]] },
  cases: { label: "過去案件", cols: ["name", "method", "replies", "note"], fields: [
    ["name", "案件名", "text", 1], ["item", "品目", "text", 1], ["category", "カテゴリ", "text", 1], ["amount", "金額（万円）", "number", 1], ["method", "手法", "method", 1], ["asked", "依頼社数", "int"], ["answered", "回答社数", "int"],
    ["weeks", "期間（週）", "number", 1], ["date", "完了（年-月）", "month", 1], ["result", "結果", "select", 1, ["成功", "課題あり"]], ["note", "振り返り（手法を選んだ理由、よかった点、困った点）", "area", 1]] },
  methods: { label: "手法の型", fixed: true, cols: ["name", "fit", "steps", "caution"], fields: [
    ["doc", "資料名", "text", 1], ["date", "時点（年-月）", "month", 1], ["min", "成立に必要な社数の目安", "int", 1], ["fit", "向いている条件", "area", 1], ["steps", "手順（「手順:週数」を読点で区切る）", "pairs", 1], ["caution", "注意点", "area"]] },
  evals: { label: "評価の型", fixed: true, cols: ["spec", "type", "items", "note"], fields: [
    ["type", "評価の種類", "select", 1, ["価格評価", "総合評価"]], ["doc", "資料名", "text", 1], ["date", "時点（年-月）", "month", 1], ["items", "評価項目（「項目:配点」を読点で区切る。合計100点）", "pairs", 1], ["note", "進め方", "area", 1]] },
};
const HEAD = { kind: "種類", doc: "文書", range: "金額", text: "本文", name: "名称", method: "手法・結果", replies: "回答・期間", note: "振り返り・進め方", fit: "向いている条件", steps: "手順", caution: "注意点", spec: "仕様", type: "評価", items: "配点" };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
// 登録データの形を確かめる。問題があれば説明を返す
function check(d) {
  if (!d || typeof d !== "object") return "JSON の形式が違います";
  for (const [t, { label, fields }] of Object.entries(TABLES)) {
    if (!Array.isArray(d[t])) return `「${label}」（${t}）がありません`;
    if (TABLES[t].fixed && SAMPLE_DATA[t].some(s => !d[t].some(r => r && (t === "methods" ? r.id === s.id && r.name === s.name : r.spec === s.spec)))) return `「${label}」に足りない型があります`;
    for (const [i, r] of d[t].entries()) for (const [k, name, type, must, opts] of fields) {
      const v = r?.[k], empty = v === undefined || v === null || v === "", at = `「${label}」${i + 1} 件目の「${name}」`;
      if (empty) { if (must || (r && t === "rules" && ((k === "quotes" && r.kind === "相見積") || (k === "cond" && r.kind === "随意契約") || (k === "approver" && r.kind === "決裁")))) return `${at}がありません`; continue; }
      if (typeof v === "object" || (/number|int/.test(type) && !(Number.isFinite(+v) && +v >= 0)) || (type === "month" && !MONTH.test(v)) || (type === "select" && !opts.includes(v)) || (type === "method" && !SAMPLE_DATA.methods.some(m => m.name === v)) || (type === "pairs" && !pairsOK(v, k))) return `${at}の形式が違います`;
    }
  }
  return "";
}
const pairsOK = (s, k) => { const p = Engine.pairs(s); return p.length && p.length === String(s).split(/[、,，]/).length && (k !== "items" || p.reduce((a, x) => a + x.n, 0) === 100); };

const saved = load(KEY);
let data = saved && !check(saved) ? saved : SAMPLE_DATA, before = null, tab = "rules", editing = null, current = "", run = 0, preset = null;

// ---- 提案 ----
const form = () => Object.fromEntries(FIELDS.map(k => [k, $(k).disabled ? "" : $(k).value.trim()]));
const valid = () => { $("known").setCustomValidity($("known").value && $("vendors").value && +$("known").value > +$("vendors").value ? "候補の社数以下にしてください" : ""); return $("ask").reportValidity(); };
function show(md, msg) { current = md; $("answer").innerHTML = Engine.render(md); $("msg").textContent = msg; }
function bars(r) {
  const list = [r.first, r.second].filter(Boolean), left = r.left === null ? null : Math.max(0, r.left);
  const max = Math.max(1, left ?? 0, ...list.map(o => o.weeks)) * 1.02;
  $("bars").innerHTML = list.map((o, i) => `<div class="bar"><span><b>${o === r.first ? "第1案" : "第2案"}</b> ${esc(o.name)}<br>約${o.weeks}週間${o.late ? "・間に合わない" : ""}${o.block.length ? "・例外承認が必要" : ""}</span><span class="track">${o.steps.map(s => `<i style="width:${s.n / max * 100}%" title="${esc(s.name)} ${s.n}週間"></i>`).join("")}${o.weeks > o.std ? `<i class="over" style="width:${(o.weeks - o.std) / max * 100}%" title="過去の実績で延びた分 ${o.weeks - o.std}週間"></i>` : ""}${left === null ? "" : `<u style="left:${left / max * 100}%"></u>`}</span></div>`).join("")
    + `<p class="note">${left === null ? "希望納期を入れると、期限と比べられます。" : `赤い線が期限（${esc(r.limit.why)}、約${r.left}週間後）。`}${list.some(o => o.weeks > o.std) ? "斜線は過去の実績で延びた分。" : ""}</p>`;
}
function propose() {
  run++; // 実行中の AI の提案があれば結果を捨てる
  const r = Engine.propose(form(), data);
  bars(r); $("bars").hidden = $("others").hidden = false;
  $("all").innerHTML = `<table class="stack"><thead><tr><th>手法</th><th>判定</th><th>期間</th><th>理由</th></tr></thead><tbody>${r.options.map(o =>
    `<tr><td>${esc(o.name)}</td><td>${o === r.first ? "第1案" : o === r.second ? "第2案" : o.skip ? "対象外" : o.block.length ? "例外承認が必要" : o.late ? "間に合わない" : "見送り"}</td><td>約${o.weeks}週間</td><td>${esc(o.skip || [...o.block, ...(o.late ? [o.warn[0]] : []), ...o.why].join("。") || "ほかの案のほうが条件に合う")}</td></tr>`).join("")}</tbody></table>`;
  $("expect").hidden = preset === null;
  if (preset !== null) $("expect").textContent = `期待する動き：${PRESETS[preset].expect}`;
  show(r.markdown, "登録データと規程の条件から判定しました");
  return r;
}
async function askAI() {
  if (!valid()) return;
  const f = form(), r = propose(), me = ++run;
  $("ai").disabled = true; $("msg").textContent = "AI が提案を作成しています…（下は登録データからの判定）";
  try {
    const records = { rules: data.rules, cases: r.past.map(({ w, near, rel, ...c }) => ({ ...c, 今回との関係: rel })), methods: data.methods, evals: data.evals, 期限まで: r.limit ? { 期限: Engine.iso(r.limit.d), 理由: r.limit.why, 週数: r.left } : null };
    const res = await fetch("api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ form: f, records }) });
    const d = await res.json();
    if (me === run) {
      if (res.ok) { $("bars").hidden = $("others").hidden = true; show(d.markdown, "AI による提案です。規程と根拠を確認してから使ってください。"); }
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
$("examples").innerHTML = PRESETS.map((p, i) => `<button type="button" data-i="${i}">${esc(p.q)}</button>`).join("");
$("examples").onclick = e => { const i = e.target.dataset.i; if (i !== undefined) { usePreset(+i); toResult(); } };

// ---- データ ----
const yen = v => (+v).toLocaleString("ja-JP");
const cell = (r, c) => c === "doc" ? `${esc(r.doc)}<br>${esc(r.clause)}`
  : c === "range" ? (r.min ? `${yen(r.min)}万円以上` : "") + (r.max ? `${yen(r.max)}万円未満` : "") || "すべて"
  : c === "kind" ? `<mark>${esc(r.kind)}</mark>${r.quotes ? `<br>${esc(r.quotes)}社以上` : ""}${r.cond ? `<br>${esc(r.cond)}` : ""}${r.approver ? `<br>${esc(r.approver)}` : ""}`
  : c === "method" ? `${esc(r.method)}<br><mark>${esc(r.result)}</mark>`
  : c === "replies" ? `${r.asked ? `依頼${esc(r.asked)}社・` : ""}回答${esc(r.answered ?? "不明")}社<br>${esc(r.weeks)}週間`
  : c === "name" && tab === "cases" ? `${esc(r.name)}<br><small>${esc(r.item)}・${yen(r.amount)}万円・${esc(r.date)}</small>` : esc(r[c]);
function draw() {
  const T = TABLES[tab], sel = (id, key) => $(id).innerHTML = [...new Set(data.cases.map(c => c[key]))].map(x => `<option value="${esc(x)}">`).join("");
  sel("items", "item"); sel("cats", "category");
  $("sample").hidden = !Object.keys(TABLES).some(t => { const same = r => JSON.stringify({ ...r, id: 0 }), s = SAMPLE_DATA[t].map(same); return data[t].some(r => s.includes(same(r))); });
  $("tabs").innerHTML = Object.entries(TABLES).map(([k, t]) => `<button data-t="${k}" aria-pressed="${k === tab}">${t.label}（${data[k].length}）</button>`).join("");
  $("add").hidden = !!T.fixed;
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
  $("etitle").textContent = `${T.label}を${r ? "編集" : "追加"}${T.fixed ? `：${r.name || r.spec}` : ""}`;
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
  let d; try { d = JSON.parse(await f.text()); } catch { d = null; }
  const bad = check(d);
  if (bad) { $("kmsg").textContent = "読み込めませんでした：" + bad; return; }
  commit(Object.fromEntries(Object.keys(TABLES).map(t => [t, d[t].map((r, i) => ({ ...r, id: t === "methods" ? r.id : `${t}${i}` }))])), "JSON の内容に置き換えました");
};

// ---- 起動 ----
function route() {
  const k = location.hash === "#data-view";
  $("plan").hidden = k; $("data").hidden = !k;
  document.querySelectorAll("nav a").forEach(a => (a.hash === "#data-view") === k ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
}
addEventListener("hashchange", route); route();
const labels = new MutationObserver(() => { for (const t of document.querySelectorAll("table.stack")) for (const r of t.tBodies[0].rows) [...r.cells].forEach((c, i) => c.dataset.l = t.rows[0].cells[i]?.textContent || ""); });
labels.observe(document.querySelector("main"), { childList: true, subtree: true });
draw();
const draft = load(DRAFT);
if (draft && draft.item) { fill(draft); propose(); } else usePreset(0);
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname))
  fetch("api/status").then(r => r.json()).then(s => { $("ai").hidden = $("ainote").hidden = !s.ai; }).catch(() => {});
}
