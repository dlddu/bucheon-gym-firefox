/* pg.firstpay.co.kr (KPN 퍼스트페이 카드 결제창) — 결제하기를 누르면 열린다.
 * 아래 바(리포트·원래 화면) + 화면 구조 요약. 화면 정리는 pg.css(약관 화면)가 CSS 로만 한다. 자동 입력·자동 클릭은 하지 않는다.
 * 카드 결제 화면이므로
 *  - 탭 기록(watchTaps)을 남기지 않는다(보안 키패드를 누른 위치가 기록되면 안 됨)
 *  - 리포트엔 입력값을 넣지 않고(outline 은 value 를 안 읽음), 글자의 긴 숫자·이메일은 가린다
 *  - 주소는 경로만(쿼리 문자열 제외, buildReport 가 처리) */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B || window.top !== window) return;

  const labelText = (input) => {
    const doc = input.ownerDocument;
    const l = (input.id && doc.querySelector(`label[for="${CSS.escape(input.id)}"]`)) || input.closest("label");
    return B.maskText(B.norm(l ? l.textContent : "")).slice(0, 30);
  };

  B.registerDiag(() => ({
    pg: {
      path: location.pathname,
      title: document.title.slice(0, 60),
      // 체크박스는 이름·글자·체크 여부만(값은 안 읽음)
      checkboxes: [...document.querySelectorAll('input[type="checkbox"]')].slice(0, 20).map((cb) => ({
        el: B.shortName(cb), name: cb.name || null, label: labelText(cb), checked: cb.checked, shown: B.isShown(cb)
      })),
      // 눌러 볼 수 있는 보이는 버튼·링크의 글자
      // (input 은 버튼 종류만 — 버튼 글자는 value 에 있음. 글 입력칸은 읽지 않는다)
      clickables: [...document.querySelectorAll('a, button, input[type="button"], input[type="submit"], input[type="image"], [role="button"]')]
        .filter((el) => B.isShown(el)).slice(0, 40)
        .map((el) => `${B.shortName(el)} — ${B.maskText(B.labelOf(el)).slice(0, 30)}`),
      iframes: [...document.querySelectorAll("iframe")].map((f) => {
        try { return new URL(f.src, location.href).origin + new URL(f.src, location.href).pathname; } catch (e) { return "?"; }
      })
    },
    outline: B.outline(document.body, { maxLines: 400, mask: true })
  }));

  async function main() {
    B.trace("pg-page", { path: location.pathname });
    try { B.setCleanup(document, (await B.getState()).settings.cleanup); } catch (e) { /* 설정을 못 읽어도 정리는 켠 채로 */ }
    B.mountBar(document, { title: "결제창" });
  }

  if (document.body) main();
  else document.addEventListener("DOMContentLoaded", main, { once: true });
})();
