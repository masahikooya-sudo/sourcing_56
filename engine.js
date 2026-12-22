// 手法の判定と提案の組み立て。AI を使わず、入力と登録データにある内容だけを prompt.md の出力形式で返す。
const Engine = (() => {
  const SPECS = ["標準品", "一部調整あり", "未確定"], LEVELS = ["低い", "中くらい", "高い"];
  const DAY = 864e5;
  const has = v => v !== null && v !== undefined && v !== "";
  const num = v => has(v) && Number.isFinite(+v) ? +v : null;
  const yen = v => `${(+v).toLocaleString("ja-JP")}万円`;
  const norm = s => String(s ?? "").normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const toDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const fmt = d => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const uniq = a => [...new Set(a.filter(Boolean))];
  const inRange = (r, a) => a !== null && a >= (num(r.min) ?? 0) && (num(r.max) === null || a < +r.max);
  const pairs = s => String(s || "").split(/[、,，]/).map(x => { const i = x.search(/[:：][^:：]*$/); return i < 0 ? null : { name: x.slice(0, i).trim(), n: +x.slice(i + 1).normalize("NFKC") }; }).filter(x => x && x.name && x.n > 0);
  // 月を引く。月末は繰り越さない（5月31日の3か月前は2月末）
  const minusMonths = (d, n) => { const r = new Date(d.getFullYear(), d.getMonth() - n, 1); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r; };

  // 同じ品目 > 同じカテゴリの順に過去案件を選ぶ。どちらも違う案件は使わない
  function similar(f, cases, amount) {
    const item = norm(f.item), cat = norm(f.category);
    return cases.map(c => {
      const ci = norm(c.item), same = item && ci && (ci === item || (Math.min(ci.length, item.length) > 1 && (ci.includes(item) || item.includes(ci)))), sameCat = cat && norm(c.category) === cat;
      const near = amount > 0 && +c.amount > 0 && c.amount / amount <= 3 && amount / c.amount <= 3;
      return { ...c, near, rel: same ? "同じ品目" : "同じカテゴリ", w: same ? 2 : sameCat ? 1 : 0 };
    }).filter(c => c.w).sort((a, b) => b.w - a.w || b.near - a.near || String(b.date).localeCompare(String(a.date)));
  }

  function analyze(f, data, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const amount = num(f.budget), n = num(f.vendors), known = num(f.known), spec = f.spec || "", incumbent = !!f.incumbent;
    const rules = data.rules || [], pick = k => rules.filter(r => r.kind === k && inRange(r, amount));
    const quote = pick("相見積").sort((a, b) => b.quotes - a.quotes)[0] || null, need = quote ? +quote.quotes : null;
    const topNeed = Math.max(0, ...rules.filter(r => r.kind === "相見積").map(r => +r.quotes || 0));
    const exception = pick("例外承認")[0] || null, approval = pick("決裁")[0] || null;
    const direct = rules.filter(r => r.kind === "随意契約" && (r.cond === "少額" ? inRange(r, amount) : r.cond === f.special && (inRange(r, amount) || (amount === null && !num(r.min) && num(r.max) === null))))
      .sort((a, b) => !!a.approver - !!b.approver)[0] || null;
    const renewRule = pick("契約更新")[0] || null;
    // 期限：納期と、自動更新を止められる最終日の早いほう
    const due = toDate(f.due), end = incumbent ? toDate(f.contractEnd) : null, notice = num(f.notice), auto = incumbent && f.auto === "あり";
    const stop = end && auto ? minusMonths(end, notice ?? 0) : end;
    const limits = [due && { d: due, why: "希望納期" }, stop && { d: stop, why: auto ? (notice === null ? "契約満了日。解約通知の期限は未確認" : "自動更新の解約通知期限") : "現行契約の満了日" }].filter(Boolean).sort((a, b) => a.d - b.d);
    const limit = limits[0] || null, left = limit ? Math.floor((limit.d - today) / DAY / 7) : null;
    const past = similar(f, data.cases || [], amount);
    const poor = past.filter(c => c.method === "相見積" && has(c.answered) && ((need && c.answered < need) || (+c.asked > 0 && c.answered / c.asked <= 0.5)));
    const short = need !== null && n !== null && n < need;

    const options = (data.methods || []).map(m => {
      const steps = pairs(m.steps), std = steps.reduce((s, x) => s + x.n, 0), mine = past.filter(c => c.method === m.name);
      const took = mine.length ? Math.max(...mine.map(c => +c.weeks || 0)) : 0, weeks = Math.max(std, took);
      const why = [], warn = [], block = [], refs = []; let score = 0, skip = "";
      const add = (p, t) => { score += p; if (t) why.push(t); };
      const min = num(m.min) ?? 0, needsQuotes = ["competitive", "volume", "auction"].includes(m.id);
      if (needsQuotes) {
        if (need === null) warn.push(amount === null ? "予算が未入力のため、必要社数は規程の確認が必要" : "必要社数の規程が見つからないため、規程の確認が必要");
        else refs.push(quote);
        if (short) { block.push(`規程の必要社数（${need}社以上）に対し、候補が${n}社`); if (exception) refs.push(exception); }
        if (n === null) warn.push("候補取引先の数が未入力。依頼できる社数を先に確認する");
        else if (n < min) skip = `候補が${n}社で、成立の目安（${min}社）に足りない`;
        else if (!short && need !== null) add(2, `候補が${n}社あり、規程の必要社数（${need}社以上）を満たせる`);
        if (poor.length) add(-3);
      }
      switch (m.id) {
        case "competitive":
          add(3); if (spec === "標準品") add(2, "仕様が標準化されていて、同じ条件で価格を比べられる"); if (spec === "一部調整あり") add(1, "仕様の大枠が決まっていて、条件をそろえて見積を依頼できる");
          if (spec === "未確定") { add(-3); warn.push("仕様が未確定のままでは、見積の前提がそろわない"); }
          if (incumbent) why.push("現行取引先の価格と条件が妥当かを、他社と比べて確かめられる"); break;
        case "rfi":
          add(1); if (spec === "未確定") add(4, "仕様が固まっていないため、先に情報を集めて要件を決められる"); if (spec === "一部調整あり") add(1, "提案を受けて、調整が必要な仕様を詰められる");
          if (short) add(3, `候補が${n}社のため、必要な${need}社に届くよう候補を広げられる`);
          if (n === null) add(1, "候補の数が分からないため、対応できる取引先を探すところから始められる");
          if (poor.length) add(4, `過去の「${poor[0].name}」は${has(poor[0].asked) ? `${poor[0].asked}社に依頼して` : ""}${poor[0].answered}社の回答だったため、先に対応可否を確かめられる`);
          if (need !== null) { refs.push(quote); warn.push(`RFP の段階で${need}社以上そろうかを確認する。そろわない場合は${exception ? `${exception.approver || "規程に定める承認者"}の例外承認が必要` : "例外の扱いについて規程の確認が必要"}`); }
          else warn.push("RFP で必要な社数は、規程の確認が必要"); break;
        case "public":
          add(0, "候補の取引先を限定せずに募集できる"); if (short) add(2, `候補が${n}社のため、必要な${need}社に届くよう新しい取引先を募れる`); if (need !== null && need === topNeed) add(1);
          if (spec === "未確定") { add(-2); warn.push("仕様が未確定のままでは、応募の条件を示せない"); }
          if (need !== null) refs.push(quote); break;
        case "direct":
          if (direct) { refs.push(direct); add({ 緊急: 9, "1社限定": 9, 少額: 6 }[direct.cond] || 6, { 緊急: "緊急の事情があり、規程で随意契約が認められる", "1社限定": "供給できる取引先が1社に限られ、規程で随意契約が認められる", 少額: "予定金額が小さく、規程で随意契約が認められる" }[direct.cond]); if (direct.approver) warn.push(`${direct.approver}の承認が必要`); }
          else skip = amount === null || !rules.some(r => r.kind === "随意契約") ? "認められる条件に当たるか、規程の確認が必要" : "規程で認められる条件に当たらない"; break;
        case "renew":
          if (!incumbent) { skip = "現行契約がない"; break; }
          add(3, `現行取引先（${f.incumbent}）との契約を続けるため、移行の負担がない`);
          if (f.lockin === "高い") add(3, "切替が難しく、現行契約を生かすほうがリスクが小さい"); if (f.lockin === "中くらい") add(1); if (f.lockin === "低い") add(-1);
          if (auto) add(2, "自動更新の前に条件を見直せる");
          if (spec === "未確定") { add(-3); warn.push("要件が大きく変わる場合は、更新では対応できないことがある"); }
          if (renewRule) refs.push(renewRule);
          else if (!direct && need > 1) { block.push(`現行取引先だけとの交渉を認める規程が見つからない（必要社数は${need}社以上）`); refs.push(quote); if (exception) refs.push(exception); }
          else if (direct) refs.push(direct);
          else warn.push("現行取引先だけとの更新交渉が認められるか、規程の確認が必要"); break;
        case "volume":
          if (f.repeat !== "繰り返し") { skip = "繰り返し購入する案件ではない"; break; }
          add(6, "繰り返し購入するため、数量をまとめて単価を交渉できる"); if (spec === "未確定") add(-4); break;
        case "auction":
          if (spec !== "標準品") { skip = "仕様が標準化されていないと、価格だけで競えない"; break; }
          add(4, "仕様が同じため、価格だけで競ってもらえる"); if (need !== null && need === topNeed) add(1); break;
        default: add(1);
      }
      for (const c of mine.slice(0, 1)) { // 直近・最も近い1件だけを点数に使う
        if (c.result === "成功") add(c.w, `${c.rel}の過去案件「${c.name}」（${c.date}）でうまくいっている`);
        else { add(-c.w); warn.push(`過去の「${c.name}」（${c.date}）では課題があった：${String(c.note || "").replace(/。$/, "")}`); }
      }
      if (took > std) warn.push(`標準は${std}週間だが、過去の類似案件では${took}週間かかった`);
      if (m.caution) warn.push(m.caution);
      const late = left !== null && weeks > left;
      if (late) { score -= 6; warn.unshift(`${weeks}週間の見込みに対し、期限（${limit.why}）${left < 0 ? "をすでに過ぎている" : `まで約${left}週間`}。間に合わないため、期限の調整か手順の短縮が必要`); }
      return { ...m, steps, std, took, weeks, why, warn, block, refs: uniq(refs), score, skip, late, past: mine };
    });
    const usable = options.filter(o => !o.skip).sort((a, b) => !!a.block.length - !!b.block.length || a.late - b.late || b.score - a.score);
    // 第1案は規程に反しないものだけ。第2案に例外承認が必要な案が来ることはある
    const first = usable.find(o => !o.block.length) || null;
    const second = usable.filter(o => o !== first).sort((a, b) => b.score - a.score)[0] || null;
    return { f, today, amount, n, known, spec, incumbent, quote, need, exception, approval, direct, renewRule, due, end, auto, notice, stop, limits, limit, left, past, poor, short, options, first, second };
  }

  const ref = r => `${r.doc} ${r.clause}`;
  const K = "【社内規程】", J = "【実績データ】", P = "【P&Dノウハウ】";
  function count(a, o) {
    const { n, need } = a;
    if (!o) return "手法が決まってから検討する";
    if (["direct", "renew"].includes(o.id)) return `1社（${o.id === "renew" ? a.f.incumbent : "交渉先"}）。${o.id === "renew" ? "価格の妥当性を確かめるため、公開価格や過去の見積も参照する" : "選んだ理由を理由書に残す"}`;
    if (o.id === "public") return "応募者数の上限は設けず、参加資格で絞る";
    const rate = a.past.find(c => +c.asked > 0 && has(c.answered)), floor = Math.max(need || 0, num(o.min) || 0);
    if (!floor) return "規程の必要社数を確認してから決める";
    let want = floor + 1, why = "辞退に備えて必要な数より1社多くする";
    if (rate && +rate.answered > 0) { want = Math.max(floor, Math.ceil(floor * rate.asked / rate.answered)); why = `過去の「${rate.name}」は${rate.asked}社中${rate.answered}社の回答だったため、同じ割合を見込む`; }
    const base = `${want}社に依頼し、${floor}社以上の回答を目指す（${why}）`;
    if (n !== null && n < want) return `${base}。現在の候補は${n}社のため、${o.id === "rfi" ? "RFI で" : ""}${want - n}社以上の追加を目指す`;
    return base;
  }
  const switchRisk = a => `移行費用（データ移行・設定・並行稼働など）、品質（使い勝手や水準の変化）、納期（移行の遅れ・契約の空白期間）を確認する。切替の難しさは${a.f.lockin ? `「${a.f.lockin}」` : "未入力のため確認が必要"}`;

  function propose(f, data, now) {
    const a = analyze(f, data, now), { first: x, second: y, n, need, limit, left } = a, L = [];
    const cell = s => String(s).replace(/\|/g, "／").replace(/\s*\n\s*/g, " "), row = (...c) => L.push(`| ${c.map(cell).join(" | ")} |`);
    L.push("## 案件の特性", "| 観点 | 評価 | 根拠 |", "|---|---|---|");
    row("金額規模", a.amount === null ? "不明" : need !== null ? `${yen(a.amount)}（${need}社以上の見積が必要）` : `${yen(a.amount)}`, a.amount === null ? "予算が未入力" : [a.quote ? `${K}${ref(a.quote)}` : a.direct ? `${K}${ref(a.direct)}` : "必要社数は規程の確認が必要", a.approval ? `決裁は${a.approval.approver}（${ref(a.approval)}）` : "決裁者は規程の確認が必要"].join("。"));
    row("仕様の標準化の度合い", { 標準品: "高い", 一部調整あり: "中くらい", 未確定: "低い" }[a.spec] || "不明", a.spec ? `案件情報「${a.spec}」` : "未入力。品目の特性は No.55 で確認する");
    row("候補取引先の数", n === null ? "不明" : `${n}社${a.short ? "（不足）" : ""}`, n === null ? "未入力。取引先マスタで確認する" : `${J}案件情報${a.known !== null ? `。うち取引実績あり${a.known}社` : ""}`);
    row("緊急度", left === null ? "不明" : left < 0 ? "期限を過ぎている" : left < 6 ? `高い（約${left}週間）` : left < 12 ? `中くらい（約${left}週間）` : `低い（約${left}週間）`, limit ? `${fmt(limit.d)}（${limit.why}）` : "希望納期が未入力");
    row("切替の難しさ", a.incumbent ? f.lockin || "不明" : "対象外", a.incumbent ? `現行取引先：${f.incumbent}${num(f.currentAmount) !== null ? `（${yen(f.currentAmount)}）` : ""}${a.end ? `、満了日 ${fmt(a.end)}` : ""}${f.auto ? `、自動更新${f.auto}` : ""}` : "現行契約の入力なし");

    const steps = o => (o.steps.length ? o.steps.map((s, i) => `${i + 1}. ${s.name}（${s.n}週間）`).join(" → ") : "手順が未登録") + `。合計 約${o.std}週間${o.took > o.std ? `（過去の実績では${o.took}週間）` : ""}`;
    const exc = o => o.block.length ? `${o.block.join("。")}。この案を進めるには${a.exception ? `、${a.exception.approver || "規程に定める承認者"}の例外承認が必要（${ref(a.exception)}）` : "、例外承認の規程の確認が必要"}` : "";
    const risk = o => a.incumbent && o.id !== "renew" ? `現行取引先から切り替わる場合のリスク：${switchRisk(a)}` : "";
    const notes = o => {
      const w = uniq([exc(o), ...o.warn, risk(o)]);
      if (a.auto) w.push(a.notice === null ? "現行契約は自動更新。解約通知の期限を契約書で確認する" : `現行契約は自動更新。${fmt(a.stop)}までに更新するかどうかを通知する`);
      return w;
    };
    L.push("", "## 提案する手法");
    if (x) {
      L.push(`### 第1案：${x.name}`, `- 理由：${uniq([...x.why, x.why.length ? "" : x.fit]).join("。")}`, `- 進め方：${steps(x)}`, `- 注意点：${notes(x).join("。")}`);
      if (limit === null) L.push("- 期間の確認：希望納期が未入力のため、間に合うか判断できない");
      else if (!x.late) L.push(`- 期間の確認：約${x.weeks}週間の見込みで、期限（${fmt(limit.d)}、${limit.why}）まで約${left}週間のため間に合う。契約後の納入・移行にかかる日数は別に確認する`);
    } else L.push("### 第1案：規程の確認が必要", "- 理由：登録された規程の範囲で進められる手法が見つからない");
    if (y) {
      const good = uniq([...y.why, x && y.weeks < x.weeks ? `第1案より約${x.weeks - y.weeks}週間短い` : ""]);
      const bad = uniq([exc(y), x && y.weeks > x.weeks ? `第1案より約${y.weeks - x.weeks}週間長い` : "", ...y.warn, risk(y)]);
      L.push("", `### 第2案：${y.name}`, `- 理由：${y.fit}場合に向く`, `- 進め方：${steps(y)}`, `- 第1案と比べた長所：${good.join("。") || "特になし"}`, `- 第1案と比べた短所：${bad.join("。") || "特になし"}`);
    }
    L.push("", "## 依頼先の選び方", `- 社数：${count(a, x)}`,
      `- 選定の観点：${uniq(["必須要件に対応できるか", "取扱範囲と対応地域", f.item && `「${f.item}」の納入実績`, limit && "期限までに対応できるか", a.known !== null && n !== null && n > a.known ? `取引実績のない${n - a.known}社は、信用情報と取引条件を先に確認` : ""]).join("、")}`,
      `- 現行取引先の扱い：${!a.incumbent ? "現行契約の入力がないため対象外" : x && x.id === "renew" ? `${f.incumbent}と交渉する。条件が合わない場合に備えて第2案の準備も進める` : `${f.incumbent}も依頼先に含め、他社と同じ条件で見積を取る。切り替える場合は移行費用も含めて比べる`}`);
    const solo = x && ["direct", "renew"].includes(x.id), ev = (data.evals || []).find(e => e.spec === a.spec);
    L.push("", "## 評価の方法");
    if (solo) L.push(`- 1社との交渉のため配点は使わず、費目ごとの内訳${x.id === "renew" ? "、現行の契約条件、利用実績" : ""}と比べて価格と条件の妥当性を確認する`);
    if (ev) L.push(`- ${solo ? "他社と比べる場合は" : ""}${ev.type}：${pairs(ev.items).map(i => `${i.name} ${i.n}点`).join("、")}`, `- ${ev.note}`);
    else L.push(`- ${a.spec ? "評価の型が未登録" : "仕様の固まり具合が未入力"}のため、価格評価か総合評価かは確認してから決める`);
    if (ev && ev.type !== "価格評価") L.push("- 配点は標準の型をそのまま示したもの。案件の重点に合わせて、依頼前に調整する");
    if (a.incumbent && !solo) L.push("- 切替にかかる移行費用を、他社の価格に加えて比べる");

    const shown = [x, y].filter(Boolean), rs = uniq([...shown.flatMap(o => o.refs), a.approval]);
    L.push("", "## 根拠");
    if (rs.length) for (const r of rs) L.push(`- ${K}${ref(r)}（${r.date}改定）：${r.text}`); else L.push(`- ${K}該当する条文が見つからない。規程の確認が必要`);
    if (a.past.length) for (const c of a.past.slice(0, 4)) L.push(`- ${J}${c.name}（${c.date}、${c.rel}${c.near ? "・近い金額規模" : ""}、${yen(c.amount)}）：${c.method}、${has(c.asked) ? `依頼${c.asked}社・` : ""}回答${c.answered ?? "不明"}社、${c.weeks}週間、${c.result}。${c.note}`);
    else L.push(`- ${J}同じ品目・カテゴリの過去案件は見つからない`);
    for (const d of uniq([...shown.map(o => `${o.doc}（${o.date}）「${o.name}」`), ev && `${ev.doc}（${ev.date}）「${ev.spec}」`])) L.push(`- ${P}${d}`);
    return { ...a, markdown: L.join("\n") };
  }

  // 回答用 Markdown（見出し・箇条書き・表・太字）だけを扱う小さな変換。先にエスケープする。
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/【(社内規程|実績データ|P&#38;Dノウハウ)】/g, "<mark>$1</mark>")
    .replace(/^([^：<]{2,14}：)/, "<b>$1</b>");
  function render(md) {
    const out = [], lines = md.split("\n"), li = /^\s*(?:[-*]|\d+\.)\s+/;
    const cells = l => l.trim().replace(/^\||\|$/g, "").split("|").map(c => inline(c.trim()));
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], h = /^(#{1,4})\s+(.*)/.exec(l);
      if (h) { const k = Math.max(2, h[1].length); out.push(`<h${k}>${esc(h[2])}</h${k}>`); }
      else if (/^\s*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(lines[i + 1] || "")) {
        const head = cells(l); let rows = "";
        for (i += 2; /^\s*\|/.test(lines[i] || ""); i++) rows += `<tr>${cells(lines[i]).map(c => `<td>${c}</td>`).join("")}</tr>`;
        i--; out.push(`<table class="stack"><thead><tr>${head.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`);
      } else if (li.test(l)) {
        let s = "";
        for (; li.test(lines[i] || ""); i++) s += `<li>${inline(lines[i].replace(li, ""))}</li>`;
        i--; out.push(`<ul>${s}</ul>`);
      } else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
    }
    return out.join("");
  }
  return { SPECS, LEVELS, propose, analyze, render, esc, iso, pairs };
})();
if (typeof module !== "undefined") module.exports = Engine;
