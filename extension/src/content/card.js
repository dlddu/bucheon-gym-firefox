/* 카드사 인증 창 — 삼성카드 vbv.samsungcard.co.kr (결제창 pg.firstpay.co.kr 안의 iframe CERT_SHOW_FRAME 으로 뜸).
 * 2026-12-09 리포트: xansimstart.jsp 의 x_form → https://vbv.samsungcard.co.kr/VbV/mobile/MBITFX201.htm (POST)
 * 화면(스크린샷): Samsung Card·X / 모니모 앱 설치하기 / "삼성카드 앱카드가 이사왔어요. monimo pay 결제 >" / 오픈앱카드 / 다른결제 / 간편결제
 * 사용자 요청: "monimo pay 결제" 만 남기기. 그 칸(appCardCall 링크, 없으면 글자)을 찾아 그것만 남기고
 *   그때 보이던 나머지에 data-bgf-hide(card.css 가 숨김). 못 찾으면 아무것도 안 바꿈.
 * 누르지 않는다. 입력값·탭 기록을 남기지 않는다. 구조 요약(가림 처리)만 기록해 다음 리포트로 맞춘다. */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B) return;

  // 2026-12-09 실제 리포트(card-frame, /VbV/mobilev2/MBVTFX400.jsp): "monimo pay 결제"·"오픈앱카드" 등 큰 글자는 그림이라 DOM 글자가 없다.
  //   div#wrap > div.header.main(닫기) / form#regFormId > div.top_wrap(모니모 앱 설치하기) / section.content >
  //   ul.payment_wrap.first > li.payment_list > a[href=javascript:appCardCall_MP();] "삼성카드 앱카드가 이사왔어요."  ← 남길 칸
  //   (나머지 li: "국민, 롯데카드 앱에서 결제" / ul.payment_wrap.divide: "일반/SMS결제", li#SIMPLEPAY_ID "PAYCO, 삼성페이")
  const ANCHOR_SEL = 'a[href*="appCardCall"]';
  const ANCHOR_TEXTS = ["앱카드가 이사왔어요", "monimo pay 결제"];
  const OTHERS = ["오픈앱카드", "다른결제", "간편결제", "모니모 앱 설치하기", "국민, 롯데카드 앱에서 결제", "일반/SMS결제", "PAYCO, 삼성페이"].map((o) => B.compact(o).toLowerCase());
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "IFRAME"]); // 입력칸은 보이면 숨김 대상(숨은 입력칸은 display:none 이라 그대로)
  const textOf = (el) => B.compact(el.textContent || "").toLowerCase();
  const CLICKABLE = 'a, button, [onclick], [role="button"], input[type="button"], input[type="submit"]';

  /** monimo pay 결제 칸: 시작 요소에서, 다른 선택지(글자·누를 거리)를 품지 않는 한 위로 */
  function keepBox(doc) {
    let first = doc.querySelector(ANCHOR_SEL);
    if (!first) first = B.findByText(doc.body, ANCHOR_TEXTS).find((el) => el !== doc.body && el !== doc.documentElement) || null;
    if (!first) return null;
    let box = first;
    for (;;) {
      const p = box.parentElement;
      if (!p || p === doc.body || p === doc.documentElement) break;
      if (OTHERS.some((o) => textOf(p).includes(o))) break;
      if ([...p.querySelectorAll(CLICKABLE)].some((c) => !box.contains(c) && c !== p)) break; // 다른 누를 거리가 섞이면 멈춤
      box = p;
    }
    return box;
  }

  function hideAllExcept(doc, keep) {
    const win = doc.defaultView;
    const chain = new Set();
    for (let n = keep; n && n !== doc.body; n = n.parentElement) chain.add(n);
    let count = 0;
    const visit = (parent) => {
      for (const c of [...parent.children]) {
        if (c === keep) continue;
        if (chain.has(c)) { c.setAttribute("data-bgf-chain", ""); visit(c); continue; }
        if (SKIP_TAGS.has(c.tagName) || c.closest(".bgf-ui")) continue;
        if (c.tagName === "FORM" || c.tagName === "FIELDSET") { visit(c); continue; }
        // 처음부터 숨은 것(나중에 뜨는 창·레이어)은 그대로 둔다
        if (win.getComputedStyle(c).display === "none") continue;
        c.setAttribute("data-bgf-hide", "card");
        count++;
      }
    };
    visit(doc.body);
    return count;
  }

  B.registerDiag(() => ({ card: { path: location.pathname, tidy: document.documentElement.classList.contains("bgf-card") } }));

  async function main() {
    const doc = document;
    let state = null;
    try { state = await B.getState(); } catch (e) { /* 무시 */ }
    const cleanup = !state || state.settings.cleanup !== false;
    let viewOff = false;
    try {
      const v = (await B.api.storage.local.get("bgfViewOff")).bgfViewOff;
      viewOff = !!(v && v.off && Date.now() - v.t < 10 * 60 * 1000); // 결제창에서 "원래 화면"을 누른 지 얼마 안 됐으면 따라감
    } catch (e) { /* 무시 */ }
    B.setCleanup(doc, cleanup && !viewOff);

    // 화면이 스크립트로 늦게 그려질 수 있어 최대 5초 기다림
    const box = await B.waitFor(doc, () => keepBox(doc), 5000);
    let hidden = 0;
    if (box) {
      box.setAttribute("data-bgf-keep", "");
      hidden = hideAllExcept(doc, box);
      const root = box.parentElement && box.parentElement !== doc.body ? box.parentElement : null;
      if (root) root.setAttribute("data-bgf-card-root", "");
      doc.documentElement.classList.add("bgf-card");
    }
    B.traceNow("card-frame", {
      path: location.pathname, keep: box ? B.shortName(box) : null, keepText: box ? B.norm(box.textContent).slice(0, 40) : null, hidden,
      outline: B.outline(doc.body, { maxLines: 160, mask: true })
    });
  }

  // 결제창의 "원래 화면" 버튼·팝업의 "화면 정리" 설정을 따라감
  try {
    B.api.storage.onChanged.addListener((ch) => {
      if (ch.bgfViewOff && ch.bgfViewOff.newValue) B.setCleanup(document, !ch.bgfViewOff.newValue.off);
      else if (ch.settings) B.setCleanup(document, Object.assign({}, B.DEFAULT_SETTINGS, ch.settings.newValue || {}).cleanup !== false);
    });
  } catch (e) { /* 무시 */ }

  if (document.body) main();
  else document.addEventListener("DOMContentLoaded", main, { once: true });
})();
