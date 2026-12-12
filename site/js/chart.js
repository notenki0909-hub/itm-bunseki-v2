// 日数別ITM確率の棒グラフをSVG文字列として生成する（純粋関数）。
// 既存の「銘柄診断ツール」サイトと同じくインラインSVG方式（外部チャートライブラリ不使用）。

// 色はその日のITM率(絶対値)を表す。売り/買いでしきい値・色が異なる
// (売りはITMが少ないほど良いので寒色系中心、買いはITMが多いほど良いので
// 暖色系中心、というように基準そのものを分けている)。
import { otmRateColor } from "./heatmap.js";

const LIGHT_GRAY = "color-mix(in srgb, var(--muted) 25%, var(--card))";
const LIGHT_YELLOW = "color-mix(in srgb, var(--gradYellow) 55%, var(--card))";

export const DAY_PROB_BANDS = {
  sell: [
    { max: 0.05, label: "5%以下", color: "var(--gradLightBlue)" },
    { max: 0.10, label: "5〜10%", color: "var(--gradBlue)" },
    { max: Infinity, label: "10%超", color: "var(--gradPurple)" },
  ],
  buy: [
    { max: 0.10, label: "10%未満", color: LIGHT_GRAY },
    { max: 0.20, label: "10〜20%", color: LIGHT_YELLOW },
    { max: 0.30, label: "20〜30%", color: "var(--gradOrange)" },
    { max: Infinity, label: "30%以上", color: "var(--gradRed)" },
  ],
};

function barColor(v, group) {
  const bands = DAY_PROB_BANDS[group] || DAY_PROB_BANDS.sell;
  const band = bands.find((b) => v <= b.max);
  return band ? band.color : bands[bands.length - 1].color;
}

/**
 * @param {(number|null)[]} dayProb dayProb[d-1] = d営業日後のITM確率(0-1)
 * @param {'sell'|'buy'} group 色の基準を売り/買いで切り替えるために使う
 * @param {'itm'|'otm'} mode "otm"のときは、各営業日のOTM確率(=1−ITM確率)を、OTM率の7段階配色で表示する
 * @returns {string} SVG文字列
 */
