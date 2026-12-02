/* sso.bucheon.go.kr (부천시 통합회원 로그인)
 * - 로그인 폼이 있으면 저장된 아이디/비밀번호 자동 입력, (선택) 자동 로그인
 * - 로그인 폼 주변만 남기고 정리 */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B) return;

  async function main() {
    const state = await B.getState();
    const r = await B.autoLogin(document, state);
    if (r.status === "no-form" || (r.status === "disabled" && !B.findLoginFields(document))) return;

    const fields = r.fields || B.findLoginFields(document);
    if (fields && state.settings.cleanup && window.top === window) {
      // 폼만 남기면 보안 프로그램 선택 같은 필수 안내가 빠질 수 있어 폼을 감싼 상자까지 남김
      const box = B.closestWith(fields.form || fields.scope, (n) => n.parentElement && n.parentElement.children.length > 1, 3) || fields.form || fields.scope;
      if (B.isolate([box])) document.body.classList.add("bgf-vbody"); // 로그인 칸을 화면 세로 가운데로
      B.setCleanup(document, true);
      B.mountBar(document, { title: "부천 헬스 예약 · 통합 로그인" });
    }

    if (r.status === "no-credentials") B.toast(document, "확장 프로그램 설정에서 통합회원 아이디·비밀번호를 저장하면 자동 입력됩니다.");
    if (r.status === "cooldown") B.toast(document, "자동 로그인은 90초에 한 번만 시도합니다. 직접 로그인 버튼을 눌러 주세요.");
    if (r.status === "no-submit") B.toast(document, "로그인 버튼을 찾지 못했습니다. 직접 눌러 주세요.");
  }

  main().catch((e) => B.log("오류", e));
})();
