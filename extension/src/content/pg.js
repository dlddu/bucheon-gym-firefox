/* pg.firstpay.co.kr (KPN 퍼스트페이 카드 결제창) — 결제하기를 누르면 열린다.
 * 아래 바(리포트·원래 화면) + 화면 구조 요약.
 *  - 약관 화면(terms.jsp): 정리는 pg.css 가 CSS 로만.
 *  - 카드 선택 화면(start.jsp): 설정의 카드(기본 "삼성")를 목록에서 골라 두고, 고른 카드(글자로)와 "다음" 버튼만 남긴다.
 *    숨김은 그때 보이던 요소에만 data-bgf-hide 를 붙여서(나중에 뜨는 키패드·인증 창은 안 가림) pg.css 가 숨긴다.
 *  다음·취소·결제는 누르지 않는다. 카드 번호 등 입력은 하지 않는다.
 * 카드 결제 화면이므로
 *  - 탭 기록(watchTaps)을 남기지 않는다(보안 키패드를 누른 위치가 기록되면 안 됨)
 *  - 리포트엔 입력값을 넣지 않고(outline 은 value 를 안 읽음), 글자의 긴 숫자·이메일은 가린다
 *  - 주소는 경로만(쿼리 문자열 제외, buildReport 가 처리) */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B) return;

  const urlNoQuery = (u) => {
    if (!u) return null;
    try { const x = new URL(u, location.href); return x.protocol.startsWith("http") ? x.origin + x.pathname : x.protocol; } catch (e) { return "?"; }
  };

  // ---------------- 결제창 안의 창(iframe) ----------------
  // 카드사 인증 창(CERT_SHOW_FRAME)은 먼저 결제창 주소(xansimstart.jsp 등)로 열렸다가 카드사 사이트로 넘어간다.
  // 넘어가는 곳의 "사이트 이름(host)"만 기록한다 — 권한을 정하려고. 주소 뒤 값·입력값·스크립트 내용은 남기지 않는다.
  if (window.top !== window) {
    const seen = new Set();
    const snapshot = (why) => {
      const hosts = new Set();
      const addHost = (u) => { try { const x = new URL(u, location.href); if (x.protocol.startsWith("http") && x.host !== location.host) hosts.add(x.host); } catch (e) { /* 무시 */ } };
      const forms = [...document.forms].map((f) => {
        const action = f.getAttribute("action");
        if (action) addHost(action);
        return { form: f.getAttribute("name") || B.shortName(f), action: urlNoQuery(action), target: f.getAttribute("target") || null, method: (f.getAttribute("method") || "get").toLowerCase() };
      });
      for (const sc of document.scripts) {
        if (sc.src) { addHost(sc.src); continue; }
        for (const m of String(sc.textContent).matchAll(/https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) hosts.add(m[1].toLowerCase());
      }
      for (const el of document.querySelectorAll("iframe[src], a[href]")) addHost(el.getAttribute("src") || el.getAttribute("href"));
      hosts.delete(location.host);
      const data = { why, path: location.pathname, name: window.name || null, forms: forms.slice(0, 10), hosts: [...hosts].slice(0, 20) };
      const key = JSON.stringify([data.path, data.forms, data.hosts]);
      if (seen.has(key)) return;
      seen.add(key);
      B.traceNow("pg-frame", data);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => snapshot("ready"), { once: true });
    else snapshot("ready");
    // 스크립트가 넘어가기 직전에 action 을 바꾸고 submit 하는 경우
    window.addEventListener("pagehide", () => snapshot("leave"));
    document.addEventListener("submit", () => snapshot("submit"), true);
    return;
  }

  const labelText = (input) => {
    const doc = input.ownerDocument;
    const l = (input.id && doc.querySelector(`label[for="${CSS.escape(input.id)}"]`)) || input.closest("label");
    return B.maskText(B.norm(l ? l.textContent : "")).slice(0, 30);
  };

  B.registerDiag(() => ({
    pg: {
      path: location.pathname,
      start: location.pathname === "/jsp/crdt/m/start.jsp" ? {
        cardSelected: (() => { const el = document.getElementById("card_selected"); return el ? B.norm(el.textContent).slice(0, 20) : null; })(),
        tidy: document.documentElement.classList.contains("bgf-pg-start"),
        hidden: document.querySelectorAll("[data-bgf-hide]").length
      } : undefined,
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
      }),
      // 카드사 인증 창(삼성카드 등)이 결제창 안 iframe 으로 뜬다 — 그 창이 어느 주소로 열렸는지(권한을 정하려고).
      // form 이 target 으로 iframe 에 POST 하므로 form 의 action·target 과 iframe 의 이름·보임·지금 주소(같은 출처일 때만)를 남긴다. 쿼리 제외
      frames: [...document.querySelectorAll("iframe")].map((f) => {
        let now = null;
        try { now = f.contentWindow && f.contentWindow.location.origin + f.contentWindow.location.pathname; } catch (e) { now = "다른 출처"; }
        return { el: B.shortName(f), name: f.name || null, shown: B.isShown(f), src: urlNoQuery(f.getAttribute("src")), now };
      }),
      forms: [...document.querySelectorAll("form")].filter((f) => f.getAttribute("action") || f.getAttribute("target"))
        .map((f) => ({ form: f.getAttribute("name") || B.shortName(f), action: urlNoQuery(f.getAttribute("action")), target: f.getAttribute("target") || null, method: (f.getAttribute("method") || "get").toLowerCase() }))
    },
    outline: B.outline(document.body, { maxLines: 400, mask: true })
  }));

  // ---------------- 카드 선택 화면(start.jsp) ----------------
  // 실제 구조(2026-12-09 리포트, 앞부분만 — 뒤는 잘림): #base_wrap > form#crdtuiform > … #card_wrap > ul#select_card_wrap >
  //   li#card_select_title "신용카드 선택" + li#card_select_base > a#card-select-href > span#card_selected(고른 카드 이름)
  //   / #content_wrap3 > ul#card_list[none] > li > span.card_btn2 {onclick=insControl('N','03')} "삼성" …
  //   그 뒤 할부·앱카드·취소/다음은 글자로 찾는다.
  const START_PATH = "/jsp/crdt/m/start.jsp";

  function nextButton(doc) {
    const list = [...doc.querySelectorAll('a, button, input[type="button"], input[type="submit"]')]
      .filter((el) => !el.closest(".bgf-ui") && /^다음/.test(B.compact(B.labelOf(el))));
    return list.find((el) => B.isShown(el)) || list[0] || null;
  }

  /** 카드 목록에서 name 을 고른다. 반환: already | selected | no-display | no-option | click-failed | off */
  async function chooseCard(doc, name) {
    const want = B.compact(name || "");
    if (!want) return "off";
    const shown = doc.getElementById("card_selected");
    if (!shown) return "no-display";
    const picked = () => B.compact(shown.textContent).includes(want);
    if (picked()) return "already";
    const opts = [...doc.querySelectorAll("#card_list .card_btn2, #card_list [onclick], #card_list a")];
    const opt = opts.find((el) => B.compact(el.textContent) === want) || opts.find((el) => B.compact(el.textContent).startsWith(want));
    if (!opt) return "no-option";
    opt.click(); // 사이트의 insControl(…) 이 고른 카드를 표시한다
    return (await B.waitFor(doc, () => picked() || null, 1500)) ? "selected" : "click-failed";
  }

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "IFRAME", "INPUT", "SELECT", "TEXTAREA"]);

  /** keeps 와 그 조상만 남기고, 지금 보이는 나머지에 data-bgf-hide. form·fieldset 은 통째로 말고 안쪽을 */
  function hideAllExcept(doc, keeps) {
    const win = doc.defaultView;
    const chain = new Set();
    for (const k of keeps) for (let n = k; n && n !== doc.body; n = n.parentElement) chain.add(n);
    let count = 0;
    const visit = (parent) => {
      for (const c of [...parent.children]) {
        if (keeps.includes(c)) continue;
        if (chain.has(c)) { c.setAttribute("data-bgf-chain", ""); visit(c); continue; }
        if (SKIP_TAGS.has(c.tagName) || c.closest(".bgf-ui") || c.id === "bgf-bar") continue;
        if (c.tagName === "FORM" || c.tagName === "FIELDSET") { visit(c); continue; }
        const cs = win.getComputedStyle(c);
        if (cs.display === "none" || cs.position === "fixed" || cs.position === "absolute") continue;
        c.setAttribute("data-bgf-hide", "pg");
        count++;
      }
    };
    visit(doc.body);
    return count;
  }

  async function onStartPage(state) {
    const doc = document;
    const card = await chooseCard(doc, state.settings.pgCard);
    const next = nextButton(doc);
    const cardBox = doc.getElementById("select_card_wrap") || doc.getElementById("card_wrap");
    let hidden = 0, root = null;
    // 카드가 골라져 있을 때만 정리(안 골라졌으면 원래 화면 그대로 — 직접 고르게)
    if (next && cardBox && ["already", "selected"].includes(card)) {
      cardBox.setAttribute("data-bgf-card", "");
      next.setAttribute("data-bgf-next", "");
      hidden = hideAllExcept(doc, [cardBox, next]);
      root = B.lowestCommonAncestor([cardBox, next]);
      if (root && root !== doc.body) root.setAttribute("data-bgf-pg-root", "");
      doc.documentElement.classList.add("bgf-pg-start");
    }
    B.trace("pg-start", { card, want: state.settings.pgCard || "", next: B.shortName(next), cardBox: B.shortName(cardBox), root: B.shortName(root), hidden });
  }

  async function main() {
    B.trace("pg-page", { path: location.pathname });
    let state = null;
    try { state = await B.getState(); B.setCleanup(document, state.settings.cleanup); } catch (e) { /* 설정을 못 읽어도 정리는 켠 채로 */ }
    B.mountBar(document, { title: "결제창" });
    // 로딩 화면(loading.css: 약관·카드 선택 화면)은 할 일을 마친 뒤 걷는다(못 걷어도 8초 뒤 저절로)
    try {
      if (location.pathname === START_PATH) await onStartPage(state || { settings: {} });
    } finally { B.markReady(document, location.pathname === START_PATH ? "pg-start" : "pg"); }
  }

  if (document.body) main();
  else document.addEventListener("DOMContentLoaded", main, { once: true });
})();