// narrow=true は、スマホの幅向け。横の寸法を小さくして描くので、文字が縮まずに読める
export function renderDayProbChart(dayProb, group, mode = "itm", narrow = false) {
  const isOtm = mode === "otm";
  const w = narrow ? 360 : 640;
  const leftPad = narrow ? 40 : 34;
  const rightPad = narrow ? 13 : 8; // 右端の日数(3桁)が切れないように
  const topPad = 10;
  const bottomPad = narrow ? 24 : 22;
  const chartH = narrow ? 170 : 160;
  const font = narrow ? 11 : 9;
  const h = topPad + chartH + bottomPad;
  const n = dayProb.length;
  const slot = n > 0 ? (w - leftPad - rightPad) / n : 0;
  const barGap = !narrow || slot > 5 ? 2 : slot > 2.5 ? 0.7 : 0; // 狭い幅で日数が多いときは、すき間を詰める
  const barW = n > 0 ? slot - barGap : 0;

  let bars = "";
  let hits = ""; // クリックで説明を出すための、各営業日の列全体を覆う透明な領域(ITM率0%の棒もクリックできるように)
  let labels = "";
  const labelStep = Math.max(1, Math.ceil(n / (narrow ? 7 : 15)));

  for (let i = 0; i < n; i++) {
    const v = dayProb[i] === null ? null : (isOtm ? 1 - dayProb[i] : dayProb[i]);
    const x = leftPad + i * (barW + barGap);
    const barH = v === null ? 0 : Math.max(0, v) * chartH;
    const y = topPad + (chartH - barH);
    const color = v === null ? "var(--line)" : (isOtm ? otmRateColor(v, group) : barColor(v, group));
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" fill="${color}"></rect>`;
    const tip = `${i + 1}営業日後${isOtm ? "のOTM" : ""}: ${v === null ? "データ不足" : (v * 100).toFixed(1) + "%"}`;
    hits += `<rect class="chart-hit" data-tip="${tip}" x="${(x - barGap / 2).toFixed(1)}" y="${topPad}" width="${(barW + barGap).toFixed(1)}" height="${chartH}" fill="transparent"></rect>`;
    const tooCloseToLast = narrow && i !== n - 1 && n - (i + 1) < labelStep * 0.6; // 最後の数字と重なる目盛りは出さない
    if (((i + 1) % labelStep === 0 || i === 0 || i === n - 1) && !tooCloseToLast) {
      labels += `<text x="${(x + barW / 2).toFixed(1)}" y="${h - 6}" font-size="${font}" text-anchor="middle" fill="var(--muted)">${i + 1}</text>`;
    }
  }

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = topPad + chartH * (1 - f);
    return `<line x1="${leftPad}" y1="${y.toFixed(1)}" x2="${w - rightPad}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>` +
      `<text x="${leftPad - 6}" y="${(y + 3).toFixed(1)}" font-size="${font}" text-anchor="end" fill="var(--muted)">${Math.round(f * 100)}%</text>`;
  }).join("");

  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="過去の営業日ごとの${isOtm ? "OTM" : "ITM"}確率">` +
    gridLines + bars + hits + labels +
    `</svg>`;
}

// ---- 満期までの値動きの目安(コーン図)と、ITMの水準 ----
// 左: 直近の株価(終値)の推移。右: いまの株価を起点に、満期まで広がる±1σ・±2σの範囲(HVから求めた目安)。
// 赤い横線=ITMとみなす水準(権利行使価格。判定する深さを入れていれば、その分だけ奥)。線の先(プット系は下、コール系は上)がITM側。
// 帯の幅は、現在値×σ×√(経過日数÷満期までの日数)(線形)。画面の「±◯ドル」と同じ計算。純粋関数(SVG文字列を返す)。
// ---- コーン図の色・線の設定(グラフと、グラフの下の説明で、同じ設定を使う。色を変えるときは、ここだけを直す) ----
// fill=面の色、stroke=線の色、width=線の太さ、dash=破線の形、text=説明文の文字の色(省略時はstroke。面だけのものは、読める濃さの同系色)
export const CONE_STYLE = {
  hv1: { fill: "color-mix(in srgb, var(--accent) 24%, transparent)", stroke: "var(--accent)", width: 1 },
  hv2: { fill: "color-mix(in srgb, var(--accent) 10%, transparent)", stroke: "none", text: "color-mix(in srgb, var(--accent) 55%, transparent)" },
  iv: { fill: "color-mix(in srgb, var(--gradOrange) 10%, transparent)", stroke: "var(--gradOrange)", width: 1.8, dash: "6 3" },
  emp: { fill: "color-mix(in srgb, var(--muted) 30%, transparent)", stroke: "var(--muted)", width: 1.2 },
  minmax: { stroke: "var(--fg)", width: 1.3, dash: "2 3", opacity: 0.7 },
  itm: { stroke: "var(--gradRed)", width: 1.8, dash: "6 4" },
  itmZone: { fill: "color-mix(in srgb, var(--gradRed) 12%, transparent)", stroke: "none", text: "color-mix(in srgb, var(--gradRed) 55%, transparent)" },
  itmStrike: { stroke: "var(--gradRed)", width: 1.4 },
  be: { stroke: "var(--gradPurple)", width: 1.8, dash: "2 4" },
  stop: { stroke: "#16a34a", width: 2.4, dash: "9 4" },
  limit: { stroke: "#16a34a", width: 1.6, dash: "2 4" },
  mark: { stroke: "var(--muted)", width: 1 },
};
// 説明用の見本(グラフと同じ色・線の形の、小さな図)と、文字の色
export function coneSwatch(key) {
  const st = CONE_STYLE[key];
  const w = 30;
  const h = 12;
  let inner;
  if (st.fill) {
    const sk = st.stroke === "none" ? "var(--line)" : st.stroke;
    inner = `<rect x="0.5" y="1.5" width="${w - 1}" height="${h - 3}" rx="2" fill="${st.fill}" stroke="${sk}" stroke-width="${st.stroke === "none" ? 1 : st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ""}/>`;
  } else {
    inner = `<line x1="1" y1="${h / 2}" x2="${w - 1}" y2="${h / 2}" stroke="${st.stroke}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ""}${st.opacity ? ` opacity="${st.opacity}"` : ""}/>`;
  }
  return `<svg class="cone-sw" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`;
}
export const coneTextColor = (key) => CONE_STYLE[key].text || CONE_STYLE[key].stroke;

