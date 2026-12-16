// 「このプランの確認」の図: 日付はカレンダー、株価・プレミアム価格はグラフで表示する(HTML文字列を返す純粋関数)
import { weekday, parseYmd, isTradingDay } from "./usMarket.js";

const money = (v) => v.toFixed(2);
const signed = (v) => `${v < -0.0049 ? "−" : "+"}${Math.abs(v).toFixed(2)}`;
const usd = (v) => `${Math.abs(Math.round(v)).toLocaleString("ja-JP")}ドル`;
const n1 = (v) => v.toFixed(1);

// 文字の幅の目安(全角=fs、半角=fs×0.58)。ラベルが重ならない段を決めるために使う
const textWidth = (s, fs) => [...s].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? fs : fs * 0.58), 0);
const anchorAt = (x, w) => (x < w * 0.22 ? "start" : x > w * 0.78 ? "end" : "middle");

// ---- カレンダー(基準日・2週間前の判断日・3日前の決済日・満期日) ----
export function renderExpiryCalendar({ asOf, review, close, expiry }) {
  const marks = [
    { d: asOf, cls: "base", name: "基準日（最新の終値の日）" },
    { d: review, cls: "review", name: "2週間前の判断日" },
    { d: close, cls: "close", name: "3日前の決済日" },
    { d: expiry, cls: "expiry", name: "満期日" },
  ].filter((m) => m.d);
  const byDate = Object.fromEntries(marks.map((m) => [m.d, m]));
  const months = [...new Set(marks.map((m) => m.d.slice(0, 7)))].sort();
  const wd = ["日", "月", "火", "水", "木", "金", "土"];
  const head = wd.map((w) => `<span class="cal-wd">${w}</span>`).join("");
  const monthHtml = (ym) => {
    const y = Number(ym.slice(0, 4));
    const m = Number(ym.slice(5, 7));
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let cells = "<span></span>".repeat(weekday(`${ym}-01`));
    for (let day = 1; day <= last; day++) {
      const d = `${ym}-${String(day).padStart(2, "0")}`;
      const mark = byDate[d];
      const cls = ["cal-day"];
      if (!isTradingDay(d)) cls.push("off");
      if (d > asOf && d < expiry) cls.push("in-range");
      if (mark) cls.push(`mark-${mark.cls}`);
      cells += `<span class="${cls.join(" ")}"${mark ? ` title="${mark.name}"` : ""}>${day}</span>`;
    }
    return `<div class="cal-month"><div class="cal-title">${y}年${m}月</div><div class="cal-grid">${head}${cells}</div></div>`;
  };
  // 月が飛ぶときは、間に「…」を入れる
  const monthNo = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
  const body = months.map((ym, i) =>
    (i > 0 && monthNo(ym) - monthNo(months[i - 1]) > 1 ? '<div class="cal-gap">…</div>' : "") + monthHtml(ym)).join("");
  const label = (d) => `${parseYmd(d).getUTCMonth() + 1}/${parseYmd(d).getUTCDate()}（${wd[weekday(d)]}）`;
  const legend = marks.map((m) => `<span class="cal-key"><i class="mark-${m.cls}"></i>${m.name} <b>${label(m.d)}</b></span>`).join("");
  return `<div class="cal">${body}</div><div class="cal-legend">${legend}<span class="cal-key"><i class="off"></i>灰色の日付＝休場日</span></div>`;
}

