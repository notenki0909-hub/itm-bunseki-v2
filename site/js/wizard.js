// 順番に入力する画面(入口で売り／買いを選び、そのあと1つずつ入力する)。
// 入力欄は作り直さず、ページの入力欄そのものを一時的にこの画面へ移し、手順を変えるとき・閉じるときに元の位置へ戻す。
// こうすることで、入力の反映・注意書き・スプレッドの切り替えは、ページと同じ動きになる。

export const WIZARD_SEEN_KEY = "itm-tool-wizard-seen-v1";

const SIDES = {
  sell: { label: "売り", text: "プレミアムを受け取る<br>プット売り・コール売り" },
  buy: { label: "買い", text: "プレミアムを支払う<br>コール買い・プット買い" },
};

const field = (id) => document.getElementById(id)?.closest(".field") ?? null;
const num = (id) => Number(document.getElementById(id)?.value) || 0;
const isSpread = () => document.body.dataset.mode === "sp";

// 損切の方法(売り)。トータル資金額か発注枚数が未入力のあいだは、「資金の2%まで」を選べないようにする(価格を計算できないため)。
// 順番に入力する画面を出ているあいだだけ。閉じる・手順を変えるときに、元に戻す。
const STOP_CAP_LABEL = "資金の2%まで";
const stopCapOption = () => document.querySelector('#stopBasisSelect option[value="cap"]');
let stopForced = false; // 「資金の2%まで」だったのを、選べないため「1.9〜2倍」に変えた
function setStopBasis(value) {
  const select = document.getElementById("stopBasisSelect");
  if (!select || select.value === value) return;
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}
function resetStopOptions() {
  const o = stopCapOption();
  if (o) { o.disabled = false; o.textContent = STOP_CAP_LABEL; }
}
// 選べないようにして変えていた場合は、初期値の「資金の2%まで」に戻す
function restoreStopBasis() {
  if (!stopForced) return;
  stopForced = false;
  setStopBasis("cap");
}
// 選べないようにしたときは、その理由の文を返す
function limitStopOptions() {
  const select = document.getElementById("stopBasisSelect");
  const o = stopCapOption();
  if (!select || !o) return "";
  const missing = !(num("riskCapitalInput") > 0) ? "トータル資金額" : !(num("planQtyInput") >= 1) ? "発注する枚数" : "";
  if (!missing) { restoreStopBasis(); return ""; } // 戻って資金を入れた場合は、初期値に戻す
  o.disabled = true;
  o.textContent = `${STOP_CAP_LABEL}（${missing}を入れると選べます）`;
  if (select.value === "cap") { stopForced = true; setStopBasis("mult"); }
  return `${missing}が未入力のため、「${STOP_CAP_LABEL}」は選べません。選ぶときは、「戻る」で${missing}を入れてください。`;
}