/**
 * @param {object} p
 * @param {number[]} p.pastCloses 直近の終値(古い順。最後がいまの株価)
 * @param {number} p.price いまの株価
 * @param {number} p.days 満期までの営業日数
 * @param {number} p.sigmaPct 満期までの1σ(割合。0.08=±8%)
 * @param {number} p.barrier ITMの水準の株価
 * @param {'below'|'above'} p.itmWhen ITMが現在値の下側(プット系)か上側(コール系)か
 * @param {string} p.nowLabel 「いま」の下に出す文字(日付など)
 * @param {string} p.expiryLabel 満期の下に出す文字
 * @param {string} p.barrierLabel ITMの水準に添える文字
 * @param {number|null} p.markBefore 満期のこの営業日数前に縦線を引く(満期までの日数より小さいときだけ。例: 10＝満期の10営業日前)。その位置の±1σの株価も出す
 * @param {string} p.markLabel 縦線の下に出す文字(日付など)
 * @param {number|null} p.halfBefore 満期の何営業日前に「満期までの期間の半分」の縦線を引くか(満期までの日数の半分。markBeforeより長いときだけ)
 * @param {string} p.halfLabel その縦線の下に出す文字
 * @param {number|null} p.ivSigmaPct IV基準の満期までの1σ(割合)。あれば、HV基準の帯(青)にIV基準の±1σの帯(オレンジ)を重ねる
 * @param {number} p.vScale 縦の高さの倍率。1＝基準の高さ(300)。初期は2
 * @param {number|null} p.itmStrike 権利行使価格(ITMの水準)。判定の基準(barrier)と違うとき(深さあり・損益分岐点基準)だけ、細い赤の実線で引く
 * @param {number|null} p.stopLine 設定した損切ラインの株価(リスク確認で選んだ場面)。あれば、緑の太い破線で引く
 * @param {number|null} p.limitLine 損失が資金の2%になる株価(買い戻し価格の上限を、株価に換算した値)。あれば、緑の細い点線で引く
 * @param {number|null} p.breakEven 損益分岐点の株価(権利行使価格±プレミアム)。あれば、紫の点線で引く
 * @param {boolean} p.focus trueなら、縦軸を「ITMの水準のまわり」に絞った拡大図にする(ITMの水準と、満期時の各線が近い範囲)
 * @param {{lo:number[],hi:number[],min:number[],max:number[]}|null} p.empCone 過去の実績の帯(営業日ごとの変化率。k=0〜days)。あれば、約68%の範囲を灰色の帯、最小・最大を点線で重ねる
 */
