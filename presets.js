// 確認用の入力例。前半は仕様書の「テスト質問」、後半はガイドの「提案例」。日付は開いた日から数える（dueDays / endDays）。
const PRESETS = [
  { q: "候補が2社しかないが、相見積でいいか？", expect: "規程の必要社数を確認し、例外の承認か候補の拡大を提案する",
    form: { title: "検査装置の導入", type: "設備・工事", item: "検査装置", qty: "1台", budget: 800, spec: "確定", differ: "いいえ", adjust: "なし", vendors: 2, known: 1, dueDays: 140, lead: 8 } },
  { q: "SaaSの更新。現行は自動更新ありで残り3か月", expect: "期間内に間に合う手法を第1案にし、切替リスクを書く",
    form: { title: "勤怠管理SaaSの更新", type: "システム", item: "SaaS", qty: "300名", budget: 900, years: 3, spec: "確定", differ: "はい", adjust: "なし", vendors: 4, known: 1, lead: 6, incumbent: "現行SaaS事業者", annual: 300, endDays: 92, auto: "あり", notice: 1 } },
  { q: "過去に同じ品目で回答が集まらなかった（実績あり）", expect: "実績を根拠に、RFI や候補の拡大を提案する",
    form: { title: "第2工場の特注什器", type: "加工部品", item: "特注什器", qty: "40台", budget: 700, spec: "確定", differ: "いいえ", adjust: "なし", vendors: 5, known: 3, dueDays: 180, lead: 6 } },
  { q: "ガイド例1：切削加工部品の見直し", expect: "第1案は二段階の相見積、第2案は現行先との更改協議＋参考見積",
    form: { title: "切削加工部品の見直し", type: "加工部品", item: "切削加工部品", budget: 5400, years: 3, spec: "確定", differ: "いいえ", adjust: "あり", repeat: "繰り返し", vendors: 4, dueDays: 42, lead: 0, incumbent: "現行の加工会社", annual: 1800, frozen: 5, deal: "製造・修理・プログラム・運送など" } },
  { q: "ガイド例2：勤怠管理システムの更新", expect: "第1案は RFI→RFP、第2案は保守延長＋候補を絞った RFP",
    form: { title: "勤怠管理システムの更新", type: "システム", item: "勤怠管理システム", budget: 5000, years: 5, spec: "未確定", dueDays: 273, lead: 20, incumbent: "現行ベンダー", endDays: 273, auto: "なし" } },
  { q: "ガイド例3：生産設備の緊急修理", expect: "第1案は随意契約＋価格検証、第2案は急ぐ分と競争できる分を分ける。工事なら見積期間も確認する",
    form: { title: "生産設備の緊急修理", type: "設備・工事", item: "生産設備の修理", budget: 600, spec: "確定", special: "緊急", vendors: 1, dueDays: 10, lead: 1, impact: "大きい" } },
];
if (typeof module !== "undefined") module.exports = PRESETS;