// 手順の定義。els=この手順で表示する入力欄、check=「次へ」の前の確認(問題があれば文を返す)
function steps(page) {
  return [
    {
      title: "分析する銘柄のティッカーを入れてください",
      desc: "米国株のみ対応しています。「次へ」を押すと、株価を読み込みます。",
      els: () => [field("ticker")],
    },
    {
      title: "取引の種類を選んでください",
      desc: "プットかコールかを選びます。右のボタンで、単体の取引とスプレッド注文を切り替えます。",
      els: () => [field("typeSelect")],
    },
    {
      title: "エントリー条件を確認してください",
      desc: "エントリーの前提にする値動きです。初期値を入れてあります。変えない場合は、そのまま「次へ」を押してください。",
      els: () => [
        ...document.querySelectorAll("#conditionCard .form-row"),
        document.getElementById("conditionModeNote"),
        document.getElementById("condGate"),
      ],
    },
    {
      title: "満期日と権利行使価格を入れてください",
      desc: page === "buy"
        ? "権利行使価格は、証券会社のオプション表で選んだ価格です。売り側の権利行使価格の欄があるときは、必ず入れてください。上の欄は、空欄のとき下に出る値を使います。"
        : "権利行使価格は、証券会社のオプション表で選んだ価格です。買いの権利行使価格の欄があるときは、2つとも入れてください。",
      descNaked: "権利行使価格は、証券会社のオプション表で選んだ価格です。空欄のときは、欄の下に出る値を使います。",
      els: () => [field("windowDateInput"), field("rrSellStrikeInput"), field("rrBuyStrikeInput")],
      check: () => {
        if (!isSpread()) return "";
        if (!(num("rrSellStrikeInput") > 0) && page === "sell") return "スプレッド注文は、2つの権利行使価格を入れてください。";
        if (!(num("rrBuyStrikeInput") > 0)) return page === "buy" ? "スプレッド注文は、売り側の権利行使価格を入れてください。" : "スプレッド注文は、2つの権利行使価格を入れてください。";
        const warn = document.getElementById("rrBuyStrikeWarn")?.textContent.trim();
        return warn || "";
      },
    },
    {
      title: page === "sell" ? "受け取るプレミアムを入れてください" : "支払うプレミアムを入れてください",
      desc: page === "sell" ? "1株あたりの価格です。オプション表の価格を入れてください。空欄のまま進むと、理論値を採用します。" : "1株あたりの価格です。オプション表の価格を入れてください。",
      els: () => (page === "sell"
        ? [document.querySelector("#planInputsCard .ord-premmode, .wiz-fields .ord-premmode"), field("rrPremiumInput")]
        : [field("rrPayPremiumInput"), field("rrRecvPremiumInput")]),
      check: () => (page === "sell" || num("rrPayPremiumInput") > 0 ? "" : "プレミアムを入れてください。"), // 売りは、空欄でも進める(理論値を採用)
    },
    // 売りだけ: 受け取ったプレミアムの何%を利益として確定するか(空欄のときは、講座の基準の80%で計算する)
    ...(page === "sell" ? [{
      title: "何割利確するかを入れてください",
      desc: "受け取ったプレミアムのうち、買い戻しで何%を利益にするか（利確割合）です。講座の基準は80%（受取の2割を支払って買い戻す）です。空欄のときは、80%で計算します。",
      els: () => [field("rrProfitRatioInput")],
      check: () => {
        const raw = document.getElementById("rrProfitRatioInput")?.value ?? "";
        const v = Number(raw);
        return raw !== "" && !(v >= 0 && v <= 100) ? "利確割合は、0〜100の数字で入れてください。" : "";
      },
    }] : []),
    {
      title: "資金と発注する枚数を入れてください",
      desc: page === "sell"
        ? "損失が資金の2%に収まるかを確かめるために使います。次の「損切の方法」で「資金の2%まで」を選ぶと、この資金と枚数で逆指値の価格を計算します。入れなくても、結果は見られます（未入力の間は、受取の1.9〜2倍で表示します）。"
        : "損失が資金の2%に収まるかを確かめるために使います。入れなくても、結果は見られます。",
      els: () => [field("riskCapitalInput"), field("planQtyInput")],
    },
    // 売りだけ: 損切(ロスカットの逆指値)を何で決めるか。選択欄の下には、資金が未入力で1.9〜2倍に切り替わったときの説明も出る
    ...(page === "sell" ? [{
      title: "損切の方法を選んでください",
      desc: "ロスカット（損切り）の逆指値の価格を、何で決めるかを選びます。「資金の2%まで」は、前の画面で入れた資金と枚数から計算します。",
      els: () => [field("stopBasisSelect")],
      limitStop: true,
    }] : []),
  ];
}

/**
 * @param {object} api
 *  page: "sell" | "buy" / otherPage: もう一方のページ
 *  analyze(symbol): 株価を読み込む。{ ok, error } を返す
 *  summary(): 見出しの下に出す、いまの注文の要約
 *  finish(): 最後の「結果を見る」のあとの処理
 */
