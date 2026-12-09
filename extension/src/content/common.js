/* 공용 유틸: 설정 저장소, 텍스트 매칭, 화면 정리 토글(bgf-off), 자동 입력, 진단 기록.
 * 사이트의 정확한 id/class 에 기대지 않고 "텍스트와 구조"로 요소를 찾는다.
 * 핵심 요소를 하나도 못 찾으면 아무것도 숨기지 않는다(fail-safe). */
(function () {
  "use strict";

  const api = globalThis.browser || globalThis.chrome;

  const DEFAULT_SETTINGS = {
    cleanup: true,        // 화면 정리(CSS). 끄면 html.bgf-off 로 원래 화면
    autoFill: true,       // 저장된 아이디/비밀번호 자동 입력
    autoSubmit: false,    // 입력 후 로그인 버튼까지 자동 클릭
    autoAgree: true,      // 결제 화면에서 "이용약관에 동의합니다" 자동 체크(결제하기는 직접 누름)
    center: "소사국민체육센터", // 예약 화면에서 고정할 센터
    event: "헬스프로그램",      // 예약 화면에서 고정할 종목
    pgCard: "삼성"             // 카드 결제창(start.jsp)에서 자동으로 고를 카드(비우면 안 고름)
  };

  const HOME_URL = "https://www.best.or.kr/fmcs/1";
  const RESERVE_URL = "https://www.best.or.kr/fmcs/541";
  const AUTO_SUBMIT_COOLDOWN_MS = 90 * 1000;

  const log = (...args) => console.debug("[부천헬스]", ...args);

  async function getState() {
    const data = await api.storage.local.get(["settings", "credentials", "lastAutoSubmit"]);
    return {
      settings: Object.assign({}, DEFAULT_SETTINGS, data.settings || {}),
      credentials: data.credentials || null,
      lastAutoSubmit: data.lastAutoSubmit || 0
    };
  }

  const setLocal = (obj) => api.storage.local.set(obj);

  // ---------- 텍스트/요소 탐색 ----------

  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const compact = (s) => (s || "").replace(/\s+/g, "");

  function ownText(el) {
    let t = "";
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.nodeValue;
    return norm(t);
  }

  function labelOf(el) {
    if (el.tagName === "INPUT") return norm(el.value || el.getAttribute("alt") || el.title);
    const img = el.querySelector && el.querySelector("img[alt]");
    return norm(el.textContent) || (img ? norm(img.alt) : "") || norm(el.title || el.getAttribute("aria-label"));
  }

  /** 클릭 가능한 요소 중 라벨이 정확히(공백 무시) 일치하는 것 */
  function findClickables(scope, labels) {
    const want = labels.map(compact);
    const els = scope.querySelectorAll('a, button, input[type="button"], input[type="submit"], input[type="image"], [role="button"]');
    return [...els].filter((el) => want.includes(compact(labelOf(el))));
  }

  /** 자기 텍스트(자식 텍스트 노드)에 phrase 가 들어 있는 가장 안쪽 요소들 */
  function findByText(scope, phrases) {
    const want = phrases.map(compact);
    const out = [];
    const walker = scope.ownerDocument.createTreeWalker(scope, 1 /* SHOW_ELEMENT */);
    for (let el = walker.currentNode; el; el = walker.nextNode()) {
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE") continue;
      const t = compact(ownText(el));
      if (t && want.some((w) => t.includes(w))) out.push(el);
    }
    return out;
  }

  function isHiddenInput(el) {
    return el.tagName === "INPUT" && (el.type || "").toLowerCase() === "hidden";
  }

  /** 화면에 보이는가. visibility 는 상속되므로 요소 자신의 값만 본다
   *  (조상이 hidden 이어도 자신이 visible 이면 보인다 — 화면 정리 CSS 가 body 를 감추고 폼만 보이게 하는 방식) */
  function isShown(el) {
    if (isHiddenInput(el) || el.hidden || el.disabled) return false;
    const win = el.ownerDocument.defaultView;
    if (win.getComputedStyle(el).visibility === "hidden") return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (win.getComputedStyle(n).display === "none") return false;
    }
    return true;
  }

  function lowestCommonAncestor(els) {
    if (!els.length) return null;
    let lca = els[0];
    for (const el of els.slice(1)) {
      while (lca && !lca.contains(el)) lca = lca.parentElement;
    }
    return lca;
  }

  function closestWith(el, pred, maxUp = 6) {
    for (let n = el, i = 0; n && i <= maxUp; n = n.parentElement, i++) {
      if (pred(n)) return n;
    }
    return null;
  }

  // ---------- 화면 정리 ----------
  // 화면 정리는 페이지별 CSS(home.css·login.css·reserve.css·sso.css)가 한다(manifest 가 주소별로 넣음).
  // 모든 CSS 규칙은 html:not(.bgf-off) 일 때만 적용 → JS 는 "원래 화면" 토글로 bgf-off 만 붙였다 뗀다.
  function setCleanup(doc, on) {
    doc.documentElement.classList.toggle("bgf-off", !on);
  }
  const cleanupOn = (doc) => !doc.documentElement.classList.contains("bgf-off");

  /** 로딩 화면(loading.css) 걷기. 한 번만 기록 */
  function markReady(doc, why) {
    const html = doc.documentElement;
    if (html.classList.contains("bgf-ready")) return;
    html.classList.add("bgf-ready");
    trace("ready", { why, ms: Math.round(doc.defaultView.performance.now()) });
  }

  /** el 안이 바뀌기 시작해 quietMs 동안 조용해지면(=다시 그리기 끝) resolve. 아무 변화가 없으면 maxMs 뒤 */
  function quietAfterChange(el, { quietMs = 250, maxMs = 2500 } = {}) {
    return new Promise((resolve) => {
      if (!el) return resolve("none");
      const win = el.ownerDocument.defaultView;
      let t = 0;
      const done = (why) => { obs.disconnect(); win.clearTimeout(t); win.clearTimeout(max); resolve(why); };
      const obs = new win.MutationObserver(() => { win.clearTimeout(t); t = win.setTimeout(() => done("settled"), quietMs); });
      obs.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
      const max = win.setTimeout(() => done("timeout"), maxMs);
    });
  }

  /** 상단 고정 바: 원래 화면 토글 + 추가 버튼 */
  function mountBar(doc, { title, buttons = [] }) {
    if (doc.getElementById("bgf-bar")) return doc.getElementById("bgf-bar");
    if (!doc.body) return null;
    const bar = doc.createElement("div");
    bar.id = "bgf-bar";
    bar.className = "bgf-ui";
    const strong = doc.createElement("strong");
    strong.textContent = title;
    bar.appendChild(strong);

    const add = (label, onClick) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", onClick);
      bar.appendChild(b);
      return b;
    };
    buttons.forEach((b) => add(b.label, b.onClick));
    add("리포트", () => { trace("report-open"); showReport(doc); });
    const toggle = add("", () => {
      const on = !cleanupOn(doc);
      setCleanup(doc, on);
      toggle.textContent = on ? "원래 화면" : "정리된 화면";
      trace("cleanup-toggle", { on });
      // 페이지 안의 다른 사이트 창(카드사 인증 iframe)도 따라가게 — card.js 가 이 값을 본다
      try { api.storage.local.set({ bgfViewOff: { off: !on, t: Date.now() } }); } catch (e) { /* 무시 */ }
    });
    toggle.textContent = cleanupOn(doc) ? "원래 화면" : "정리된 화면";
    doc.body.appendChild(bar);
    return bar;
  }

  // ---------- 자동 입력 ----------

  /** 보이는 비밀번호 칸이 정확히 1개일 때만(비밀번호 변경 화면 제외) 로그인 폼으로 본다 */
  function findLoginFields(doc) {
    const pws = [...doc.querySelectorAll('input[type="password"]')].filter(isShown);
    if (pws.length !== 1) return null;
    const pw = pws[0];
    const scope = pw.form || closestWith(pw, (n) => n.querySelectorAll("input").length >= 2, 8) || doc.body;
    const inputs = [...scope.querySelectorAll("input")];
    const textLike = (el) => ["text", "email", "tel", ""].includes((el.getAttribute("type") || "").toLowerCase());
    const before = inputs.slice(0, inputs.indexOf(pw)).filter((el) => textLike(el) && isShown(el));
    const id = before[before.length - 1] || inputs.find((el) => textLike(el) && isShown(el));
    if (!id) return null;
    return { id, pw, form: pw.form || null, scope };
  }

  function setValue(input, value) {
    const proto = Object.getPrototypeOf(input);
    const desc = Object.getOwnPropertyDescriptor(proto, "value") ||
      Object.getOwnPropertyDescriptor(input.ownerDocument.defaultView.HTMLInputElement.prototype, "value");
    input.focus();
    if (desc && desc.set) desc.set.call(input, value);
    else input.value = value;
    const win = input.ownerDocument.defaultView;
    for (const type of ["input", "change"]) input.dispatchEvent(new win.Event(type, { bubbles: true }));
    input.dispatchEvent(new win.KeyboardEvent("keyup", { bubbles: true }));
    input.blur();
  }

  function fillLogin(fields, creds) {
    if (!creds || !creds.id || !creds.pw) return false;
    if (!fields.id.value) setValue(fields.id, creds.id);
    if (!fields.pw.value) setValue(fields.pw, creds.pw);
    return fields.id.value === creds.id && !!fields.pw.value;
  }

  function findSubmit(fields) {
    const scope = fields.form || fields.scope;
    const explicit = scope.querySelector('button[type="submit"], input[type="submit"], input[type="image"]');
    if (explicit) return explicit;
    const byText = findClickables(scope, ["로그인", "LOGIN", "Login", "통합로그인"]);
    if (byText.length) return byText[0];
    const plainButtons = [...scope.querySelectorAll("button")].filter((b) => !b.type || b.type === "submit");
    return plainButtons[0] || null;
  }

  function submitLogin(fields) {
    const btn = findSubmit(fields);
    if (btn) { btn.click(); return "click"; }
    if (fields.form) {
      if (fields.form.requestSubmit) fields.form.requestSubmit(); else fields.form.submit();
      return "form";
    }
    return null;
  }

  /** 늦게 그려지는 요소를 기다림 */
  function waitFor(doc, fn, timeoutMs = 8000) {
    return new Promise((resolve) => {
      const hit = fn();
      if (hit) return resolve(hit);
      const obs = new doc.defaultView.MutationObserver(() => {
        const r = fn();
        if (r) { obs.disconnect(); clearTimeout(t); resolve(r); }
      });
      obs.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
      const t = setTimeout(() => { obs.disconnect(); resolve(fn() || null); }, timeoutMs);
    });
  }

  function isLoggedIn(doc) {
    return findClickables(doc, ["로그아웃"]).length > 0;
  }

  /**
   * 로그인 폼을 찾아 자동 입력하고, 설정에 따라 로그인까지 누른다.
   * 비밀번호를 잘못 저장했을 때 계정 잠김을 막으려고 자동 로그인은 90초에 한 번만 시도한다.
   */
  async function autoLogin(doc, state, { timeoutMs = 8000 } = {}) {
    const { settings, credentials } = state;
    if (!settings.autoFill) return { status: "disabled" };
    if (!credentials || !credentials.id || !credentials.pw) return { status: "no-credentials" };

    const fields = await waitFor(doc, () => findLoginFields(doc), timeoutMs);
    if (!fields) return { status: "no-form" };
    if (!fillLogin(fields, credentials)) return { status: "fill-failed", fields };
    if (!settings.autoSubmit) return { status: "filled", fields };

    const now = Date.now();
    if (now - (state.lastAutoSubmit || 0) < AUTO_SUBMIT_COOLDOWN_MS) {
      return { status: "cooldown", fields };
    }
    await setLocal({ lastAutoSubmit: now });
    await new Promise((r) => setTimeout(r, 300));
    const how = submitLogin(fields);
    return { status: how ? "submitted" : "no-submit", fields };
  }

  // ---------- 진단: 동작 기록(로그) + 페이지 리포트 ----------
  // 폰에서 원인을 보려고: 확장이 무엇을 찾고 무엇을 했는지 storage.local 에 최근 DEBUG_MAX 개를 남기고,
  // 아래 바의 [리포트] 로 현재 페이지 진단 + 기록을 JSON 으로 꺼낸다. 비밀번호·입력값은 넣지 않는다.
  const DEBUG_KEY = "debugLog";
  const DEBUG_MAX = 300;
  let pendingTrace = [];
  let traceTimer = 0;

  async function flushTrace() {
    if (!pendingTrace.length) return;
    const add = pendingTrace.splice(0);
    try {
      const cur = (await api.storage.local.get(DEBUG_KEY))[DEBUG_KEY];
      await api.storage.local.set({ [DEBUG_KEY]: (Array.isArray(cur) ? cur : []).concat(add).slice(-DEBUG_MAX) });
    } catch (e) {
      console.debug("[부천헬스] 기록 저장 실패", e);
    }
  }

  function trace(type, data) {
    const entry = { t: new Date().toISOString(), p: location.host + location.pathname, type, data: data === undefined ? null : data };
    console.debug("[부천헬스]", type, data);
    pendingTrace.push(entry);
    clearTimeout(traceTimer);
    traceTimer = setTimeout(flushTrace, 200);
    return entry;
  }

  /** 페이지를 떠나기 직전처럼 바로 저장해야 할 때 */
  async function traceNow(type, data) {
    trace(type, data);
    clearTimeout(traceTimer);
    await flushTrace();
  }

  const shortName = (n) => !n || !n.tagName ? String(n) :
    n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") +
    (typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 5).join(".") : "");
  // 입력값·원래 글자 보관 속성과 <script>·<style> 내용은 빼고, 공백을 줄인다
  // (결제 화면 본문엔 회원 이름·생년월일을 담은 인라인 script 가 있다 — 리포트에 들어가면 안 됨)
  const cleanHtml = (h) => String(h || "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "<$1>…</$1>")
    .replace(/\s(value|data-bgf-orig)="[^"]*"/gi, "").replace(/\s+/g, " ");
  /** 요소의 글자(script·style 내용 제외) */
  const visibleText = (el) => {
    let t = "";
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) t += c.nodeValue;
        else if (c.nodeType === 1 && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(c.tagName)) walk(c);
        if (t.length > 400) return;
      }
    };
    walk(el);
    return t;
  };

  /** 요소 하나를 진단용으로 요약 */
  function describe(el) {
    if (!el || !el.getBoundingClientRect) return null;
    const win = el.ownerDocument.defaultView;
    const r = el.getBoundingClientRect();
    const cs = win.getComputedStyle(el);
    const transformed = [];
    for (let n = el.parentElement; n && n !== el.ownerDocument.documentElement && transformed.length < 3; n = n.parentElement) {
      const c = win.getComputedStyle(n);
      if (c.transform && c.transform !== "none") transformed.push(shortName(n));
    }
    return {
      el: shortName(el),
      text: norm(visibleText(el)).slice(0, 60),
      href: el.getAttribute("href"),
      onclick: el.getAttribute("onclick") ? el.getAttribute("onclick").slice(0, 120) : null,
      rect: [r.x, r.y, r.width, r.height].map((v) => Math.round(v)),
      style: `${cs.display}/${cs.visibility}/op${cs.opacity}/${cs.position}`,
      transformedAncestors: transformed,
      html: cleanHtml(el.outerHTML).slice(0, 400)
    };
  }

  /** 지점 (x,y)의 맨 위 요소 — 터치가 실제로 어디로 가는지 보기 위함 */
  function hitAt(doc, x, y) {
    if (typeof doc.elementFromPoint !== "function") return null;
    try { return shortName(doc.elementFromPoint(x, y)); } catch (e) { return null; }
  }

  /**
   * 터치/클릭이 실제로 어느 요소로 가는지 기록(페이지당 limit 개).
   * capture 단계(document 맨 앞)와 bubble 단계(document 맨 끝)를 둘 다 남겨서
   * 중간에 사이트가 막았는지(defaultPrevented, 전달 중단)를 본다.
   */
  function watchTaps(doc, limit = 60) {
    let n = 0;
    const where = (e) => {
      const p = (e.changedTouches && e.changedTouches[0]) || e;
      return { x: Math.round(p.clientX || 0), y: Math.round(p.clientY || 0) };
    };
    const rec = (phase) => (e) => {
      if (n >= limit) return;
      n++;
      const { x, y } = where(e);
      trace("tap", { phase, type: e.type, target: shortName(e.target), x, y, top: hitAt(doc, x, y), prevented: e.defaultPrevented, trusted: e.isTrusted });
    };
    for (const type of ["touchstart", "pointerdown", "touchend", "pointerup", "click"]) {
      doc.addEventListener(type, rec("capture"), { capture: true, passive: true });
    }
    doc.addEventListener("click", rec("bubble"), { capture: false, passive: true });
    const win = doc.defaultView;
    win.addEventListener("error", (e) => trace("page-error", { msg: String(e.message).slice(0, 200), src: String(e.filename || "").split("?")[0].slice(-80), line: e.lineno }));
    win.addEventListener("unhandledrejection", (e) => trace("page-error", { msg: String((e.reason && e.reason.message) || e.reason).slice(0, 200) }));
  }

  const diags = [];
  /** 페이지별 진단 함수 등록 — 리포트를 만들 때 호출된다 */
  function registerDiag(fn) { diags.push(fn); }

  /** 글자에서 개인정보로 보일 만한 것 가리기: 4자리 이상 숫자 → ####, 이메일 → ***@*** (금액 "1,300" 은 그대로) */
  const maskText = (t) => String(t).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "***@***").replace(/\d{4,}/g, (m) => "#".repeat(m.length));

  /**
   * 화면 구조 요약(태그#id.class + 몇 가지 속성 + 자기 글자) — 처음 보는 화면을 리포트만으로 파악하려고.
   * 입력값(value)·script 내용은 넣지 않고, href 의 쿼리 문자열은 뺀다. mask: 글자의 긴 숫자·이메일 가림(결제창용)
   */
  function outline(root, { maxDepth = 8, maxLines = 220, mask = false } = {}) {
    const lines = [];
    const walk = (el, depth) => {
      if (lines.length >= maxLines || !el || el.nodeType !== 1) return;
      if (["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "SVG", "svg", "TEMPLATE"].includes(el.tagName) || el.closest(".bgf-ui")) return;
      let t = ownText(el).slice(0, 40);
      if (mask) t = maskText(t);
      const extra = ["type", "name", "for", "href", "onclick", "data-bgf-hide"].filter((a) => el.hasAttribute(a))
        .map((a) => {
          let v = String(el.getAttribute(a));
          if (a === "href") v = v.split("?")[0];
          if (mask) v = maskText(v);
          return `${a}=${v.slice(0, 40)}`;
        }).join(" ");
      let disp = "";
      try { if (el.ownerDocument.defaultView.getComputedStyle(el).display === "none") disp = " [none]"; } catch (e) { /* 무시 */ }
      lines.push(`${"  ".repeat(depth)}${shortName(el)}${extra ? " {" + extra + "}" : ""}${disp}${t ? " — " + t : ""}`);
      if (depth < maxDepth) {
        // 숨은 입력칸(input[type=hidden])은 줄마다 쓰지 않고 개수만 — 결제창은 수백 개라 화면 구조가 잘렸다(2026-12-09 리포트)
        let hiddenInputs = 0;
        for (const c of el.children) {
          if (c.tagName === "INPUT" && (c.type || "").toLowerCase() === "hidden") { hiddenInputs++; continue; }
          walk(c, depth + 1);
        }
        if (hiddenInputs && lines.length < maxLines) lines.push(`${"  ".repeat(depth + 1)}(숨은 입력칸 ${hiddenInputs}개)`);
      }
    };
    walk(root, 0);
    if (lines.length >= maxLines) lines.push("…(생략)");
    return lines;
  }

  async function buildReport() {
    await flushTrace();
    let state = null;
    try { state = await getState(); } catch (e) { /* 무시 */ }
    const logs = (await api.storage.local.get(DEBUG_KEY))[DEBUG_KEY];
    const page = {};
    for (const fn of diags) {
      try { Object.assign(page, await fn()); } catch (e) { page.diagError = String((e && e.stack) || e).slice(0, 600); }
    }
    let version = "?";
    try { version = api.runtime.getManifest().version; } catch (e) { /* 무시 */ }
    return {
      report: "bucheon-gym-firefox",
      version,
      at: new Date().toISOString(),
      url: location.origin + location.pathname + location.hash, // 쿼리 문자열은 넣지 않음
      referrer: document.referrer ? document.referrer.split("?")[0] : "",
      ua: navigator.userAgent,
      viewport: [window.innerWidth, window.innerHeight, window.devicePixelRatio],
      htmlClass: document.documentElement.className,
      bodyClass: document.body ? document.body.className : "",
      loggedIn: isLoggedIn(document),
      settings: state && state.settings,
      credentialsSaved: !!(state && state.credentials && state.credentials.id),
      page,
      log: Array.isArray(logs) ? logs.slice(-150) : []
    };
  }

  // 툴바 팝업의 [리포트 만들기] 가 현재 탭에 요청한다(최상위 프레임만 응답)
  try {
    if (window.top === window && api.runtime && api.runtime.onMessage) {
      api.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === "bgf-report") return buildReport();
        return undefined;
      });
    }
  } catch (e) { /* 테스트 환경 등 */ }

  function download(doc, name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = doc.createElement("a");
    a.href = url;
    a.download = name;
    a.className = "bgf-ui";
    doc.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
  }

  async function copyText(doc, text, textarea) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      if (!textarea) return false;
      textarea.focus();
      textarea.select();
      try { return doc.execCommand("copy"); } catch (e2) { return false; }
    }
  }

  /** 리포트 창: 내용 보기 + 복사 + 파일로 저장 + 기록 지우기 */
  async function showReport(doc) {
    const old = doc.getElementById("bgf-report");
    if (old) old.remove();
    const text = JSON.stringify(await buildReport(), null, 1);
    const box = doc.createElement("div");
    box.id = "bgf-report";
    box.className = "bgf-ui";
    const panel = doc.createElement("div");
    panel.className = "bgf-report-panel";
    const title = doc.createElement("strong");
    title.textContent = `진단 리포트 (${Math.round(text.length / 1024)}KB) — 복사해서 채팅에 붙이거나 파일로 첨부하세요`;
    const ta = doc.createElement("textarea");
    ta.readOnly = true;
    ta.value = text;
    const row = doc.createElement("div");
    row.className = "bgf-report-row";
    const btn = (label, fn) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", fn);
      row.appendChild(b);
      return b;
    };
    btn("복사", async () => toast(doc, (await copyText(doc, text, ta)) ? "복사했어요." : "복사하지 못했어요. 글자를 길게 눌러 전체 선택 후 복사하세요."));
    btn("파일로 저장", () => download(doc, `bucheon-gym-report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, text));
    btn("기록 지우기", async () => { await api.storage.local.remove(DEBUG_KEY); toast(doc, "동작 기록을 지웠어요."); });
    btn("닫기", () => box.remove());
    panel.append(title, ta, row);
    box.appendChild(panel);
    doc.body.appendChild(box);
    return text;
  }

  function toast(doc, text) {
    const el = doc.createElement("div");
    el.className = "bgf-ui bgf-toast";
    el.textContent = text;
    doc.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  globalThis.BGF = {
    api, DEFAULT_SETTINGS, HOME_URL, RESERVE_URL, AUTO_SUBMIT_COOLDOWN_MS,
    log, getState, setLocal,
    norm, compact, ownText, labelOf, findClickables, findByText, isShown, lowestCommonAncestor, closestWith,
    setCleanup, cleanupOn, markReady, quietAfterChange, mountBar,
    findLoginFields, setValue, fillLogin, findSubmit, submitLogin, waitFor, isLoggedIn,
    autoLogin, toast,
    trace, traceNow, describe, shortName, registerDiag, buildReport, showReport, watchTaps, hitAt, outline, maskText
  };
})();