export function renderConeChart({ pastCloses, price, days, sigmaPct, barrier, itmWhen, nowLabel = "いま", expiryLabel = "満期", barrierLabel = "ITMの水準", markBefore = null, markLabel = "", halfBefore = null, halfLabel = "", ivSigmaPct = null, empCone = null, vScale = 2, focus = false, breakEven = null, itmStrike = null, stopLine = null, limitLine = null, stopLabel = "損切ライン", limitLabel = "資金2%の線", narrow = false, halfShort = "", markShort = "" }) {
  // narrow=true は、スマホの幅向け。横の寸法を小さくして描く(文字が縮まない)。
  // 右端の名前は短くし、途中の縦線の±1σの株価は、図に書かず、図の下に文章で出す
  const w = narrow ? 360 : 640;
  const h = Math.round((narrow ? 230 : 300) * vScale); // 縦の高さ。基準は300(倍率1)
  const padL = narrow ? 34 : 50;
  const fs = narrow ? 11 : 10.5;
  // 右端の価格ラベルの幅(権利行使価格・手仕舞いの線などの長いラベルが切れないように)
  const textW = (t) => [...t].reduce((a, ch) => a + (ch.charCodeAt(0) < 256 || ch === "−" || ch === "×" ? 6.3 : 11), 0);
  const names = narrow
    ? { max: "最大", hi: "84%", lo: "16%", min: "最小", be: "損益分岐", limit: "資金2%", stop: stopLabel.startsWith("手仕舞い") ? "手仕舞い" : "損切" }
    : { max: "実績最大", hi: "実績84%", lo: "実績16%", min: "実績最小", be: "損益分岐点", limit: limitLabel, stop: stopLabel };
  const longest = [`いま ${price.toFixed(1)}`, `HV +1σ ${(price * (1 + sigmaPct)).toFixed(1)}`, `権利行使 ${(itmStrike ?? barrier).toFixed(1)}`, `手仕舞い ${(stopLine ?? price).toFixed(1)}`, `損益分岐 ${(breakEven ?? price).toFixed(1)}`];
  const need = Math.ceil(Math.max(...longest.map(textW))) + 9;
  const hasStopLabel = stopLine !== null && Number.isFinite(stopLine) ? Math.ceil(textW(`${stopLabel} ${stopLine.toFixed(1)}`) * fs / 11) + 9 : 0;
  const padR = narrow ? need : Math.max(112, hasStopLabel); // 広い幅でも、長い名前の手仕舞いの線は、切れないように広げる
  const padT = 14;
  const padB = 58; // 下に、満期までの半分・2週間前の日付を2段で出すため、広く取る
  const nPast = Math.max(1, pastCloses.length - 1);
  const xNow = padL + (w - padL - padR) * 0.3;
  const xEnd = w - padR;
  const xPast = (k) => padL + (xNow - padL) * (k / nPast);
  const xFut = (t) => xNow + (xEnd - xNow) * (t / days);

  const hasIv = ivSigmaPct !== null && ivSigmaPct > 0;
  const spanSig = Math.max(2 * sigmaPct, hasIv ? ivSigmaPct : 0);
  const empMin = empCone ? Math.min(...empCone.min) : 0;
  const empMax = empCone ? Math.max(...empCone.max) : 0;
  const beV = breakEven !== null && Number.isFinite(breakEven) ? breakEven : barrier;
  const itmV = itmStrike !== null && Number.isFinite(itmStrike) ? itmStrike : barrier;
  const hasStop = stopLine !== null && Number.isFinite(stopLine);
  const stopV = hasStop ? stopLine : barrier;
  const hasLimit = limitLine !== null && Number.isFinite(limitLine);
  const limitV = hasLimit ? limitLine : barrier;
  const lo = Math.min(...pastCloses, price * (1 - spanSig), price * (1 + empMin), barrier, beV, itmV, stopV, limitV);
  const hi = Math.max(...pastCloses, price * (1 + spanSig), price * (1 + empMax), barrier, beV, itmV, stopV, limitV);
  let yMin;
  let yMax;
  if (focus) {
    // ITMの水準のまわり: ITMの水準と、満期時の、ITM側に近い各線(HV・IVの1σ、実績の16%または84%と最小または最大)を含む範囲
    const sgn = itmWhen === "below" ? -1 : 1;
    const last = (arr) => arr[arr.length - 1];
    const vals = [barrier, beV, itmV, stopV, limitV, price * (1 + sgn * sigmaPct)];
    if (hasIv) vals.push(price * (1 + sgn * ivSigmaPct));
    if (empCone) vals.push(price * (1 + last(sgn < 0 ? empCone.lo : empCone.hi)), price * (1 + last(sgn < 0 ? empCone.min : empCone.max)));
    const fLo = Math.min(...vals);
    const fHi = Math.max(...vals);
    const fPad = Math.max((fHi - fLo) * 0.15, price * 0.01);
    yMin = fLo - fPad;
    yMax = fHi + fPad;
  } else {
    const pad = (hi - lo) * 0.06;
    yMin = lo - pad;
    yMax = hi + pad;
  }
  const y = (v) => padT + (h - padT - padB) * (1 - (v - yMin) / (yMax - yMin));
  const f = (v) => v.toFixed(1);

  // 左のグリッド線と価格の目盛り(5本)
  let grid = "";
  const gridN = Math.max(4, Math.round(h / 60));
  for (let i = 0; i <= gridN; i++) {
    const v = yMin + ((yMax - yMin) * i) / gridN;
    grid += `<line x1="${padL}" y1="${f(y(v))}" x2="${xEnd}" y2="${f(y(v))}" stroke="var(--line)" stroke-width="1"/>`
      + `<text x="${padL - 6}" y="${f(y(v) + 3)}" font-size="${narrow ? 11 : 10}" text-anchor="end" fill="var(--muted)">${v.toFixed(v >= 100 ? 0 : 1)}</text>`;
  }

  // コーン(±1σ・±2σ)
  const steps = 24;
  const band = (mult, sig = sigmaPct) => {
    const up = [];
    const dn = [];
    for (let s = 0; s <= steps; s++) {
      const t = (days * s) / steps;
      const spread = price * sig * mult * Math.sqrt(t / days);
      up.push(`${f(xFut(t))},${f(y(price + spread))}`);
      dn.push(`${f(xFut(t))},${f(y(price - spread))}`);
    }
    return `${up.join(" ")} ${dn.reverse().join(" ")}`;
  };
  const cone = `<polygon points="${band(2)}" fill="${CONE_STYLE.hv2.fill}" stroke="none"/>`
    + `<polygon points="${band(1)}" fill="${CONE_STYLE.hv1.fill}" stroke="${CONE_STYLE.hv1.stroke}" stroke-width="${CONE_STYLE.hv1.width}"/>`
    + (hasIv ? `<polygon points="${band(1, ivSigmaPct)}" fill="${CONE_STYLE.iv.fill}" stroke="${CONE_STYLE.iv.stroke}" stroke-width="${CONE_STYLE.iv.width}" stroke-dasharray="${CONE_STYLE.iv.dash}"/>` : "");

  // 過去の実績の帯(約68%の範囲＝灰色の帯、最小・最大＝点線)
  let emp = "";
  if (empCone) {
    const ptsOf = (arr) => arr.map((r, k) => `${f(xFut(k))},${f(y(price * (1 + r)))}`);
    const poly = (a, b) => `${ptsOf(a).join(" ")} ${ptsOf(b).reverse().join(" ")}`;
    emp = `<polygon points="${poly(empCone.hi, empCone.lo)}" fill="${CONE_STYLE.emp.fill}" stroke="${CONE_STYLE.emp.stroke}" stroke-width="${CONE_STYLE.emp.width}"/>`
      + `<polyline points="${ptsOf(empCone.max).join(" ")}" fill="none" stroke="${CONE_STYLE.minmax.stroke}" stroke-width="${CONE_STYLE.minmax.width}" stroke-dasharray="${CONE_STYLE.minmax.dash}" opacity="${CONE_STYLE.minmax.opacity}"/>`
      + `<polyline points="${ptsOf(empCone.min).join(" ")}" fill="none" stroke="${CONE_STYLE.minmax.stroke}" stroke-width="${CONE_STYLE.minmax.width}" stroke-dasharray="${CONE_STYLE.minmax.dash}" opacity="${CONE_STYLE.minmax.opacity}"/>`;
  }

  // ITM側の領域(赤い薄い帯)と、ITMの水準の線
  const yb = y(barrier);
  const zoneTop = itmWhen === "below" ? yb : padT;
  const zoneBottom = itmWhen === "below" ? h - padB : yb;
  const zone = `<rect x="${f(xNow)}" y="${f(zoneTop)}" width="${f(xEnd - xNow)}" height="${f(Math.max(0, zoneBottom - zoneTop))}" fill="${CONE_STYLE.itmZone.fill}"/>`;
  const barrierLine = `<line x1="${f(xNow)}" y1="${f(yb)}" x2="${f(xEnd)}" y2="${f(yb)}" stroke="${CONE_STYLE.itm.stroke}" stroke-width="${CONE_STYLE.itm.width}" stroke-dasharray="${CONE_STYLE.itm.dash}"/>`;
  // 権利行使価格(ITMの水準)の線(細い赤の実線)。判定の基準が別の価格(深さあり・損益分岐点)のときだけ
  const yitm = y(itmV);
  const itmLine = itmStrike !== null && Number.isFinite(itmStrike)
    ? `<line x1="${f(xNow)}" y1="${f(yitm)}" x2="${f(xEnd)}" y2="${f(yitm)}" stroke="${CONE_STYLE.itmStrike.stroke}" stroke-width="${CONE_STYLE.itmStrike.width}"/>`
    : "";
  // 損益分岐点の線(紫の点線)
  const ybe = y(beV);
  const beLine = breakEven !== null && Number.isFinite(breakEven)
    ? `<line x1="${f(xNow)}" y1="${f(ybe)}" x2="${f(xEnd)}" y2="${f(ybe)}" stroke="${CONE_STYLE.be.stroke}" stroke-width="${CONE_STYLE.be.width}" stroke-dasharray="${CONE_STYLE.be.dash}"/>`
    : "";
  // 設定した損切ラインの線(緑の太い破線)
  const ystop = y(stopV);
  const stopLineSvg = hasStop
    ? `<line x1="${f(xNow)}" y1="${f(ystop)}" x2="${f(xEnd)}" y2="${f(ystop)}" stroke="${CONE_STYLE.stop.stroke}" stroke-width="${CONE_STYLE.stop.width}" stroke-dasharray="${CONE_STYLE.stop.dash}"/>`
    : "";
  // 損失が資金の2%になる株価の線(緑の細い点線)
  const ylim = y(limitV);
  const limitLineSvg = hasLimit
    ? `<line x1="${f(xNow)}" y1="${f(ylim)}" x2="${f(xEnd)}" y2="${f(ylim)}" stroke="${CONE_STYLE.limit.stroke}" stroke-width="${CONE_STYLE.limit.width}" stroke-dasharray="${CONE_STYLE.limit.dash}"/>`
    : "";
  // ITMの水準(または損益分岐点)のラベル。いまの株価の点・線と重ならないよう、少し右にずらし、文字のまわりを背景色で縁取る(線の上でも読める)
  const barrierText = `<text x="${f(xNow + (narrow ? 5 : (xEnd - xNow) * 0.16))}" y="${f(itmWhen === "below" ? yb + 13 : yb - 5)}" font-size="11" font-weight="700" fill="var(--gradRed)" stroke="var(--card)" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${barrierLabel}</text>`;

  // 過去の株価
  const pastPts = pastCloses.map((c, k) => `${f(xPast(k))},${f(y(c))}`).join(" ");
  const past = `<polyline points="${pastPts}" fill="none" stroke="var(--muted)" stroke-width="1.6"/>`;

  // いまの株価(点と横の破線)、満期の縦線
  const nowDot = `<line x1="${f(xNow)}" y1="${f(y(price))}" x2="${f(xEnd)}" y2="${f(y(price))}" stroke="var(--fg)" stroke-width="1" stroke-dasharray="3 3" opacity="0.55"/>`
    + `<circle cx="${f(xNow)}" cy="${f(y(price))}" r="4" fill="var(--fg)"/>`;
  const expiryLine = `<line x1="${f(xNow)}" y1="${padT}" x2="${f(xNow)}" y2="${h - padB}" stroke="var(--line)" stroke-width="1"/>`
    + `<line x1="${f(xEnd)}" y1="${padT}" x2="${f(xEnd)}" y2="${h - padB}" stroke="var(--muted)" stroke-width="1"/>`;

  // 右端の価格ラベル(+1σ・いま・−1σ。IVがあれば、HV・IVの両方)。縦に近いものは、重ならないよう下へずらす
  const labItems = (hasIv || empCone)
    ? [
      { v: price * (1 + sigmaPct), text: `HV +1σ ${(price * (1 + sigmaPct)).toFixed(1)}`, color: "var(--accent)" },
      ...(hasIv ? [{ v: price * (1 + ivSigmaPct), text: `IV +1σ ${(price * (1 + ivSigmaPct)).toFixed(1)}`, color: "var(--gradOrange)" }] : []),
      { v: price, text: `いま ${price.toFixed(1)}`, color: "var(--fg)" },
      { v: price * (1 - sigmaPct), text: `HV −1σ ${(price * (1 - sigmaPct)).toFixed(1)}`, color: "var(--accent)" },
      ...(hasIv ? [{ v: price * (1 - ivSigmaPct), text: `IV −1σ ${(price * (1 - ivSigmaPct)).toFixed(1)}`, color: "var(--gradOrange)" }] : []),
    ]
    : [
      { v: price * (1 + sigmaPct), text: `+1σ ${(price * (1 + sigmaPct)).toFixed(1)}`, color: "var(--accent)" },
      { v: price, text: `いま ${price.toFixed(1)}`, color: "var(--fg)" },
      { v: price * (1 - sigmaPct), text: `−1σ ${(price * (1 - sigmaPct)).toFixed(1)}`, color: "var(--accent)" },
    ];
  if (empCone) {
    const e = (arr) => price * (1 + arr[arr.length - 1]);
    labItems.push(
      { v: e(empCone.max), text: `${names.max} ${e(empCone.max).toFixed(1)}`, color: "var(--fg)" },
      { v: e(empCone.hi), text: `${names.hi} ${e(empCone.hi).toFixed(1)}`, color: "var(--muted)" },
      { v: e(empCone.lo), text: `${names.lo} ${e(empCone.lo).toFixed(1)}`, color: "var(--muted)" },
      { v: e(empCone.min), text: `${names.min} ${e(empCone.min).toFixed(1)}`, color: "var(--fg)" },
    );
  }
  if (itmStrike !== null && Number.isFinite(itmStrike)) {
    labItems.push({ v: itmStrike, text: `権利行使 ${itmStrike.toFixed(1)}`, color: "var(--gradRed)" });
  }
  if (breakEven !== null && Number.isFinite(breakEven)) {
    labItems.push({ v: breakEven, text: `${names.be} ${breakEven.toFixed(1)}`, color: "var(--gradPurple)" });
  }
  if (hasLimit) {
    labItems.push({ v: limitLine, text: `${names.limit} ${limitLine.toFixed(1)}`, color: CONE_STYLE.limit.stroke });
  }
  if (hasStop) {
    labItems.push({ v: stopLine, text: `${names.stop} ${stopLine.toFixed(1)}`, color: CONE_STYLE.stop.stroke });
  }
  const nudge = (items) => {
    const sorted = items.map((it) => ({ ...it, yy: y(it.v) + 3 })).sort((p, q) => p.yy - q.yy);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].yy - sorted[i - 1].yy < fs + 3) sorted[i].yy = sorted[i - 1].yy + fs + 3;
    return sorted;
  };
  const inPlot = (yy) => yy >= padT + 6 && yy <= h - padB - 2;
  const rightLabels = nudge(labItems).filter((it) => inPlot(it.yy)).map((it) => `<text x="${f(xEnd + 6)}" y="${f(it.yy)}" font-size="${fs}" fill="${it.color}">${it.text}</text>`).join("");
  const bottomLabels = `<text x="${f(xNow)}" y="${h - padB + 20}" font-size="${fs}" text-anchor="middle" fill="var(--muted)">${nowLabel}</text>`
    + `<text x="${f(xEnd)}" y="${h - padB + 20}" font-size="${fs}" text-anchor="middle" fill="var(--muted)">${expiryLabel}</text>`
    + (narrow ? "" : `<text x="${f(padL)}" y="${h - padB + 20}" font-size="${fs}" text-anchor="start" fill="var(--muted)">直近${nPast}営業日</text>`);
  // 狭い幅では「いま」と重なるので、直近の日数は2段目に短く出す
  const pastLabelSvg = narrow
    ? `<text x="2" y="${h - 22}" font-size="${fs}" fill="var(--muted)">直近${nPast}日</text>`
    : "";

  // 満期のN営業日前の縦線と、その位置(いまからの経過日数＝days−N)の±1σの株価(IVがあれば、HV・IVの両方)。
  // 「満期までの期間の半分」(文字・株価は線の左側)と「2週間前＝満期の10営業日前」(右側)の2本。
  let mark = "";
  let markFoot = "";
  const markRows = []; // 狭い幅: 縦線の位置の±1σの株価を、図の下に文章で出す
  const addMark = (remain, label, short, side, footY, dash) => {
    if (remain === null || !(remain > 0) || !(remain < days)) return;
    const t = days - remain;
    const x = xFut(t);
    const line = "var(--muted)";
    const dx = side === "left" ? -6 : 6;
    const anchor = side === "left" ? ' text-anchor="end"' : "";
    // HVとIVの±1σの文字が近いとき(縦に12未満)は、IVの文字を、重ならない位置までずらす
    const yHvUp = y(price + price * sigmaPct * Math.sqrt(t / days));
    const yHvDn = y(price - price * sigmaPct * Math.sqrt(t / days));
    const row = [];
    const one = (sig, col, pre, isIv) => {
      const spread = price * sig * Math.sqrt(t / days);
      const vUp = price + spread;
      const vDn = price - spread;
      let sUp = 0;
      let sDn = 0;
      if (isIv) {
        const dUp = y(vUp) - yHvUp;
        if (Math.abs(dUp) < 12) sUp = (dUp <= 0 ? -1 : 1) * (12 - Math.abs(dUp));
        const dDn = y(vDn) - yHvDn;
        if (Math.abs(dDn) < 12) sDn = (dDn >= 0 ? 1 : -1) * (12 - Math.abs(dDn));
      }
      const dots = `<circle cx="${f(x)}" cy="${f(y(vUp))}" r="3.5" fill="${col}"/><circle cx="${f(x)}" cy="${f(y(vDn))}" r="3.5" fill="${col}"/>`;
      if (narrow) {
        row.push(`<span style="color:${col}">${pre}+1σ ${vUp.toFixed(1)}／−1σ ${vDn.toFixed(1)}</span>`);
        return dots;
      }
      return dots
        + `<text x="${f(x + dx)}" y="${f(y(vUp) - 5 + sUp)}"${anchor} font-size="10.5" font-weight="700" fill="${col}">${pre}+1σ ${vUp.toFixed(1)}</text>`
        + `<text x="${f(x + dx)}" y="${f(y(vDn) + 13 + sDn)}"${anchor} font-size="10.5" font-weight="700" fill="${col}">${pre}−1σ ${vDn.toFixed(1)}</text>`;
    };
    mark += `<line x1="${f(x)}" y1="${padT}" x2="${f(x)}" y2="${h - padB}" stroke="${line}" stroke-width="1.8" stroke-dasharray="${dash}"/>`
      + one(sigmaPct, "var(--accent)", (hasIv || empCone) ? "HV " : "")
      + (hasIv ? one(ivSigmaPct, "var(--gradOrange)", "IV ", true) : "");
    if (narrow) markRows.push(`<li><b>${label}</b><br>${row.join("<br>")}</li>`);
    markFoot += `<text x="${f(x)}" y="${footY}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${line}">${narrow ? short : label}</text>`;
  };
  addMark(halfBefore, halfLabel, halfShort, "left", h - 22, "2 3");
  // 2週間前の線が、右端(満期)に近い(右側に書くと、右端の価格ラベルに重なる)ときは、線の左側に書く
  addMark(markBefore, markLabel, markShort, markBefore !== null && (xEnd - xFut(days - markBefore)) < 90 ? "left" : "right", h - 6, "5 3");

  return `<svg viewBox="0 0 ${w} ${h}" class="chart cone-chart" role="img" aria-label="満期までの値動きの目安とITMの水準">`
    + `<defs><clipPath id="coneClip"><rect x="0" y="${padT}" width="${w}" height="${h - padT - padB}"/></clipPath></defs>`
    + grid + `<g clip-path="url(#coneClip)">` + zone + cone + emp + past + expiryLine + nowDot + barrierLine + itmLine + beLine + stopLineSvg + limitLineSvg + mark + `</g>`
    + barrierText + markFoot + pastLabelSvg + rightLabels + bottomLabels
    + `</svg>`
    + (markRows.length ? `<ul class="cone-mark-values">${markRows.join("")}</ul>` : "");
}

