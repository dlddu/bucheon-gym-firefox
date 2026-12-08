/* www.best.or.kr/fmcs/* — 화면 정리는 페이지별 CSS(home·login·reserve.css)가 한다. 이 스크립트는:
 *  - /fmcs/541 일일이용신청: 센터·종목 자동 선택 + 조회 → 성공하면 html.bgf-preset-ok(선택 상자 숨김)
 *  - /fmcs/541 결제 화면(예약신청 뒤 같은 주소): 요금정보·동의 체크·결제하기만 남기고 숨김 표시(data-bgf-hide) + 약관 동의 자동 체크 + 남은 시간 → html.bgf-pay
 *  - 아래 바("원래 화면" 토글 = html.bgf-off, 진단 리포트)
 *  - 진단 기록(터치·페이지) + 리포트에 "CSS 가 노리는 요소가 실제로 있는지"(selector health)
 * 로그인 후 복귀는 사이트가 스스로 /fmcs/1 로 돌려보내므로 따로 하지 않는다. */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B || window.top !== window) return;

  const HOME_PATH = "/fmcs/1";
  const RESERVE_PATH = "/fmcs/541";
  const LOGIN_PATH = "/fmcs/198";
  const path = location.pathname.replace(/\/+$/, "");

  // CSS 가 쓰는 선택자(바뀌면 home/login/reserve.css 도 같이 바꿀 것)
  const BODY_DAILY = 'a[href$="/fmcs/541"]:not([id^="topmenu_id"]):not(.lecture):not(nav a):not(header a):not(#header a)';
  const SELECTORS = {
    [HOME_PATH]: {
      menuButton: ".mobile_menu",
      menuOpen: ".mobile_menu.close",
      loginLink: '#process_login[href*="/fmcs/198"]',
      dailyLink: BODY_DAILY
    },
    [LOGIN_PATH]: { card: "fieldset:has(a.btn_tlog)", ssoButton: "a.btn_tlog" },
    [RESERVE_PATH]: {
      list: "#resveList", select: ".drop_box", query: "#searchBtn",
      reserveButton: "#reservationBtn", guide: ".text_box04", rules: "#subjectDetail"
    },
    // 결제 화면(같은 주소, html.bgf-pay) — 아래 data-* 는 best.js 가 붙인다
    [RESERVE_PATH + "#pay"]: {
      payButton: "[data-bgf-pay-btn]", agree: "[data-bgf-agree]", root: "[data-bgf-pay-root]",
      hidden: "[data-bgf-hide]", guide: ".text_box04"
    }
  };
  const isPay = () => document.documentElement.classList.contains("bgf-pay");

  // ---------------- 일일이용신청 (fmcs/541): 센터·종목 고정 ----------------

  const isActive = (el) => /(^|\s)(on|active|selected|current)(\s|$)/.test(el.className) ||
    el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-current") === "true" ||
    !!(el.parentElement && /(^|\s)(on|active|selected|current)(\s|$)/.test(el.parentElement.className));

  /** target(예: "소사국민체육센터")을 select/라디오/링크 중 하나로 고른다.
   *  반환: "changed" | "same" | null(아직 없음) */
  function chooseOption(scope, target) {
    const want = B.compact(target);
    const fire = (el, ...types) => types.forEach((t) => el.dispatchEvent(new el.ownerDocument.defaultView.Event(t, { bubbles: true })));

    for (const sel of scope.querySelectorAll("select")) {
      const opt = [...sel.options].find((o) => B.compact(o.textContent).includes(want));
      if (!opt) continue;
      if (sel.value === opt.value) return "same";
      sel.value = opt.value;
      fire(sel, "input", "change");
      return "changed";
    }
    for (const input of scope.querySelectorAll('input[type="radio"], input[type="checkbox"]')) {
      const esc = globalThis.CSS && CSS.escape ? CSS.escape : (s) => s.replace(/["\\]/g, "\\$&");
      const label = (input.id && scope.ownerDocument.querySelector(`label[for="${esc(input.id)}"]`)) || input.closest("label") || input.parentElement;
      if (!label || !B.compact(label.textContent).includes(want)) continue;
      if (input.checked) return "same";
      input.click();
      return "changed";
    }
    const link = [...scope.querySelectorAll("a, button, li[onclick], span[onclick]")]
      .find((el) => B.compact(B.labelOf(el)) === want || B.compact(B.labelOf(el)).startsWith(want));
    if (link) {
      if (isActive(link)) return "same";
      link.click();
      return "changed";
    }
    return null;
  }

  /** 선택 상자와 조회 버튼 */
  function reserveParts(doc) {
    const box = doc.querySelector(".drop_box") || doc.getElementById("contents") || doc.body;
    const query = doc.getElementById("searchBtn") ||
      B.findClickables(box, ["조회"]).find((a) => B.compact(B.labelOf(a)) === "조회") || null;
    return { box, query };
  }

  /** 센터·종목을 고정하고 조회. 페이지가 새로 고쳐지는 구조여도 무한 반복하지 않게 30초 가드 */
  async function presetSelection(doc, settings, parts, { beforeQuery } = {}) {
    const { box } = parts;
    const targets = [settings.center, settings.event].filter(Boolean);
    let changed = false;
    for (const target of targets) {
      const res = await B.waitFor(doc, () => chooseOption(box, target), 4000);
      if (!res) return { ok: false, missing: target };
      if (res === "changed") {
        changed = true;
        await new Promise((ok) => setTimeout(ok, 800)); // 센터를 바꾸면 종목 목록이 다시 그려진다
      }
    }
    if (changed) {
      // 종목 목록이 다시 그려지며 초기화됐을 수 있으니 한 번 더 확인
      for (const target of targets) chooseOption(box, target);
    }
    const query = parts.query || reserveParts(doc).query;
    const key = "bgf-auto-query";
    const last = Number(sessionStorage.getItem(key) || 0);
    let queried = false;
    if (query && (changed || Date.now() - last > 30000)) {
      sessionStorage.setItem(key, String(Date.now()));
      if (beforeQuery) beforeQuery();
      query.click();
      queried = true;
    }
    return { ok: true, changed, queried };
  }

  async function onReservePage(state) {
    const fixed = [state.settings.center, state.settings.event].filter(Boolean).join(" · ");
    const buttons = B.isLoggedIn(document) ? [] : [{ label: "로그인", onClick: () => { location.href = LOGIN_PATH; } }];
    B.mountBar(document, { title: fixed || "부천 헬스 예약", buttons });
    if (!fixed) return B.markReady(document, "reserve-no-preset");

    const parts = reserveParts(document);
    B.trace("reserve-page", { box: B.shortName(parts.box), query: B.shortName(parts.query) });
    // 조회를 누르기 직전부터 달력·시간표 영역을 지켜보고, 다시 그려지기가 끝나면 로딩 화면을 걷는다
    let redrawn = null;
    const res = await presetSelection(document, state.settings, parts, {
      beforeQuery: () => { redrawn = B.quietAfterChange(document.getElementById("resveList") || document.body); }
    });
    B.trace("preset", res);
    if (redrawn) B.trace("query-redraw", { result: await redrawn });
    if (res.ok) {
      // 고정했으니 선택 상자는 숨김(reserve.css). "원래 화면"으로 다시 볼 수 있음
      document.documentElement.classList.add("bgf-preset-ok");
    } else {
      B.toast(document, `"${res.missing}" 항목을 찾지 못해 자동 선택하지 못했습니다. 직접 골라 주세요.`);
    }
    B.markReady(document, res.ok ? "preset" : "preset-failed");
  }

  // ---------------- 결제 화면 (예약신청 뒤 같은 주소 fmcs/541 로 열림) ----------------
  // 사이트: "화면 전환·재로그인 시 또는 10분이 지나면 예약 즉시 취소" → 이 화면에서는 절대 이동·새로고침하지 않는다.
  // 하는 일: 요금정보·동의 체크·결제하기만 남기고 나머지에 data-bgf-hide 표시(reserve.css 가 숨김), 결제하기 크게, 약관 동의 자동 체크, 아래 바에 남은 시간.
  // 결제하기는 누르지 않는다(카드 결제는 사람이). 숨김은 "지금 보이는" 요소에만 붙이므로 나중에 뜨는 결제창(PG) 레이어는 안 가린다.
  const PAY_LIMIT_MS = 10 * 60 * 1000;

  function payButton(doc) {
    const scope = doc.getElementById("contents") || doc.body;
    const list = B.findClickables(scope, ["결제하기"]);
    return list.find((el) => B.isShown(el)) || list[0] || null;
  }

  function labelFor(input) {
    const doc = input.ownerDocument;
    const esc = globalThis.CSS && CSS.escape ? CSS.escape : (s) => s.replace(/["\\]/g, "\\$&");
    return (input.id && doc.querySelector(`label[for="${esc(input.id)}"]`)) || input.closest("label") || input.parentElement;
  }

  /** 자기 글자가 phrase 와 같은(공백 무시) 가장 안쪽 요소. 없으면 phrase 를 포함하는 첫 요소 */
  function heading(scope, phrase) {
    const hits = B.findByText(scope, [phrase]).filter((el) => !el.closest(".bgf-ui"));
    return hits.find((el) => B.compact(B.ownText(el)) === B.compact(phrase)) || hits[0] || null;
  }

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "IFRAME", "FORM", "INPUT", "SELECT", "TEXTAREA"]);

  /** 숨기려는 덩어리 안에 사람이 채워야 할 칸이 있으면 그 이유, 없으면 null */
  function emptyField(chunks) {
    for (const c of chunks) {
      const fields = c.matches("input, select, textarea") ? [c] : [...c.querySelectorAll("input, select, textarea")];
      for (const f of fields) {
        const type = (f.type || "").toLowerCase();
        if (["hidden", "button", "submit", "reset", "image", "checkbox", "file"].includes(type)) continue;
        if (type === "radio") {
          const group = chunks.flatMap((x) => [...x.querySelectorAll(`input[type="radio"]`)]).filter((r) => r.name === f.name);
          if (!group.some((r) => r.checked)) return `radio:${f.name || "?"}`;
        } else if (!String(f.value || "").trim()) return `empty:${f.name || f.id || f.tagName.toLowerCase()}`;
      }
    }
    return null;
  }

  /** 결제 화면의 요소를 찾아 표시만 한다(숨김·모양은 reserve.css). 반환: 찾은 것 요약 */
  function preparePayPage(doc, pay) {
    const win = doc.defaultView;
    const scope = doc.getElementById("contents") || doc.body;
    const price = heading(scope, "요금정보");
    const discount = heading(scope, "할인정보");
    const payInfo = heading(scope, "결제정보");
    const agree = [...scope.querySelectorAll('input[type="checkbox"]')].find((cb) => {
      const l = labelFor(cb);
      return l && B.compact(l.textContent).includes("동의");
    }) || null;
    const label = agree ? labelFor(agree) : null;
    const agreeBox = !agree ? null
      : label && label !== agree.parentElement && !label.contains(agree) ? B.lowestCommonAncestor([agree, label])
      : (label || agree.parentElement);
    // 남길 것: 요금정보, 동의 체크(+글자), 결제하기
    const keep = [price, pay, agree, label].filter(Boolean);

    const hideable = (el) => {
      if (SKIP_TAGS.has(el.tagName) || el.closest(".bgf-ui") || el.hasAttribute("data-bgf-hide")) return false;
      if (keep.some((k) => el === k || el.contains(k))) return false;
      const cs = win.getComputedStyle(el);
      return cs.display !== "none" && cs.position !== "fixed" && cs.position !== "absolute";
    };
    const hidden = { outside: 0, banner: 0, discount: 0, hint: 0, payInfo: 0, agreeNote: 0 };
    let payInfoKept = null;
    const mark = (el, why) => {
      // form·fieldset 은 통째로 숨기지 않고(결제창 레이어가 그 안에 생길 수 있음) 안의 보이는 것들을 숨긴다.
      // 실제 화면: 결제정보 제목·표가 form#fdpay > fieldset 안에 있다(2026-12-08 리포트)
      if (el.tagName === "FORM" || el.tagName === "FIELDSET") {
        if (keep.some((k) => el.contains(k))) return;
        for (const c of [...el.children]) mark(c, why);
        // 다 숨겨져 빈 틀만 남으면 테두리·여백만 없앤다(숨기지는 않음 — 나중에 그 안에 결제창이 생겨도 보이게)
        el.setAttribute("data-bgf-flat", "");
        return;
      }
      if (!hideable(el)) return;
      el.setAttribute("data-bgf-hide", why);
      hidden[why]++;
    };

    /** start 를 품은 조각부터 end 를 품은 조각 바로 앞까지(공통 부모 아래 형제들) */
    const between = (start, end, why) => {
      if (!start || !end || start.contains(end) || end.contains(start)) return;
      if (!(start.compareDocumentPosition(end) & 4 /* FOLLOWING */)) return;
      const lca = B.lowestCommonAncestor([start, end]);
      const top = (n) => { while (n.parentElement !== lca) n = n.parentElement; return n; };
      const stop = top(end);
      for (let el = top(start); el && el !== stop; el = el.nextElementSibling) mark(el, why);
    };

    // 1) 내용 덩어리(요금정보 ~ 결제하기) 바깥: 머리말·위치 표시·꼬리말 등
    const root = price ? B.lowestCommonAncestor([price, pay]) : (pay.closest("article") || doc.getElementById("contents"));
    if (root && root !== doc.body && root.contains(pay) && root !== pay) {
      root.setAttribute("data-bgf-pay-root", "");
      for (let cur = root; cur && cur !== doc.body && cur.parentElement; cur = cur.parentElement) {
        for (const sib of cur.parentElement.children) if (sib !== cur) mark(sib, "outside");
      }
    }
    // 2) 맨 위 빨간 안내(10분·재로그인 시 취소) — 아래 바의 남은 시간으로 대신. 약관 아래 같은 안내는 그대로 둔다
    const banner = price && B.findByText(scope, ["10분이상경과시"])
      .find((el) => el.compareDocumentPosition(price) & 4 /* price 가 뒤 */);
    if (banner) between(banner, price, "banner");
    // 3) 할인정보(행정감면) — 필요하면 "원래 화면"
    if (discount && payInfo) between(discount, payInfo, "discount");
    // 4) "* 좌우로 이동하여 표 내용을 보실 수 있습니다." 안내 줄
    for (const el of B.findByText(scope, ["좌우로이동하여"])) if (!el.querySelector("table")) mark(el, "hint");
    // 5) 결제정보(결제방법·이메일·휴대전화·안내)와 약관 — 동의 체크만 남긴다.
    //    입력칸이 비었거나 결제방법이 안 골라져 있으면 사람이 채워야 하므로 숨기지 않는다(payInfoKept)
    if (payInfo && agreeBox && !payInfo.contains(agreeBox) && (payInfo.compareDocumentPosition(agreeBox) & 4)) {
      const lca = B.lowestCommonAncestor([payInfo, agreeBox]);
      const top = (n) => { while (n.parentElement !== lca) n = n.parentElement; return n; };
      const stop = top(agreeBox);
      const chunks = [];
      for (let el = top(payInfo); el && el !== stop; el = el.nextElementSibling) chunks.push(el);
      // 동의 체크와 같은 덩어리 안에서 그보다 앞에 있는 것(예: 약관 글 상자)
      for (let cur = agreeBox; cur && cur !== stop; cur = cur.parentElement) {
        for (let sib = cur.previousElementSibling; sib; sib = sib.previousElementSibling) chunks.push(sib);
      }
      payInfoKept = emptyField(chunks);
      if (!payInfoKept) for (const el of chunks) mark(el, "payInfo");
    }
    // 6) 동의 체크 옆 안내 글(재로그인·10분 시 취소) — 아래 바의 남은 시간으로 대신
    if (agreeBox && agreeBox !== label) {
      for (const el of [...agreeBox.children]) if (el !== label && !el.contains(agree) && !(label && el.contains(label))) mark(el, "agreeNote");
    }
    //    동의 체크와 결제하기 사이의 형제(실제 화면: 동의 체크 p.chk 뒤의 빨간 안내 div)
    if (agreeBox && (agreeBox.compareDocumentPosition(pay) & 4) && !agreeBox.contains(pay)) {
      const lca = B.lowestCommonAncestor([agreeBox, pay]);
      const top = (n) => { while (n.parentElement !== lca) n = n.parentElement; return n; };
      const stop = top(pay);
      for (let el = top(agreeBox).nextElementSibling; el && el !== stop; el = el.nextElementSibling) mark(el, "agreeNote");
    }

    pay.setAttribute("data-bgf-pay-btn", "");
    // 취소 | 결제하기 줄. 실제 화면은 div.btn_wrap.two > span > a 라서 a 만 감싼 span 이면 한 칸 위
    let row = pay.parentElement;
    if (row && row.children.length === 1 && row.parentElement && row.parentElement !== root) row = row.parentElement;
    if (row && row !== root && row.children.length <= 4 && !row.querySelector("table")) row.setAttribute("data-bgf-pay-row", "");
    if (agreeBox && agreeBox !== root) agreeBox.setAttribute("data-bgf-agree", "");
    return {
      pay, agree, root,
      summary: {
        pay: B.shortName(pay), root: B.shortName(root), agree: B.shortName(agree),
        found: { price: !!price, discount: !!discount, payInfo: !!payInfo }, hidden, payInfoKept
      }
    };
  }

  /** 아래 바에 남은 시간(페이지가 열린 때부터 10분). 2분 남으면 빨간 바 */
  function startCountdown(doc, bar) {
    const strong = bar && bar.querySelector("strong");
    if (!strong) return;
    const win = doc.defaultView;
    const start = Date.now() - win.performance.now(); // 예약신청(이 페이지 요청) 시각에 가깝다
    const tick = () => {
      const left = PAY_LIMIT_MS - (Date.now() - start);
      if (left <= 0) {
        strong.textContent = "결제 시간(10분) 초과 · 예약이 취소됐을 수 있어요";
        bar.classList.add("bgf-warn");
        return;
      }
      const sec = Math.ceil(left / 1000);
      strong.textContent = `결제 남은 시간 ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      bar.classList.toggle("bgf-warn", left <= 2 * 60 * 1000);
      win.setTimeout(tick, (left % 1000) || 1000);
    };
    tick();
  }

  async function onPayPage(state, pay) {
    const bar = B.mountBar(document, { title: "결제" });
    const p = preparePayPage(document, pay);
    document.documentElement.classList.add("bgf-pay");
    startCountdown(document, bar);
    let agreed = "none";
    if (p.agree) {
      if (p.agree.checked) agreed = "already";
      else if (!state.settings.autoAgree) agreed = "off";
      else { p.agree.click(); agreed = p.agree.checked ? "checked" : "click-failed"; }
    }
    B.trace("pay-page", Object.assign({ agreed }, p.summary));
    B.markReady(document, "pay");
  }

  // ---------------- 공통 ----------------

  async function main() {
    B.watchTaps(document);
    const state = await B.getState();
    B.setCleanup(document, state.settings.cleanup);
    B.trace("page", {
      path, loggedIn: B.isLoggedIn(document), cleanup: state.settings.cleanup,
      referrer: document.referrer ? document.referrer.split("?")[0] : ""
    });
    if (path === RESERVE_PATH) {
      // 예약신청을 누르면 같은 주소로 결제 화면이 열린다. 달력(#resveList)이 없고 결제하기가 있으면 결제 화면
      // (결제 화면은 POST 응답으로 처음부터 그려져 오므로 기다리지 않는다 — 기다리면 예약 화면의 자동 선택이 늦어짐)
      const pay = !document.getElementById("resveList") && !document.querySelector(".drop_box") && payButton(document);
      if (pay) return onPayPage(state, pay);
      return onReservePage(state);
    }
    if (path === HOME_PATH) B.mountBar(document, { title: "부천 헬스 예약" });
    if (path === LOGIN_PATH) B.mountBar(document, { title: "부천 헬스 예약 · 로그인" });
    B.markReady(document, "page");
  }

  // 팝업에서 "화면 정리"를 바꾸면 즉시 반영
  B.api.storage.onChanged.addListener((changes) => {
    if (!changes.settings) return;
    const s = Object.assign({}, B.DEFAULT_SETTINGS, changes.settings.newValue || {});
    B.setCleanup(document, s.cleanup);
  });

  // 오류가 나도 로딩 화면에 갇히지 않게
  main().catch((e) => { B.log("오류", e); B.trace("error", String((e && e.stack) || e).slice(0, 600)); })
    .finally(() => B.markReady(document, "main-end"));

  // ---------------- 진단 리포트: CSS 가 노리는 요소가 실제로 있는지 ----------------
  function selectorHealth(doc) {
    const sels = SELECTORS[path === RESERVE_PATH && isPay() ? RESERVE_PATH + "#pay" : path] || {};
    const out = {};
    for (const [name, sel] of Object.entries(sels)) {
      let list = [];
      try { list = [...doc.querySelectorAll(sel)]; } catch (e) { out[name] = { sel, error: String(e) }; continue; }
      const first = list[0];
      const info = { sel, count: list.length };
      if (first) {
        info.first = B.describe(first);
        // 가운데 버튼이라면 한가운데를 눌렀을 때 실제로 그 요소가 눌리는지
        const r = first.getBoundingClientRect();
        if (r.width && r.height) {
          const cx = Math.round(r.x + r.width / 2), cy = Math.round(r.y + r.height / 2);
          const top = doc.elementFromPoint(cx, cy);
          info.center = [cx, cy];
          info.hitSelf = !!top && (top === first || first.contains(top));
          if (!info.hitSelf) info.topAtCenter = B.hitAt(doc, cx, cy);
        }
      }
      out[name] = info;
    }
    return out;
  }

  /** 화면 구조 요약(태그#id.class + 자기 글자) — 모르는 화면이 나왔을 때 리포트만으로 구조를 보려고. 입력값은 안 넣음 */
  function outline(root, { maxDepth = 8, maxLines = 220 } = {}) {
    const lines = [];
    const walk = (el, depth) => {
      if (lines.length >= maxLines || !el || el.nodeType !== 1) return;
      if (["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "SVG", "svg"].includes(el.tagName) || el.closest(".bgf-ui")) return;
      const t = B.ownText(el).slice(0, 40);
      const extra = ["type", "name", "for", "href", "onclick", "data-bgf-hide"].filter((a) => el.hasAttribute(a))
        .map((a) => `${a}=${String(el.getAttribute(a)).slice(0, 40)}`).join(" ");
      let disp = "";
      try { if (el.ownerDocument.defaultView.getComputedStyle(el).display === "none") disp = " [none]"; } catch (e) { /* 무시 */ }
      lines.push(`${"  ".repeat(depth)}${B.shortName(el)}${extra ? " {" + extra + "}" : ""}${disp}${t ? " — " + t : ""}`);
      if (depth < maxDepth) for (const c of el.children) walk(c, depth + 1);
    };
    walk(root, 0);
    if (lines.length >= maxLines) lines.push("…(생략)");
    return lines;
  }

  B.registerDiag(() => ({
    css: {
      path,
      off: document.documentElement.classList.contains("bgf-off"),
      presetOk: document.documentElement.classList.contains("bgf-preset-ok"),
      ready: document.documentElement.classList.contains("bgf-ready"),
      viewport: [window.innerWidth, window.innerHeight],
      homeMedia: window.matchMedia ? window.matchMedia("(max-width: 1060px)").matches : null,
      selectors: selectorHealth(document)
    },
    reserve: path === RESERVE_PATH ? {
      selected: [...document.querySelectorAll(".drop_box li.on, .drop_box a.on")].map((el) => B.norm(el.textContent).slice(0, 30)),
      timeRadios: document.querySelectorAll("#resveList input[type=radio]").length,
      reservationSection: (() => { const s = document.getElementById("reservationSection"); return s ? getComputedStyle(s).display : null; })()
    } : undefined,
    pay: path === RESERVE_PATH && isPay() ? (() => {
      const cb = document.querySelector("[data-bgf-agree] input[type=checkbox]");
      return { agreeChecked: cb ? cb.checked : null, hiddenCount: document.querySelectorAll("[data-bgf-hide]").length };
    })() : undefined,
    // 예약 화면인데 달력이 없을 때(= 처음 보는 화면)와 결제 화면은 구조 요약을 함께 넣는다
    outline: path === RESERVE_PATH && (isPay() || !document.getElementById("resveList"))
      ? outline(document.getElementById("contents") || document.body) : undefined
  }));

  // 테스트용 노출
  globalThis.BGF_BEST = { chooseOption, presetSelection, reserveParts, selectorHealth, SELECTORS, main, payButton, preparePayPage, outline };
})();
