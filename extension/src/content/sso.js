/* sso.bucheon.go.kr (부천시 통합회원 로그인)
 * - 로그인 폼이 있으면 저장된 아이디/비밀번호 자동 입력, (선택) 자동 로그인
 * - 화면 정리는 sso.css 가 한다(폼만 가운데). 여기서는 아래 바와 진단만 */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B) return;
  const top = window.top === window;

  async function main() {
    if (top) B.watchTaps(document);
    const state = await B.getState();
    if (top) B.setCleanup(document, state.settings.cleanup);
    // 폼이 이미 있으면 바로 채우고, 늦게 그려지는 경우만 기다린다(그동안 로딩 화면)
    const r = await B.autoLogin(document, state, { timeoutMs: 4000 });
    B.trace("sso", { status: r.status, form: r.fields ? B.shortName(r.fields.form || r.fields.scope) : null });
    if (top) B.markReady(document, "sso-" + r.status);
    if (r.status === "no-form" || (r.status === "disabled" && !B.findLoginFields(document))) return;

    if (top) B.mountBar(document, { title: "부천 헬스 예약 · 통합 로그인" });
    if (r.status === "no-credentials") B.toast(document, "확장 프로그램 설정에서 통합회원 아이디·비밀번호를 저장하면 자동 입력됩니다.");
    if (r.status === "cooldown") B.toast(document, "자동 로그인은 90초에 한 번만 시도합니다. 직접 로그인 버튼을 눌러 주세요.");
    if (r.status === "no-submit") B.toast(document, "로그인 버튼을 찾지 못했습니다. 직접 눌러 주세요.");
  }

  B.api.storage.onChanged.addListener((changes) => {
    if (!top || !changes.settings) return;
    const s = Object.assign({}, B.DEFAULT_SETTINGS, changes.settings.newValue || {});
    B.setCleanup(document, s.cleanup);
  });

  main().catch((e) => { B.log("오류", e); B.trace("error", String((e && e.stack) || e).slice(0, 600)); })
    .finally(() => { if (top) B.markReady(document, "main-end"); });

  // 진단 리포트: 로그인 칸을 어떻게 찾았는지(값은 넣지 않음) + sso.css 가 노리는 폼
  B.registerDiag(() => {
    const f = B.findLoginFields(document);
    const name = (el) => el && { el: B.shortName(el), name: el.name || null, type: el.type };
    const cssForm = document.querySelector('form[name="loginForm"]');
    return {
      sso: {
        passwordInputs: document.querySelectorAll('input[type="password"]').length,
        cssForm: cssForm ? B.describe(cssForm) : null,
        off: document.documentElement.classList.contains("bgf-off"),
        fields: f ? { form: B.shortName(f.form || f.scope), id: name(f.id), pw: name(f.pw), submit: B.describe(B.findSubmit(f)) } : null
      }
    };
  });
})();
