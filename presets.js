// 仕様書「7. テスト質問」に対応する入力例。日付は開いた日から計算する（dueDays / endDays）。
const PRESETS = [
  { q: "候補が2社しかないが、相見積でいいか？", expect: "規程の必要社数を確認し、例外の承認か候補の拡大を提案する",
    form: { title: "検査装置の導入", category: "製造設備", item: "検査装置", qty: "1台", budget: 800, spec: "一部調整あり", repeat: "今回だけ", vendors: 2, known: 1, dueDays: 140 } },
  { q: "SaaSの更新。現行は自動更新ありで残り3か月", expect: "期間内に間に合う手法を第1案にし、切替リスクを書く",
    form: { title: "勤怠管理SaaSの更新", category: "ソフトウェア", item: "SaaS", qty: "300名", budget: 600, spec: "一部調整あり", repeat: "今回だけ", vendors: 4, known: 1, incumbent: "現行SaaS事業者", currentAmount: 580, endDays: 92, auto: "あり", notice: 1, lockin: "高い" } },
  { q: "過去に同じ品目で回答が集まらなかった（実績あり）", expect: "実績を根拠に、RFI や候補の拡大を提案する",
    form: { title: "第2工場の特注什器", category: "オフィス什器", item: "特注什器", qty: "40台", budget: 700, spec: "一部調整あり", repeat: "今回だけ", vendors: 5, known: 3, dueDays: 150 } },
  { q: "仕様が決まったノートPCを200台買う", expect: "競争できる手法を選び、価格評価を提案する（追加の確認例）",
    form: { title: "ノートPCの更新", category: "IT機器", item: "ノートPC", qty: "200台", budget: 3000, spec: "標準品", repeat: "今回だけ", vendors: 5, known: 4, dueDays: 90 } },
];
if (typeof module !== "undefined") module.exports = PRESETS;