export function setupWizard(api) {
  const list = steps(api.page);
  // 自分で「損切の基準」を選び直したときは、閉じるときに初期値へ戻さない(プログラムによる変更は isTrusted=false)
  document.getElementById("stopBasisSelect")?.addEventListener("change", (e) => { if (e.isTrusted) stopForced = false; });
  let root = null;
  let borrowed = []; // [目印, 要素]
  let index = -1; // -1=入口

  const seen = () => { try { localStorage.setItem(WIZARD_SEEN_KEY, "1"); } catch (e) { /* 保存できなくても動く */ } };

  const giveBack = () => {
    resetStopOptions();
    for (const [mark, el] of borrowed.reverse()) {
      mark.parentNode.insertBefore(el, mark);
      mark.remove();
    }
    borrowed = [];
  };
  const borrow = (el, into) => {
    if (!el) return;
    const mark = document.createComment("wizard");
    el.parentNode.insertBefore(mark, el);
    into.appendChild(el);
    borrowed.push([mark, el]);
  };

  const close = () => {
    if (!root) return;
    giveBack();
    restoreStopBasis(); // 資金が未入力のまま閉じたときは、初期値(資金の2%まで。未入力の間は1.9〜2倍で表示)に戻す
    root.remove();
    root = null;
    document.body.classList.remove("wiz-open");
    seen();
  };

  const q = (sel) => root.querySelector(sel);
  const setError = (text) => { q(".wiz-error").textContent = text || ""; };

  const renderEntry = () => {
    index = -1;
    giveBack();
    q(".wiz-box").innerHTML = `<div class="wiz-title">どちらの注文を確認しますか？</div>
      <p class="wiz-desc">選ぶと、1つずつ順番に入力する画面に進みます。</p>
      <div class="wiz-sides">${Object.entries(SIDES).map(([key, s]) => `<button type="button" class="wiz-side" data-side="${key}"><b>${s.label}</b><span>${s.text}</span></button>`).join("")}</div>
      <button type="button" class="wiz-skip" data-wiz="close">順番に入力せず、いまの画面を使う</button>`;
  };

  const renderStep = (i) => {
    giveBack();
    index = i;
    const step = list[i];
    q(".wiz-box").innerHTML = `<div class="wiz-bar">${list.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</div>
      <div class="wiz-meta"></div>
      <div class="wiz-title"></div>
      <p class="wiz-desc"></p>
      <div class="wiz-fields"></div>
      <p class="wiz-error" role="alert"></p>
      <div class="wiz-foot">
        <button type="button" class="btn-outline" data-wiz="back">戻る</button>
        <button type="button" class="wiz-quit" data-wiz="close">やめる</button>
        <button type="button" data-wiz="next">${i === list.length - 1 ? "結果を見る" : "次へ"}</button>
      </div>`;
    q(".wiz-meta").textContent = `${i + 1} / ${list.length}${i > 0 ? `　${api.summary()}` : `　${SIDES[api.page].label}`}`;
    q(".wiz-title").textContent = step.title;
    q(".wiz-desc").textContent = step.descNaked && !isSpread() ? step.descNaked : step.desc;
    for (const el of step.els()) borrow(el, q(".wiz-fields"));
    if (step.limitStop) {
      const why = limitStopOptions();
      if (why) q(".wiz-desc").textContent += ` ${why}`;
    }
    q(".wiz-box").scrollTop = 0;
  };

  const next = async () => {
    const button = q('[data-wiz="next"]');
    if (!button || button.disabled) return;
    setError("");
    if (index === 0) {
      const symbol = document.getElementById("ticker").value.trim().toUpperCase();
      if (!symbol) return setError("ティッカーを入力してください。");
      button.disabled = true;
      button.textContent = "読み込み中…";
      giveBack(); // 読み込み中にタブが切り替わることがあるので、入力欄は先に戻す
      const result = await api.analyze(symbol);
      if (!root) return undefined;
      if (!result.ok) {
        renderStep(0);
        return setError(result.error);
      }
      return renderStep(1);
    }
    const message = list[index].check ? list[index].check() : "";
    if (message) return setError(message);
    if (index < list.length - 1) return renderStep(index + 1);
    close();
    return api.finish();
  };

  const onClick = (e) => {
    const side = e.target.closest("[data-side]");
    if (side) {
      if (side.dataset.side === api.page) return renderStep(0);
      seen();
      location.href = `${api.otherPage}?wizard=1`;
      return undefined;
    }
    const act = e.target.closest("[data-wiz]")?.dataset.wiz;
    if (act === "close") return close();
    if (act === "back") return index > 0 ? renderStep(index - 1) : renderEntry();
    if (act === "next") return next();
    return undefined;
  };

  // Enter は「次へ」にする(ティッカー欄の Enter で分析が二重に走らないよう、欄より先に受け取る)
  const onKey = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    const dropdown = document.getElementById("tickerHistoryDropdown");
    if (index === 0 && dropdown && !dropdown.hidden && dropdown.querySelector(".active")) return;
    e.preventDefault();
    e.stopPropagation();
    next();
  };

  const open = (atStep) => {
    if (root) return;
    root = document.createElement("div");
    root.className = "wiz";
    root.innerHTML = '<div class="wiz-box" role="dialog" aria-modal="true" aria-label="順番に入力する" tabindex="-1"></div>';
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey, true);
    document.body.appendChild(root);
    document.body.classList.add("wiz-open");
    if (atStep === undefined) renderEntry(); else renderStep(atStep);
    q(".wiz-box").focus();
  };

  return { open, close };
}