// ---- 買い戻し価格(プレミアム価格)の目盛り: 利確・受取・ロスカットの逆指値 ----
export function renderExitPriceChart({ premium, target, stopLo, stopHi, basis = "" }) {
  if (!(premium > 0)) return "";
  const hasStop = stopHi > 0 && stopLo > 0; // 損切の基準が「資金の2%まで」で、資金・枚数が未入力のときは、逆指値を描かない
  const W = 420;
  const H = 128;
  const L = 16;
  const R = 16;
  const max = Math.max(hasStop ? stopHi : 0, premium, target) * 1.15;
  const X = (v) => L + (v / max) * (W - L - R);
  const barY = 54;
  const barH = 18;
  const text = (x, y, s, color, bold = true) =>
    `<text x="${n1(x)}" y="${y}" font-size="12.5" font-weight="${bold ? 700 : 400}" text-anchor="${anchorAt(x, W)}" fill="${color}">${s}</text>`;
  const tick = (x, y1, y2, color) => `<line x1="${n1(x)}" x2="${n1(x)}" y1="${y1}" y2="${y2}" stroke="${color}" stroke-width="2"/>`;
  const range = !hasStop ? "" : Math.abs(stopHi - stopLo) < 0.005 ? money(stopHi) : `${money(stopLo)}〜${money(stopHi)}`;
  const lossRange = !hasStop ? "" : Math.abs(stopHi - stopLo) < 0.005 ? money(stopHi - premium) : `${money(stopLo - premium)}〜${money(stopHi - premium)}`;
  const xs = hasStop ? (X(stopLo) + X(stopHi)) / 2 : 0;
  let s = `<rect x="${n1(X(0))}" y="${barY}" width="${n1(X(premium) - X(0))}" height="${barH}" fill="var(--gA)" opacity=".35"/>`
    + `<rect x="${n1(X(premium))}" y="${barY}" width="${n1(X(max) - X(premium))}" height="${barH}" fill="var(--gC)" opacity=".3"/>`;
  if (hasStop && stopHi - stopLo >= 0.005) s += `<rect x="${n1(X(stopLo))}" y="${barY}" width="${n1(X(stopHi) - X(stopLo))}" height="${barH}" fill="var(--gC)" opacity=".75"/>`;
  // 利確(上)
  s += tick(X(target), barY - 8, barY + barH, "var(--gA)")
    + text(X(target), 20, `利確 ${money(target)}`, "var(--gA)")
    + text(X(target), 36, `利益 ${signed(premium - target)}`, "var(--gA)", false);
  // 逆指値(上)
  if (hasStop) s += tick(X(stopLo), barY - 8, barY + barH, "var(--gC)") + tick(X(stopHi), barY - 8, barY + barH, "var(--gC)")
    + text(xs, 20, `逆指値 ${range}`, "var(--gC)")
    + text(xs, 36, `損失 −${lossRange}`, "var(--gC)", false);
  // 受取(下)
  s += tick(X(premium), barY, barY + barH + 8, "var(--fg)")
    + text(X(premium), barY + barH + 24, `受取 ${money(premium)}（損益ゼロ）`, "var(--fg)");
  s += `<text x="${L}" y="${H - 6}" font-size="11" fill="var(--muted)">← 安く買い戻すほど利益</text>`
    + `<text x="${W - R}" y="${H - 6}" font-size="11" text-anchor="end" fill="var(--muted)">高く買い戻すほど損失 →</text>`;
  return `<div class="viz-title">買い戻し価格（1株あたりのプレミアム価格）${basis ? `<span class="viz-basis">　損切の基準：${basis}</span>` : ""}</div>`
    + `<svg class="viz-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="利確・受取・逆指値の価格">${s}</svg>`;
}

// 区間の幅を、合計はそのまま、どの区間も最低幅以上になるように配り直す
function spreadWidths(natural, mins, total) {
  const sumMin = mins.reduce((a, b) => a + b, 0);
  if (sumMin >= total) return mins.map((m) => (m * total) / sumMin);
  const sum = (k) => natural.reduce((acc, n, i) => acc + Math.max(mins[i], n * k), 0);
  let lowK = 0;
  let highK = 1;
  while (sum(highK) < total) highK *= 2;
  for (let i = 0; i < 40; i++) {
    const mid = (lowK + highK) / 2;
    if (sum(mid) > total) highK = mid; else lowK = mid;
  }
  return natural.map((n, i) => Math.max(mins[i], n * lowK));
}