// ---- HVの過去1年の推移グラフ ----
// 過去1年の毎日について「その日までの直近◯営業日のHV」を並べた折れ線(約252点)。
// 灰色の点線=中央値(ふだんの水準)、赤い点=最大、青い点=最小、黒い点=いま。純粋関数(SVG文字列を返す)。
/**
 * @param {object} p
 * @param {{date:string, hv:number}[]} p.points 古い順。最後がいま
 * @param {number} p.median 中央値(割合)
 */
export function renderHvHistoryChart({ points, median, narrow = false }) {
  // narrow=true は、スマホの幅向け(横の寸法を小さくして描くので、文字が縮まない)
  const w = narrow ? 360 : 640;
  const h = narrow ? 240 : 250;
  const padL = narrow ? 38 : 46;
  const padR = narrow ? 10 : 22;
  const padT = narrow ? 24 : 16;
  const padB = narrow ? 30 : 34;
  const axisFont = narrow ? 11 : 10;
  const markFont = narrow ? 11 : 10.5;
  const n = points.length;
  const values = points.map((q) => q.hv);
  const maxV = Math.max(...values);
  const minV = Math.min(...values);
  const yMax = Math.max(maxV * 1.15, 0.05);
  const x = (i) => padL + ((w - padL - padR) * i) / Math.max(1, n - 1);
  const y = (v) => padT + (h - padT - padB) * (1 - v / yMax);
  const f = (v) => v.toFixed(1);
  const pct = (v) => `${(v * 100).toFixed(0)}%`;

  // 目盛り(0%から4等分)
  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const v = (yMax * i) / 4;
    grid += `<line x1="${padL}" y1="${f(y(v))}" x2="${w - padR}" y2="${f(y(v))}" stroke="var(--line)" stroke-width="1"/>`
      + `<text x="${padL - 6}" y="${f(y(v) + 3)}" font-size="${axisFont}" text-anchor="end" fill="var(--muted)">${pct(v)}</text>`;
  }

  // 日付の目盛り(5か所)
  let xlabels = "";
  for (const i of [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1]) {
    xlabels += `<text x="${f(x(i))}" y="${h - (narrow ? 10 : 14)}" font-size="${axisFont}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" fill="var(--muted)">${points[i].date.slice(0, 7)}</text>`;
  }

  const line = points.map((q, i) => `${f(x(i))},${f(y(q.hv))}`).join(" ");
  const area = `${f(x(0))},${f(y(0))} ${line} ${f(x(n - 1))},${f(y(0))}`;
  const curve = `<polygon points="${area}" fill="color-mix(in srgb, var(--accent) 16%, transparent)"/>`
    + `<polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="1.6"/>`;

  // 中央値(ふだんの水準)
  const med = `<line x1="${padL}" y1="${f(y(median))}" x2="${w - padR}" y2="${f(y(median))}" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="5 4"/>`
    + `<text x="${padL + 6}" y="${f(y(median) - 5)}" font-size="${markFont}" stroke="var(--info,var(--field))" stroke-width="3" stroke-linejoin="round" paint-order="stroke" fill="var(--muted)">ふだん（中央値）${pct(median)}</text>`;

  // 最大・最小・いま
  const iMax = values.indexOf(maxV);
  const iMin = values.indexOf(minV);
  const dot = (i, color, r) => `<circle cx="${f(x(i))}" cy="${f(y(values[i]))}" r="${r}" fill="${color}"/>`;
  const dateShort = (i) => points[i].date.slice(5);
  // 狭い幅では文字の割合が大きいので、端に寄せる範囲を広げる
  const rightFrom = narrow ? 0.75 : 0.8;
  const leftTo = narrow ? 0.2 : 0.1;
  const anchorFor = (i) => (i > n * rightFrom ? "end" : i < n * leftTo ? "start" : "middle");
  const dx = (i) => (i > n * rightFrom ? -6 : i < n * leftTo ? 6 : 0);
  let marks = "";
  marks += dot(iMin, "var(--gradLightBlue)", 4)
    + `<text x="${f(x(iMin) + dx(iMin))}" y="${f(y(minV) + 15)}" font-size="${markFont}" text-anchor="${anchorFor(iMin)}" fill="var(--fg)">最小 ${pct(minV)}（${dateShort(iMin)}）</text>`;
  marks += dot(iMax, "var(--gradRed)", 4);
  // 最大が「いま」に近いときは、ラベルを省き(「いま」のラベルと重なるため)、赤い点は黒い点と重ねる
  if (iMax < n - 3) {
    // 狭い幅: 「いま」の文字と近いときは、最大の文字を上へ逃がす
    let maxTextY = y(maxV) - 8;
    if (narrow && iMax > n * 0.4) maxTextY = Math.max(11, Math.min(maxTextY, y(values[n - 1]) - 8 - 14));
    marks += `<text x="${f(x(iMax) + dx(iMax))}" y="${f(maxTextY)}" font-size="${markFont}" text-anchor="${anchorFor(iMax)}" fill="var(--fg)">最大 ${pct(maxV)}（${dateShort(iMax)}）</text>`;
  }
  const last = n - 1;
  marks += dot(last, "var(--fg)", 4.5)
    + `<text x="${f(x(last) - 8)}" y="${f(y(values[last]) - 8)}" font-size="11" font-weight="700" text-anchor="end" fill="var(--fg)">いま ${(values[last] * 100).toFixed(1)}%</text>`;

  return `<svg viewBox="0 0 ${w} ${h}" class="chart hv-history-chart" role="img" aria-label="過去1年のHVの推移">`
    + grid + curve + med + marks + xlabels + `</svg>`;
}
