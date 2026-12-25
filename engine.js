// 手法の判定と提案の組み立て。AI を使わず、入力と登録データにある内容だけで作る。
// 判定の順番は「見積取得・選定手法の提案ガイド」に合わせている：4つの問い → 期限の確認 → 規程の確認 → 弱点を補う第2案。
const Engine = (() => {
  const TYPES = ["汎用品", "加工部品", "設備・工事", "業務委託", "システム"];
  const REASONS = { "1社限定": "特許・著作権・認定などで供給できる会社が1社に限られる", 互換性: "既存設備・システムとの互換性があり、切替費用が見込める削減額を上回る", 緊急: "災害や設備停止で、競争にかけると損害が拡大する", 応募なし: "競争を試みたが、有効な応募がなかった" };
  const DEALS = ["製造・修理・プログラム・運送など", "その他の情報成果物・役務", "委託ではない"];
  const GUIDE = "見積取得・選定手法の提案ガイド", GUIDE_DATE = "2026-12", DAY = 864e5;
  const LINKS = {
    toriteki: "https://www.chusho.meti.go.jp/keiei/torihiki/daikin.html", kyogi: "https://www.jftc.go.jp/event/kousyukai/r8toriteki_261016shiryo1.pdf",
    labor: "https://jsite.mhlw.go.jp/hiroshima-roudoukyoku/content/contents/002821359.pdf", free: "https://www.meti.go.jp/policy/kyoso_seisaku/20250909003.pdf", build: "https://www.pref.fukushima.lg.jp/sec/41025c/kyokakoujisekou.html",
  };
  const has = v => v !== null && v !== undefined && v !== "";
  const num = v => has(v) && Number.isFinite(+v) ? +v : null;
  const yen = v => `${(+v).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}万円`;
  const norm = s => String(s ?? "").normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const toDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + Math.round(n));
  const fmt = d => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`, short = d => `${d.getMonth() + 1}/${d.getDate()}`;
  const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const uniq = a => [...new Set(a.filter(Boolean))];
  const half = w => Math.round(w * 2) / 2;
  const span = w => w < 2 ? `${Math.max(0, Math.round(w * 7))}日` : `約${half(w)}週間`;
  const inRange = (r, a) => a !== null && a >= (num(r.min) ?? 0) && (num(r.max) === null || a < +r.max);
  const pairs = s => String(s || "").split(/[、,，]/).map(x => { const i = x.search(/[:：][^:：]*$/); return i < 0 ? null : { name: x.slice(0, i).trim(), n: +x.slice(i + 1).normalize("NFKC") }; }).filter(x => x && x.name && x.n > 0);
  // 月を足し引きする。月末は繰り越さない（5月31日の3か月前は2月末）
  const addMonths = (d, n) => { const r = new Date(d.getFullYear(), d.getMonth() + n, 1); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r; };

  // 同じ品目 > 同じ種類の順に過去案件を選ぶ。どちらも違う案件は使わない
  function similar(f, cases, amount) {
    const item = norm(f.item), type = norm(f.type);
    return cases.map(c => {
      const ci = norm(c.item), same = item && ci && (ci === item || (Math.min(ci.length, item.length) > 1 && (ci.includes(item) || item.includes(ci))));
      const near = amount > 0 && +c.amount > 0 && c.amount / amount <= 3 && amount / c.amount <= 3;
      return { ...c, near: !!near, rel: same ? "同じ品目" : "同じ種類", w: same ? 2 : type && norm(c.category) === type ? 1 : 0 };
    }).filter(c => c.w).sort((a, b) => b.w - a.w || b.near - a.near || String(b.date).localeCompare(String(a.date)));
  }

  // 取適法の規模の基準。どれか1つでも満たせば適用、情報不足なら「適用ありとみなす」
  function toriteki(deal, own, other) {
    if (deal === DEALS[2]) return { on: false, sure: true, why: "委託に当たらない購入" };
    if (!deal) return { on: true, sure: false, why: "取引の種類が未入力" };
    const [top, staff] = deal === DEALS[0] ? [30000, 300] : [5000, 100], { capital: a, staff: s } = own, { capital: b, staff: t } = other;
    const cap = a !== null && a <= 1000 ? false : b !== null && b > top ? false : a === null || b === null ? null : a > top ? b <= top : b <= 1000;
    const emp = s !== null && s <= staff ? false : t !== null && t > staff ? false : s === null || t === null ? null : true;
    if (cap) return { on: true, sure: true, why: "資本金の基準に当てはまる" };
    if (emp) return { on: true, sure: true, why: "従業員数の基準に当てはまる" };
    if (cap === false && emp === false) return { on: false, sure: true, why: "資本金・従業員数の基準に当てはまらない" };
    return { on: true, sure: false, why: "自社か相手の規模が未入力" };
  }

  // 案件条件の整理。不明な項目はガイドの仮置きを使い、必ず assume に残す
  function analyze(f, data, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), S = data.settings, rules = data.rules || [];
    const assume = [], ask = [], put = t => assume.push(t);
    const years = num(f.years), incumbent = !!f.incumbent, annual = incumbent ? num(f.annual) : null;
    let amount = num(f.budget);
    if (amount === null && annual !== null && years) { amount = annual * years; put(`総額は現行の年額×契約年数で${yen(amount)}とする`); }
    if (amount === null) ask.push("総額（契約期間の合計）");
    if (!f.type) ask.push("品目の種類");
    const n = num(f.vendors), known = num(f.known);
    if (!n) put(`候補の社数は${n === 0 ? "0社" : "不明"}のため、市場調査（1週間）か RFI で確かめる`);
    const spec = f.spec || "未確定"; if (!f.spec) put("仕様は未確定とみなす");
    const impact = f.impact || "中くらい"; if (!f.impact) put("失敗時の影響は中程度とみなす");
    const demand = num(f.demand); if (demand === null) put("需要は前年並み（±10%）とみなす");

    const pick = k => rules.filter(r => r.kind === k && inRange(r, amount));
    const quoteRule = pick("相見積").sort((a, b) => b.quotes - a.quotes)[0] || null;
    const small = amount !== null && amount < S.small, large = amount !== null && amount >= S.large;
    const need = quoteRule ? +quoteRule.quotes : small ? 1 : S.need;
    if (!quoteRule && !small) put(`有効な見積の最低数は${S.need}社とする（該当する規程が見つからない、または総額が不明）`);
    const exception = pick("例外承認")[0] || null, approval = pick("決裁")[0] || null;
    const boss = approval ? approval.approver : amount === null ? "" : large ? S.approverHigh : S.approver;
    if (!approval && boss) put(`承認者は${boss}とする`);
    const directRule = c => rules.find(r => r.kind === "随意契約" && r.cond === c && (inRange(r, amount) || (amount === null && !num(r.min) && num(r.max) === null))) || null;
    const renewRule = pick("契約更新")[0] || null;

    // 期限：使用開始日から導入期間を引いた「発注先を決める日」と、解約予告期限の早いほう
    const due = toDate(f.due), lead = num(f.lead), end = incumbent ? toDate(f.contractEnd) : null, auto = incumbent ? f.auto || "" : "";
    if (lead === null && (due || end)) put("導入・納入にかかる期間は未入力のため0週とする");
    let notice = num(f.notice);
    if (end && auto !== "なし" && notice === null) { notice = 3; put("解約予告期限は満了の3か月前とみなす"); }
    if (end && !auto) put("自動更新ありとみなす");
    const L = (lead ?? 0) * 7, limits = [], stay = [];
    if (due) limits.push({ d: addDays(due, -L), why: L ? `使用開始日から導入期間${lead}週を引いた日` : "使用開始日" });
    if (end) {
      const stop = auto !== "なし" ? { d: addMonths(end, -notice), why: "解約予告期限" } : { d: end, why: "現行契約の満了日" };
      stay.push(stop); if (auto !== "なし") limits.push(stop);
      limits.push({ d: addDays(end, -L), why: L ? `契約満了日から導入期間${lead}週を引いた日` : "現行契約の満了日" });
    }
    const soon = a => a.sort((x, y) => x.d - y.d)[0] || null, limit = soon(limits), limitStay = soon(stay) || limit;
    if (!limit) ask.push("使用開始日（期限）");
    const weeksTo = l => l ? (l.d - today) / DAY / 7 : null;

    let cost = incumbent ? num(f.switchCost) : null;
    if (incumbent && cost === null && annual !== null) { cost = annual * 0.2; put(`切替費用は年額の20%で${yen(cost)}とする`); }
    else if (incumbent && cost === null) ask.push("切替費用（金型、データ移行、教育、認定試験など）");
    const evalYears = { 加工部品: S.yearsPart, システム: S.yearsSystem, "設備・工事": S.yearsFacility }[f.type] || years || null;
    const own = { capital: num(S.capital), staff: num(S.staff) }, other = { capital: num(f.sellerCapital), staff: num(f.sellerStaff) };
    const law = toriteki(f.deal, own, other); if (!law.sure) put(`取適法は適用ありとみなす（${law.why}）`);

    const past = similar(f, data.cases || [], amount);
    const poor = past.filter(c => c.w === 2 && ["相見積", "二段階の相見積"].includes(c.method) && has(c.answered) && (c.answered < need || (+c.asked > 0 && c.answered / c.asked <= 0.5)));
    return { f, S, today, years, incumbent, annual, amount, n, known, spec, impact, demand, need, quoteRule, exception, approval, boss, directRule, renewRule, small, large, due, lead, end, auto, notice, limit, limitStay, weeksTo, cost, evalYears, law, past, poor, assume, ask, frozen: incumbent ? num(f.frozen) : null };
  }

  // ガイドの4つの問い。最初に当てはまった手法が起点になる
  function flow(a) {
    const { f, n } = a, T = [];
    const alt = f.special ? false : n ? n >= 2 : true;
    T.push({ q: "代替できる取引先が2社以上あるか", a: alt ? "はい" : "いいえ", why: f.special ? REASONS[f.special] : n ? `期限内に対応できる候補が${n}社` : "候補は不明。市場調査で確かめる", to: alt ? "" : "direct" });
    if (!alt) return T;
    const write = a.spec === "確定";
    T.push({ q: "要求内容を自社で書けるか", a: write ? "はい" : "いいえ", why: f.spec ? `仕様は${a.spec}` : "仕様が不明のため未確定とみなす", to: write ? "" : "rfi" });
    if (!write) return T;
    const guess = !f.differ, differ = guess ? ["業務委託", "システム"].includes(f.type) : f.differ === "はい";
    if (guess) a.assume.push(`提案内容の差は、品目の種類から${differ ? "成果を左右する" : "成果を左右しない"}とみなす`);
    T.push({ q: "提案内容の差が成果を左右するか", a: differ ? "はい" : "いいえ", why: guess ? "品目の種類から仮置き" : "入力のとおり", to: differ ? "rfp" : "" });
    if (differ) return T;
    if (!f.adjust && a.large) a.assume.push("数量や条件の調整余地はないとみなす");
    const two = a.large && f.adjust === "あり";
    T.push({ q: "金額が大きく条件の調整余地があるか", a: two ? "はい" : "いいえ", why: a.amount === null ? "総額が不明" : `総額${yen(a.amount)}（目安は${yen(a.S.large)}以上）、調整余地は${f.adjust || "不明"}`, to: two ? "two" : a.small ? "simple" : "quote" });
    return T;
  }

  function choose(f, data, now) {
    const a = analyze(f, data, now), trace = flow(a), start = trace[trace.length - 1].to, by = id => data.methods.find(m => m.id === id);
    const expand = (!a.n || a.n < a.need || a.poor.length > 0);
    // 手法ごとの日程。期限が標準より短く、最短期間には収まるときは按分して縮める
    const build = id => {
      const m = by(id), steps = pairs(m.steps), quick = f.special === "緊急" && ["direct", "partial"].includes(id);
      const wide = expand && ["quote", "two", "rfp"].includes(id);
      if (wide) steps.unshift({ name: a.poor.length ? "候補の追加と参加意思の確認" : "市場調査で候補を広げる", n: 1 });
      const std = steps.reduce((s, x) => s + x.n, 0), k = +m.before || steps.length, need = steps.slice(0, k).reduce((s, x) => s + x.n, 0);
      const min = quick ? 0.4 : m.before ? need : (+m.lo || 0) + (wide ? 1 : 0);
      const limit = ["renew", "extend"].includes(id) ? a.limitStay : a.limit, left = a.weeksTo(limit);
      const late = left !== null && left < min - 0.01, tight = !late && left !== null && left < need, scale = tight ? left / need : quick && left !== null && left < need ? left / need : 1;
      let at = 0; const plan = steps.map((s, i) => { at += s.n * (i < k ? scale : 1); return { ...s, w: s.n * (i < k ? scale : 1), end: addDays(a.today, at * 7) }; });
      const past = a.past.filter(c => c.method === m.name);
      return { ...m, id, k, std, need, min, total: at, limit, left, late, tight, plan, expand: wide, past, took: Math.max(0, ...past.map(c => +c.weeks || 0)) };
    };
    let first = build(start), moved = "";
    const swap = (id, why) => { moved = `起点は「${by(start).name}」。${why}`; first = build(id); };
    if (first.late) {
      const lack = `期限まで${first.left < 0 ? "の日数がなく" : `${span(first.left)}しかなく`}、最短の${span(first.min)}に足りない`;
      const alt = (a.incumbent && start !== "direct" ? [a.renewRule ? "renew" : "extend"] : { rfi: ["narrow"], two: ["quote"] }[start] || []).find(id => !build(id).late);
      if (alt) swap(alt, `${lack}ため、${{ renew: "期限内に終えられる更改協議を先に置く", extend: "現行契約の延長で時間をつくる", narrow: "RFI を省いて候補を絞る", quote: "見積を1回にまとめる" }[alt]}`);
    }
    // 第2案：第1案の弱点を補う、種類の違う手法と、切り替える条件
    const gap = `検証価格との差が${a.S.gap}%を超え、理由の説明がない`;
    const [sid, when, j] = {
      simple: () => ["quote", `カタログ価格や前回単価との差が${a.S.gap}%を超える`, 0],
      quote: () => [a.incumbent ? "renew" : a.poor.length ? "rfi" : "direct", `有効な見積が${a.need - 1}社以下`, -2],
      two: () => a.incumbent && a.frozen >= 3 ? ["renew", `1回目の有効回答が${a.need - 1}社以下`, first.expand ? 2 : 1] : ["split", `1位と${a.incumbent ? "現行先" : "2位"}の総費用の差が5%未満`, -1],
      rfi: () => [a.incumbent ? "extend" : "narrow", "要件整理の完了が3週間以上遅れる見込みになった", 1],
      narrow: () => ["dialog", `参加表明が${a.need}社未満`, -3],
      rfp: () => ["dialog", `参加表明が${a.need}社未満`, -4],
      direct: () => ["partial", gap, -2],
      renew: () => [start === "renew" ? "quote" : "extend", gap, -2],
      extend: () => ["renew", "延長を断られた、または延長費用が見合わない", 0],
    }[first.id]();
    const second = build(sid), judge = first.plan.at(j < 0 ? Math.max(j, -first.plan.length) : Math.min(j, first.plan.length - 1)).end;

    // 規程の確認
    for (const o of [first, second]) {
      o.refs = []; o.notes = []; o.except = false;
      const okBy = r => { if (r) o.refs.push(r); return !!r; };
      const exc = why => { o.except = true; if (a.exception) o.refs.push(a.exception); o.notes.push(`${why}。進めるには${a.exception ? `${a.exception.approver}の例外承認が必要（${a.exception.doc} ${a.exception.clause}）` : "例外承認が必要。承認者は規程の確認が必要"}`); };
      if (["direct", "partial"].includes(o.id)) {
        const c = f.special || (o === second && first.id === "quote" ? "応募なし" : a.small ? "少額" : ""), r = c && a.directRule(c);
        if (!c) exc("随意契約の理由（供給できる会社が1社、互換性、緊急、有効な応募がない）のどれに当たるかを、証拠とともに示す必要がある");
        else if (!okBy(r)) o.notes.push("随意契約が認められるか、規程の確認が必要");
        o.notes.push(`${a.boss || "規程に定める承認者"}の承認を得る`);
      } else if (o.id === "renew") {
        const r = a.renewRule || (f.special && a.directRule(f.special));
        if (!okBy(r)) { if (a.quoteRule) { o.refs.push(a.quoteRule); exc("現行先だけとの交渉を認める規程に当てはまらない"); } else o.notes.push("現行先だけとの交渉が認められるか、規程の確認が必要"); }
      } else if (o.id === "simple") { if (!okBy(a.directRule("少額"))) o.notes.push("価格の確認だけでよいか、規程の確認が必要"); }
      else {
        if (!okBy(a.quoteRule)) o.notes.push("必要な社数は、規程の確認が必要");
        if (o.id === "extend") o.notes.push(`延長は${a.S.extend}か月を目安にする。延長できるか、規程と契約書の確認が必要`);
        if (a.n === null || a.n < a.need || a.poor.length) o.notes.push(`${a.need}社以上そろわない場合は、${a.exception ? `${a.exception.approver}の例外承認が必要（${a.exception.doc} ${a.exception.clause}）` : "例外承認について規程の確認が必要"}`);
      }
      if (o.took > o.hi) o.notes.push(`過去の「${o.past[0].name}」では${o.took}週間かかった`);
      if (o.took && o.left !== null && !o.late && o.took > o.left && !o.before) o.notes.push("過去と同じ期間がかかると期限に間に合わない");
      for (const c of o.past.filter(c => c.result === "課題あり").slice(0, 1)) o.notes.push(`過去の「${c.name}」（${c.date}）の課題：${String(c.note || "").replace(/。$/, "")}`);
      if (o.id === "dialog" || o.id === "split") o.notes.push(`発注先は、${a.need}社以上の見積・提案を比べたうえで決める`);
    }
    const add = [];
    if (f.repeat === "繰り返し") add.push({ id: "frame", t: "繰り返し発注するため、契約の形は枠組契約（単価契約）とし、年1回の見直し条項を入れる" });
    if (f.type === "汎用品" && a.spec === "確定" && a.n >= 4 && !a.small && ["quote", "two"].includes(first.id)) add.push({ id: "auction", t: "完全に同一仕様なら、最終の価格決定にリバースオークションも使える（委託先が中小の場合は使わない）" });
    return { ...a, trace, start: by(start), first, second, when, judge, moved, add, methods: data.methods, build };
  }

  // 法令の確認点
  function laws(c) {
    const { f, law, amount } = c, out = [];
    if (law.on) {
      out.push(`**取適法**：${law.sure ? `適用（${law.why}）` : `適用ありとみなす（${law.why}）`}。発注内容を直ちに明示し、支払期日は受領日から60日以内、手形払は不可（[概要](${LINKS.toriteki})）`);
      out.push(`**価格協議**：委託先が協議を求めたら、無視や先延ばしをしない。据置きや引下げにも理由の説明が要る（[資料](${LINKS.kyogi})）`);
    } else out.push(`**取適法**：対象外の見込み（${law.why}）`);
    if (c.frozen >= 1) out.push(`**労務費転嫁の指針**：価格が${c.frozen}年据え置かれている。発注側から協議の場を設け、記録を双方で保管する（[指針](${LINKS.labor})）`);
    if (f.solo === "はい") out.push(`**フリーランス法**：取引条件を明示し、報酬は原則として受領日から60日以内に支払う（[資料](${LINKS.free})）`);
    if (f.build === "はい" || (!f.build && f.type === "設備・工事")) {
      const d = amount === null ? null : amount < 500 ? 1 : amount < 5000 ? 10 : 15, left = c.limit ? Math.round(c.weeksTo(c.limit) * 7) : null;
      out.push(`**建設業法**：${f.build ? "" : "建設工事に当たる場合、"}見積期間は${d === null ? "予定価格に応じて1〜15日以上" : `${d}日以上`}必要${d > 1 ? "（やむを得ない事情があれば5日以内の短縮が認められる）" : ""}${d && left !== null && left < d ? `。期限まで${Math.max(0, left)}日のため、${f.build ? "" : "該当すると"}このままの日程では進められない` : ""}（[説明](${LINKS.build})）`);
    }
    return out;
  }

  function weights(c, data) {
    const e = (data.evals || []).find(x => x.type === c.f.type); if (!e) return null;
    const w = pairs(e.items);
    if (c.impact === "大きい") { // 失敗時の影響が大きい案件は、価格から10点をリスクへ移す
      const p = w.find(x => x.name.startsWith("価格")), r = w.find(x => x.name.startsWith("リスク"));
      if (p && r && p.n > 10) { p.n -= 10; r.n += 10; }
    }
    return w;
  }

  function vendors(c, o) {
    const { n, need, f } = c, inc = c.incumbent ? f.incumbent : "";
    if (o.id === "direct") return `1社${inc ? `（${inc}）` : ""}。並行して代替先を育てる`;
    if (o.id === "simple") return "1社。カタログ価格か前回単価と照合する";
    if (o.id === "renew") return `${inc || "現行先"}1社と、発注の可能性がある2社（参考見積）`;
    if (o.id === "partial") return `急ぐ分は${inc || "対応できる1社"}、残りは${need}社以上`;
    if (o.id === "split") return `${need}社以上から見積を取り、主・従の2社に配分する`;
    if (o.id === "extend" || o.id === "narrow") return `市場調査で選んだ3社${inc ? `（${inc}を含む）` : ""}`;
    if (o.id === "rfi") return `RFIは8社、RFPは4社${inc ? `（${inc}を含む）` : ""}を目安にする`;
    const [lo, hi] = ["rfp", "dialog"].includes(o.id) ? [4, 6] : [4, 5], rate = c.past.find(x => +x.asked > 0 && +x.answered > 0 && c.poor.includes(x));
    let want = Math.max(lo, need + 1), why = "辞退を見込む";
    if (rate) { want = Math.max(want, Math.ceil(need * rate.asked / rate.answered)); why = `過去の「${rate.name}」は${rate.asked}社中${rate.answered}社の回答だったため、同じ割合を見込む`; }
    const range = want >= lo && want < hi ? `${want}〜${hi}社` : `${want}社`;
    return `${range}に声をかけ、有効な見積を${need}社残す（${why}）${n && n < want ? `。候補は${n}社のため、あと${want - n}社以上を探す` : ""}`;
  }

  const COUNT = n => !n ? "市場調査を1週間行い、対応できる会社を数える" : n === 1 ? "競争が働かないため、価格検証を行い、並行して代替先を育てる" : n === 2 ? "1社の辞退で競争が崩れるため、参加意思を先に確認し、隣接業種から1〜2社を加える" : n <= 5 ? "適正な規模のため、全社に同じ条件で依頼する" : "評価の手間が増えるため、RFIか質問票で3〜5社に絞る";
  const ref = r => `${r.doc} ${r.clause}`, K = "【社内規程】", J = "【実績データ】", P = "【P&Dノウハウ】";

  function propose(f, data, now) {
    const c = choose(f, data, now), { first: x, second: y, S } = c, L = [];
    const cell = s => String(s).replace(/\|/g, "／").replace(/\s*\n\s*/g, " "), row = (...v) => L.push(`| ${v.map(cell).join(" | ")} |`);
    const w = weights(c, data), inc = c.incumbent ? f.incumbent : "", solo = ["direct", "renew", "simple"].includes(x.id);
    const fits = o => o.left === null ? "期限が未入力のため、間に合うか判断できない"
      : o.late ? `間に合わない。最短でも${span(o.min)}かかるが、${o.limit.why}（${fmt(o.limit.d)}）まで${o.left < 0 ? "の日数がない" : span(o.left)}`
      : o.id === "extend" && c.limit && addDays(c.today, o.total * 7) > addMonths(c.limit.d, S.extend) ? `${S.extend}か月延長しても ${fmt(addMonths(c.limit.d, S.extend))} までに終えられない`
      : `${o.before ? `最初の${o.k}手順を` : ""}${o.limit.why}（${fmt(o.limit.d)}）までに${o.tight ? "、標準より縮めれば" : ""}終えられる`;
    const days = o => o.plan.map(s => `${s.name} 〜${short(s.end)}`).join(" → ") + `（計${span(o.total)}）。${fits(o)}`;
    const why = o => {
      if (o === y) return `第1案の弱点（${x.weak}）が表に出たときに使う。向く条件は「${o.fit}」`;
      const t = c.trace, last = t[t.length - 1];
      return c.moved || (o.id === "direct" ? f.special ? `${last.why}ため、競争にかけず価格を検証する` : `代替できる取引先が2社以上ない（${last.why}）` : { rfi: "仕様が固まっておらず、先に情報を集めないと各社の前提がばらつく", rfp: "仕様は書けるが、提案内容の差が成果を左右する", two: `仕様が確定し、総額が大きく、条件の調整余地がある`, quote: "仕様が確定していて、同じ条件で価格を比べられる", simple: "少額で、手間をかけても得られる効果が小さい" }[o.id]);
    };
    const risk = o => {
      const r = [`${o.weak} → ${o.guard}`];
      if (inc && o.id !== "renew" && o.id !== "direct") r.push(`切替時の移行費用・品質・納期のずれ → ${c.cost === null ? "切替費用を見積もって" : `切替費用${yen(c.cost)}を`}総費用に入れ、並行運用の期間を設ける`);
      return [...r, ...o.notes].join("。");
    };
    const effect = o => {
      if (o.id === "extend") return "競争にかける時間を確保する。延長費用は全案共通の費用に加える";
      if (inc && c.cost !== null && c.evalYears && !["renew", "direct"].includes(o.id)) return `${c.evalYears}年で切替費用${yen(c.cost)}を回収するには、年${yen(c.cost / c.evalYears)}を超える削減が必要。削減額の幅は見積を取ってから示す`;
      if (["direct", "renew"].includes(o.id)) return `検証価格との差を${S.gap}%以内に収める。削減額の幅は検証後に示す`;
      return "削減額の幅は、前回価格や見積を取ってから根拠とともに示す";
    };

    L.push("## 結論", `- 推奨は第1案「${x.name}」。${why(x)}`);
    if (x.late) L.push("- 期限に間に合わないため、手法を格下げする前に案件の分け方を見直す：急ぐ分だけ短期契約で先行する（分割）、現行契約を3〜12か月延長する（つなぐ）、RFI中に評価表と契約書案を作る（並行）、候補を3社に絞る（絞る）");
    if (c.poor.length) L.push(`- 過去の「${c.poor[0].name}」は${has(c.poor[0].asked) ? `${c.poor[0].asked}社に依頼して` : ""}${c.poor[0].answered}社の回答だった。候補を広げ、依頼の前に参加の意思と余力を確かめる`);
    else if (c.n && c.n < c.need && !solo) L.push(`- 候補${c.n}社のままでは必要な${c.need}社に足りない。候補を広げてから依頼する`);

    L.push("", "## 前提");
    if (c.ask.length) L.push(`- 確認が必要：${c.ask.join("、")}`);
    L.push(`- 仮置きした条件：${c.assume.join("、") || "なし"}`);

    L.push("", "## 案件の特性", "| 観点 | 評価 | 根拠 |", "|---|---|---|");
    row("金額規模", c.amount === null ? "不明" : `${yen(c.amount)}（${c.small ? "少額" : c.large ? "高額" : "標準"}）`, `${c.quoteRule ? `${K}${ref(c.quoteRule)}で${c.need}社以上の見積が必要` : c.small ? `${yen(S.small)}未満は簡易な価格確認でよい` : "必要社数は規程の確認が必要"}${c.boss ? `。承認は${c.boss}` : ""}`);
    row("仕様の確定度", c.spec, f.spec ? "入力のとおり" : "不明のため仮置き");
    row("候補取引先の数", c.n === null ? "不明" : `${c.n}社`, COUNT(c.n));
    const lw = c.weeksTo(c.limit);
    row("緊急度", lw === null ? "不明" : lw < 0 ? "期限を過ぎている" : `あと${span(lw)}`, c.limit ? `${fmt(c.limit.d)}（${c.limit.why}）` : "期限が未入力");
    row("切替の難しさ", !inc ? "対象外" : c.cost === null ? "不明" : `切替費用 ${yen(c.cost)}`, inc ? `現行先：${inc}${c.annual !== null ? `（年${yen(c.annual)}）` : ""}${c.end ? `、満了日 ${fmt(c.end)}` : ""}${c.frozen ? `、価格据置き${c.frozen}年` : ""}` : "現行契約の入力なし");
    row("失敗時の影響", c.impact, c.impact === "大きい" ? "配点を価格からリスクへ10点移す" : f.impact ? "入力のとおり" : "不明のため仮置き");

    L.push("", "## 提案する手法", `| 項目 | 第1案：${x.name} | 第2案：${y.name} |`, "|---|---|---|");
    row("選んだ理由", why(x), why(y)); row("日程", days(x), days(y)); row("依頼先", vendors(c, x), vendors(c, y));
    row("期待効果", effect(x), effect(y)); row("リスクと対策", risk(x), risk(y));
    row("切替条件", `${c.when}場合は第2案へ。判断する日は${fmt(c.judge)}`.replace(/(以下|未満)場合/, "$1の場合"), y.id === "partial" ? "残りの範囲を担う会社が期限を約束できなければ第1案へ" : y.id === "renew" ? `検証価格との差が${S.gap}%を超え、説明がなければ第1案へ` : y.id === "extend" ? "延長を断られたら第1案の日程を短縮して続ける" : "第1案の結果をそのまま引き継ぐ。戻す場合は両案の条件をそろえ直す");
    L.push("- 日付は暦日で計算した目安。休業日に合わせて調整する"); for (const t of c.add) L.push(`- ${t.t}`);

    L.push("", "## 依頼先の選び方", `- 社数：第1案は${vendors(c, x)}`,
      "- 候補を広げる：現行先、過去の取引先、業界団体や展示会で見つけた新規先を混ぜ、新規先を1社以上入れる",
      "- 必須条件：反社会的勢力との関係、許認可、供給能力、情報セキュリティ、財務状況を合否だけで判定する",
      `- 参加の意思と余力：依頼書を送る前に対応できる時期と依存度を聞く。自社への売上依存度が${S.depend}%を超える会社は注意する`);
    if (c.known !== null && c.n > c.known) L.push(`- 取引実績：実績があるのは${c.known}社。残る${c.n - c.known}社は必須条件を先に確かめる`);
    L.push(inc ? `- 現行先の扱い：${inc}に加点はせず、切替費用を総費用に入れて比べる。現行先しか知らない数量・不具合履歴・運用手順は全候補に開示する` : "- 現行先の扱い：現行契約の入力がないため対象外", "- 守ること：発注する見込みのない会社に比較のためだけの見積を頼まない。他社の見積書や単価を見せず、伝えるのは「目標との差」までにする");

    L.push("", "## 評価の方法");
    if (solo) L.push(`- 価格の検証：${x.id === "simple" ? "カタログ価格か前回単価と照合する" : "原価の内訳、指数による補正、類似品との比較、市場価格のうち2種類以上で妥当性を示す"}`);
    if (w) L.push(`- ${solo ? "他社と比べる場合の配点" : "配点"}：${w.map(i => `${i.name}${i.n}`).join("、")}（合計100点${c.impact === "大きい" ? "。影響が大きいため価格から10点をリスクへ移した" : ""}）`); else L.push("- 配点：品目の種類が未入力のため、確認してから決める");
    L.push(`- 総費用：初期費用＋年間費用×${c.evalYears ? `${c.evalYears}年` : "年数（要確認）"}＋切替費用＋終了費用で比べる`, "- 価格点：配点×最低価格÷当該価格。配点と計算式は依頼書を配る前に決めて記録する", "- 採点：5段階にし、各段階を事実で定義する。例えば納期・体制の5点は「同規模の実績3件以上、専任者を氏名で提示」、3点は「実績1件以上」",
      `- 感度の確認：価格の配点を±10点動かして1位が替わらないかを確かめる。他社平均より${S.low}%以上安い見積は、前提の漏れ、数量の誤り、再委託先の条件を確認する`);

    L.push("", "## 法令・規程", ...laws(c).map(t => `- ${t}`), `- **社内の承認者**：${c.boss || "総額が不明のため確認が必要"}`, `- **選定記録の保存期間**：${S.keep || "規程の確認が必要"}`, "- 適用の有無は個別の取引内容で決まる。判断に迷う場合は法務部門に確認する");

    const rs = uniq([...x.refs, ...y.refs, c.approval]);
    L.push("", "## 根拠");
    if (rs.length) for (const r of rs) L.push(`- ${K}${ref(r)}（${r.date}改定）：${r.text}`); else L.push(`- ${K}該当する条文が見つからない。規程の確認が必要`);
    if (c.past.length) for (const p of c.past.slice(0, 4)) L.push(`- ${J}${p.name}（${p.date}、${p.rel}${p.near ? "・近い金額規模" : ""}、${yen(p.amount)}）：${p.method}、${has(p.asked) ? `依頼${p.asked}社・` : ""}回答${has(p.answered) ? p.answered : "不明"}社、${p.weeks}週間、${p.result}。${p.note || ""}`);
    else L.push(`- ${J}同じ品目・種類の過去案件は見つからない`);
    L.push(`- ${P}${GUIDE}（${GUIDE_DATE}）「見積取得手法の選び方」「依頼先の選び方」「評価の方法」「第1案・第2案の組み立て方」`);

    const ok = (b, t) => `- ${b ? "［済］" : "［要確認］"}${t}`;
    L.push("", "## 提出前の確認", ok(x.id !== y.id, "第1案と第2案で、手法そのものが違う"),
      ok([x, y].every(o => o.left !== null && !o.late), "日程が使用開始日と解約予告期限の両方に間に合う"),
      ok(!inc || num(f.switchCost) !== null, inc ? `現行先の切替費用を総費用に入れている${num(f.switchCost) === null ? "（仮置きか未入力）" : ""}` : "現行先の切替費用を総費用に入れている（現行先なし）"),
      ok(true, "仮置きした値がすべて明記されている"), ok(false, "配点を動かしても1位が替わらない（見積の回答後に「評価の計算」で確かめる）"), ok(c.law.sure, "取適法などの適用有無を確認している"));

    const listed = c.methods.map(m => {
      const o = m.id === x.id ? x : m.id === y.id ? y : c.build(m.id), a = c.add.find(t => t.id === m.id);
      const v = o === x ? "第1案" : o === y ? "第2案" : a ? "併用できる" : m.id === c.start.id ? "起点（期限に合わない）" : "見送り";
      return { name: m.name, verdict: v, span: `${span(+m.lo)}〜${span(+m.hi).replace("約", "")}`, why: o === x || o === y ? why(o) : a ? a.t : m.id === c.start.id ? c.moved : `向く条件は「${m.fit}」` };
    });
    return { ...c, weights: w, listed, markdown: L.join("\n") };
  }

  // ---- 評価の計算 ----
  const total = (v, years) => (num(v.init) ?? 0) + (num(v.annual) ?? 0) * years + (num(v.sw) ?? 0) + (num(v.end) ?? 0);
  // formula: 比例=配点×最低価格÷当該価格、加算=配点×(1−価格÷予定価格)、除算=技術点÷価格
  function score(list, { years, price, formula, plan }) {
    const rows = list.map(v => ({ name: v.name, total: total(v, years), rate: Math.min(100, Math.max(0, num(v.rate) ?? 0)) / 100 })).filter(r => r.total > 0);
    const min = Math.min(...rows.map(r => r.total));
    const at = p => {
      const s = rows.map(r => { const tech = (100 - p) * r.rate, pr = formula === "加算" ? Math.max(0, p * (1 - r.total / plan)) : p * min / r.total; return formula === "除算" ? 100 * r.rate / r.total * 1000 : tech + pr; });
      const top = Math.max(...s); return { price: p, scores: s, best: rows.filter((_, i) => top - s[i] < 0.005).map(r => r.name) };
    };
    rows.forEach((r, i) => { const o = rows.filter((_, k) => k !== i); r.low = o.length ? 1 - r.total / (o.reduce((s, x) => s + x.total, 0) / o.length) : 0; });
    return { rows, main: at(price), table: formula === "除算" ? [] : [price - 10, price, price + 10].filter(p => p >= 0 && p <= 100).map(at) };
  }
  const breakeven = (cur, next, cost, years) => ({ net: (cur - next) * years - cost, back: cur > next ? cost / (cur - next) : null });
  const indexed = (last, parts) => last * (1 + parts.reduce((s, p) => s + p.share * p.change, 0) / 1e4);

  // 提案用 Markdown（見出し・箇条書き・表・太字・リンク）だけを扱う小さな変換。先にエスケープする。
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const inline = s => esc(s).replace(/\[([^\]]+)\]\((https:\/\/[^\s()]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/【(社内規程|実績データ|P&#38;Dノウハウ)】/g, "<mark>$1</mark>").replace(/^［(済|要確認)］/, "<mark>$1</mark>")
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
  return { TYPES, REASONS, DEALS, propose, analyze, toriteki, score, breakeven, indexed, render, esc, iso, pairs, span };
})();
if (typeof module !== "undefined") module.exports = Engine;