// ---- 満期時の損益グラフ: 横＝満期時の株価、縦＝1株あたりの損益 ----
export function renderPayoffChart({ price, strike, strikeFar = null, premium, itmWhen, group }) {
  if (!(premium > 0) || !(price > 0) || !(strike > 0)) return "";
  const below = itmWhen === "below"; // プット
  const sell = group === "sell";
  const spread = strikeFar !== null && strikeFar > 0;
  const leg = (S, K) => Math.max(below ? K - S : S - K, 0);
  const pnl = (S) => {
    const v = leg(S, strike) - (spread ? leg(S, strikeFar) : 0);
    return sell ? premium - v : v - premium;
  };
  const be = below ? strike - premium : strike + premium;
  const keys = [price, strike, be, ...(spread ? [strikeFar] : [])].filter((v) => v > 0);
  const lo = Math.max(0, Math.min(...keys) * 0.9);
  const hi = Math.max(...keys) * 1.1;
  const points = [...new Set([lo, hi, strike, be, ...(spread ? [strikeFar] : [])])].filter((v) => v >= lo && v <= hi).sort((a, b) => a - b);
  const values = points.map(pnl);
  let yMin = Math.min(0, ...values);
  let yMax = Math.max(0, ...values);
  const span = yMax - yMin || 1;
  yMin -= span * 0.18;
  yMax += span * 0.18;

  const W = 420;
  const L = 14;
  const R = 14;
  const rows = [];
  // 縦の線(いまの株価・権利行使価格・損益分岐点)の名前は、グラフの上に、重ならない段に並べる
  const vlines = [
    { v: price, text: `いま ${money(price)}`, color: "var(--accent)" },
    { v: strike, text: `${spread ? (sell ? "売り" : "買い") : "権利行使"} ${money(strike)}`, color: "var(--fg)" },
    ...(spread ? [{ v: strikeFar, text: `${sell ? "買い" : "売り"} ${money(strikeFar)}`, color: "var(--muted)" }] : []),
    { v: be, text: `損益分岐 ${money(be)}`, color: "var(--gradPurple)" },
  ].filter((l) => l.v >= lo && l.v <= hi).sort((a, b) => a.v - b.v);
  // 横の位置: 縦の線どうし(権利行使価格・損益分岐点・いまの株価)が近いと読めないので、間を最低88あける。
  // そのため横軸は、実際の価格差の比率ではない(順番と、各価格の位置は正しい)
  const knots = [...new Set([lo, ...vlines.map((l) => l.v), hi])].sort((a, b) => a - b);
  const usable = W - L - R;
  const natural = knots.slice(1).map((v, i) => ((v - knots[i]) / (hi - lo)) * usable);
  const widths = spreadWidths(natural, natural.map((_, i) => (i === 0 || i === natural.length - 1 ? 40 : 88)), usable);
  const widened = widths.some((w, i) => Math.abs(w - natural[i]) > 2);
  const X = (v) => {
    let x = L;
    for (let i = 0; i < widths.length; i++) {
      if (v <= knots[i + 1]) return x + ((v - knots[i]) / (knots[i + 1] - knots[i])) * widths[i];
      x += widths[i];
    }
    return x;
  };
  for (const l of vlines) {
    const w = textWidth(l.text, 12);
    const x = X(l.v);
    const a = anchorAt(x, W);
    const x1 = a === "start" ? x : a === "end" ? x - w : x - w / 2;
    let row = rows.findIndex((end) => x1 > end + 14);
    if (row < 0) { row = rows.length; rows.push(0); }
    rows[row] = x1 + w;
    l.row = row;
    l.anchor = a;
  }
  const ROW = 28; // ラベルの段の間隔
  const T = 8 + rows.length * ROW;
  const H = T + 150 + 34;
  const Y = (v) => T + ((yMax - v) / (yMax - yMin)) * 150;

  let s = "";
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const color = pnl((a + b) / 2) >= 0 ? "var(--gA)" : "var(--gC)";
    s += `<polygon points="${n1(X(a))},${n1(Y(0))} ${n1(X(a))},${n1(Y(pnl(a)))} ${n1(X(b))},${n1(Y(pnl(b)))} ${n1(X(b))},${n1(Y(0))}" fill="${color}" opacity=".22"/>`
      + `<line x1="${n1(X(a))}" y1="${n1(Y(pnl(a)))}" x2="${n1(X(b))}" y2="${n1(Y(pnl(b)))}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
  }
  s += `<line x1="${L}" x2="${W - R}" y1="${n1(Y(0))}" y2="${n1(Y(0))}" stroke="var(--muted)" stroke-width="1"/>`;
  const labelY = (l) => 18 + l.row * ROW;
  for (const l of vlines) {
    const x = n1(X(l.v));
    s += `<line x1="${x}" x2="${x}" y1="${labelY(l) + 6}" y2="${T + 150}" stroke="${l.color}" stroke-width="1.5" stroke-dasharray="4 3" opacity=".8"/>`;
  }
  // 名前は、すべての点線の後に描き、文字の周りを背景色でふちどる(点線が文字を横切らないように)
  for (const l of vlines) {
    s += `<text x="${n1(X(l.v))}" y="${labelY(l)}" font-size="12" font-weight="700" text-anchor="${l.anchor}" fill="${l.color}" stroke="var(--card)" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${l.text}</text>`;
  }
  s += `<circle cx="${n1(X(be))}" cy="${n1(Y(0))}" r="4.5" fill="var(--gradPurple)"/>`;
  // 左右の端の損益
  const endLabel = (S, x, anchor) => {
    const v = pnl(S);
    const y = v >= 0 ? Y(v) - 7 : Y(v) + 15;
    return `<text x="${x}" y="${n1(y)}" font-size="12.5" font-weight="700" text-anchor="${anchor}" fill="${v >= 0 ? "var(--gA)" : "var(--gC)"}" stroke="var(--card)" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${v >= 0 ? "利益" : "損失"} ${signed(v)}</text>`;
  };
  s += endLabel(lo, L + 2, "start") + endLabel(hi, W - R - 2, "end");
  s += `<text x="${L}" y="${H - 8}" font-size="11" fill="var(--muted)">← 株価が安い</text>`
    + `<text x="${W / 2}" y="${H - 8}" font-size="11" text-anchor="middle" fill="var(--muted)">満期時の株価</text>`
    + `<text x="${W - R}" y="${H - 8}" font-size="11" text-anchor="end" fill="var(--muted)">株価が高い →</text>`;

  // グラフの下の一言
  const side = below ? "下回る" : "上回る";
  const keep = below ? "以上" : "以下";
  const per = (v) => `1株${money(v)}（1枚で${usd(v * 100)}）`;
  let caption;
  if (sell) {
    const maxLoss = spread ? Math.abs(strike - strikeFar) - premium : below ? strike - premium : null;
    const lossText = maxLoss === null ? "上限がありません（株価が上がるほど増えます）"
      : `最大で ${per(maxLoss)}${spread ? "" : "（株価が0になったとき）"}`;
    caption = `満期時の株価が<b>${money(be)}${keep}</b>なら損失になりません。利益は最大 ${per(premium)}。${side}ほど損失になり、損失は${lossText}。`;
  } else {
    const maxGain = spread ? Math.abs(strike - strikeFar) - premium : below ? strike - premium : null;
    const gainText = maxGain === null ? "上限がありません（株価が上がるほど増えます）"
      : `最大で ${per(maxGain)}${spread ? "" : "（株価が0になったとき）"}`;
    caption = `満期時の株価が<b>${money(be)}</b>を${side}と利益になります。利益は${gainText}。損失は最大 ${per(premium)}（支払ったプレミアム）。`;
  }
  return `<div class="viz-title">満期時の損益（縦：1株あたりの損益／横：満期時の株価）</div>`
    + `<svg class="viz-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="満期時の損益グラフ">${s}</svg>`
    + (widened ? `<div class="viz-title">※線が重ならないように、横の間隔を広げて描いています（実際の価格差の比率とは異なります）。</div>` : "")
    + `<p class="viz-caption">${caption}</p>`;
}
