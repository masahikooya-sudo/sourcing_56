const test = require("node:test"), assert = require("node:assert/strict");
const E = require("../engine.js"), D = require("../data.js"), P = require("../presets.js");
const now = new Date(2026, 11, 22), day = n => E.iso(new Date(2026, 11, 22 + n));
const go = (f, data = D) => E.propose(f, data, now);
const preset = (i, extra = {}) => { const f = { ...P[i].form, ...extra }; if (f.dueDays) f.due = day(f.dueDays); if (f.endDays) f.contractEnd = day(f.endDays); return go(f); };

test("テスト質問1：2社では必要社数に足りず、候補の拡大を第1案、例外承認つきの相見積を第2案にする", () => {
  const r = preset(0);
  assert.equal(r.need, 3);
  assert.equal(r.first.id, "rfi");
  assert.equal(r.second.id, "competitive");
  assert.match(r.markdown, /調達部長の例外承認が必要（調達規程 第12条第4項）/);
});
test("テスト質問2：解約通知期限に間に合う手法を第1案にし、切替リスクを書く", () => {
  const r = preset(1);
  assert.equal(r.first.id, "renew");
  assert.equal(r.first.late, false);
  assert.equal(E.iso(r.limit.d), "2027-02-24");
  assert.match(r.markdown, /リスク：移行費用.*品質.*納期/);
});
test("テスト質問3：回答が集まらなかった実績を根拠に RFI を提案する", () => {
  const r = preset(2);
  assert.equal(r.first.id, "rfi");
  assert.match(r.markdown, /「工場向け特注什器」は5社に依頼して2社の回答/);
  assert.match(r.markdown, /8社に依頼し、3社以上の回答を目指す/);
});
test("規程に反する手法はどの条件でも第1案にしない", () => {
  for (const spec of [...E.SPECS, ""]) for (const vendors of [0, 1, 2, 3, 6, ""]) for (const budget of [10, 100, 800, 5000, ""]) for (const due of [day(7), day(60), day(200), ""]) for (const incumbent of ["", "A社"]) {
    const r = go({ item: "机", spec, vendors, budget, due, incumbent, repeat: "繰り返し" });
    assert.equal(r.first.block.length, 0);
    if (["competitive", "volume", "auction"].includes(r.first.id) && r.need && r.n !== null) assert.ok(r.n >= r.need);
    assert.doesNotMatch(r.markdown, /undefined|NaN|null|。。/);
  }
});
test("金額の境目：以上・未満で必要社数が変わる", () => {
  const need = budget => go({ item: "机", budget }).need;
  assert.deepEqual([29.9, 30, 299, 300].map(need), [null, 2, 2, 3]);
});
test("随意契約は規程の条件に当たるときだけ提案する", () => {
  assert.ok(go({ item: "机", budget: 800, vendors: 1 }).options.find(o => o.id === "direct").skip);
  const r = go({ item: "机", budget: 800, vendors: 1, special: "1社限定" });
  assert.equal(r.first.id, "direct");
  assert.match(r.markdown, /調達部長の承認が必要/);
  assert.equal(go({ item: "机", budget: 10, vendors: 3 }).first.id, "direct");
});
test("更新が認められる金額を超えたら、更新交渉を第1案にしない", () => {
  assert.notEqual(preset(1, { budget: 1500 }).first.id, "renew");
});
test("間に合わない場合はその旨を書く", () => {
  assert.match(preset(0, { dueDays: 14 }).markdown, /間に合わないため、期限の調整/);
});
test("規程・過去案件がなければ作らずに確認を促す", () => {
  const r = go({ item: "机", budget: 800, vendors: 4, spec: "標準品" }, { ...D, rules: [], cases: [] });
  assert.match(r.markdown, /規程の確認が必要/);
  assert.match(r.markdown, /過去案件は見つからない/);
  assert.doesNotMatch(r.markdown, /第\d+条/);
});
test("解約通知期限は月末を繰り越さない", () => {
  const r = go({ item: "SaaS", incumbent: "A社", contractEnd: "2027-05-31", auto: "あり", notice: 3 });
  assert.equal(E.iso(r.limit.d), "2027-02-28");
});
test("表示は HTML をエスケープする", () => {
  assert.doesNotMatch(E.render(go({ item: "<img src=x>", incumbent: "<b>x" }).markdown), /<img|<b>x/);
});
