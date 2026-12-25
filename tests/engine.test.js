const test = require("node:test"), assert = require("node:assert/strict");
const E = require("../engine.js"), D = require("../data.js"), P = require("../presets.js");
const now = new Date(2026, 11, 22), day = n => E.iso(new Date(2026, 11, 22 + n));
const go = (f, data = D) => E.propose({ item: "机", ...f }, data, now);
const preset = (i, extra = {}) => { const f = { ...P[i].form, ...extra }; if (f.dueDays !== undefined) f.due = day(f.dueDays); if (f.endDays) f.contractEnd = day(f.endDays); return go(f); };
const ids = r => [r.first.id, r.second.id];

test("テスト質問1：2社では必要社数に足りず、候補の拡大と例外承認を示す", () => {
  const r = preset(0);
  assert.equal(r.need, 3); assert.equal(r.first.expand, true);
  assert.match(r.markdown, /候補2社のままでは必要な3社に足りない/);
  assert.match(r.markdown, /部門長の例外承認が必要（調達規程 第12条第4項）/);
});
test("テスト質問2：期限に間に合う手法を第1案にし、切替リスクを書く", () => {
  const r = preset(1);
  assert.deepEqual(ids(r), ["renew", "extend"]); assert.equal(r.first.late, false);
  assert.equal(E.iso(r.first.limit.d), "2027-02-24");
  assert.match(r.markdown, /切替時の移行費用・品質・納期/);
});
test("テスト質問3：回答が集まらなかった実績を根拠に、候補の拡大と RFI を提案する", () => {
  const r = preset(2);
  assert.deepEqual(ids(r), ["quote", "rfi"]);
  assert.match(r.markdown, /5社に依頼して2社の回答だった/); assert.match(r.markdown, /8社に声をかけ、有効な見積を3社残す/);
});
test("ガイドの提案例3つと同じ組み合わせになる", () => {
  assert.deepEqual(ids(preset(3)), ["two", "renew"]);
  assert.deepEqual(ids(preset(4)), ["rfi", "extend"]);
  assert.deepEqual(ids(preset(5)), ["direct", "partial"]);
  assert.match(preset(3).markdown, /価格が5年据え置かれている/);
  assert.match(preset(5).markdown, /見積期間は10日以上必要.*このままの日程では進められない/);
  assert.match(preset(5).markdown, /価格（総費用）30.*リスク15/);
});
test("4つの問いのとおりに起点が決まる", () => {
  const b = { budget: 2000, vendors: 4, spec: "確定", differ: "いいえ", adjust: "なし" }, s = x => go({ ...b, ...x }).start.id;
  assert.equal(s({ vendors: 1 }), "direct"); assert.equal(s({ spec: "" }), "rfi"); assert.equal(s({ differ: "はい" }), "rfp");
  assert.equal(s({ adjust: "あり" }), "two"); assert.equal(s({}), "quote"); assert.equal(s({ budget: 99 }), "simple"); assert.equal(s({ budget: 100 }), "quote");
});
test("どの条件でも、第2案は別の手法で、第1案は必要社数を満たす手順か承認を書く", () => {
  for (const type of ["", ...E.TYPES]) for (const spec of ["確定", "未確定", ""]) for (const vendors of [0, 1, 2, 3, 6, ""]) for (const budget of [10, 800, 5000, ""]) for (const due of [day(-3), day(7), day(60), day(300), ""]) for (const incumbent of ["", "A社"]) for (const adjust of ["あり", ""]) {
    const r = go({ type, spec, vendors, budget, due, incumbent, adjust, annual: 100, contractEnd: due });
    assert.notEqual(r.first.id, r.second.id);
    if (r.first.except) assert.match(r.markdown, /例外承認が必要/);
    if (["quote", "two", "rfp"].includes(r.first.id) && !(r.n >= r.need)) assert.ok(r.first.expand);
    if (r.first.late) assert.match(r.markdown, /期限に間に合わないため/);
    assert.doesNotMatch(r.markdown, /undefined|NaN|null|Infinity|。。/);
  }
});
test("不明な条件は仮置きして明記する", () => {
  const m = go({ incumbent: "A社", annual: 100, years: 3, contractEnd: day(300) }).markdown;
  for (const t of [/総額は現行の年額×契約年数で300万円/, /仕様は未確定とみなす/, /解約予告期限は満了の3か月前/, /切替費用は年額の20%で20万円/, /取適法は適用ありとみなす/]) assert.match(m, t);
});
test("規程がなければ自社の値を使い、確認を促す", () => {
  const r = go({ budget: 800, vendors: 4, spec: "確定", differ: "いいえ" }, { ...D, rules: [], cases: [], settings: { ...D.settings, need: 4 } });
  assert.equal(r.need, 4); assert.match(r.markdown, /規程の確認が必要/); assert.doesNotMatch(r.markdown, /第\d+条/);
});
test("解約予告期限は月末を繰り越さない", () => {
  assert.equal(E.iso(go({ incumbent: "A社", contractEnd: "2027-05-31", auto: "あり", notice: 3 }).limitStay.d), "2027-02-28");
});
test("取適法：資本金か従業員数のどちらかで適用、不明なら適用ありとみなす", () => {
  const [a, b, none] = E.DEALS, t = (d, c, s, c2, s2) => { const r = E.toriteki(d, { capital: c, staff: s }, { capital: c2, staff: s2 }); return [r.on, r.sure]; };
  assert.deepEqual(t(a, 30001, null, 30000, null), [true, true]); assert.deepEqual(t(a, 30000, 300, 1001, 10), [false, true]);
  assert.deepEqual(t(a, 30000, 301, 1001, 300), [true, true]); assert.deepEqual(t(b, 5001, null, 5000, null), [true, true]);
  assert.deepEqual(t(b, 5000, 100, 1001, 5), [false, true]); assert.deepEqual(t(a, null, null, 1000, null), [true, false]); assert.deepEqual(t(none, null, null, null, null), [false, true]);
});
test("評価の計算：ガイドの感度の表・回収・指数補正と一致する", () => {
  const list = [["A社", 4800, 5200 / 60], ["B社", 4200, 4400 / 60], ["C社", 3900, 3800 / 60]].map(([name, init, rate]) => ({ name, init, rate }));
  const r = E.score(list, { years: 1, price: 50, formula: "比例" });
  assert.deepEqual(r.table.map(t => t.scores.map(s => s.toFixed(1))), [["84.5", "81.1", "78.0"], ["84.0", "83.1", "81.7"], ["83.4", "85.0", "85.3"]]);
  assert.deepEqual(r.table.map(t => t.best[0]), ["A社", "A社", "C社"]);
  assert.deepEqual(E.breakeven(1200, 1050, 300, 3), { net: 150, back: 2 });
  assert.equal(E.indexed(1000, [{ share: 40, change: 10 }, { share: 35, change: 5 }]), 1057.5);
});
test("表示は HTML をエスケープする", () => {
  assert.doesNotMatch(E.render(go({ item: "<img src=x>", incumbent: "<b>x" }).markdown), /<img|<b>x/);
});
