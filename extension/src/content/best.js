/* www.best.or.kr/fmcs/* — 화면 정리는 페이지별 CSS(home·login·reserve.css)가 한다. 이 스크립트는:
 *  - /fmcs/541 일일이용신청: 센터·종목 자동 선택 + 조회 → 성공하면 html.bgf-preset-ok(선택 상자 숨김)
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
    }
  };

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

  // ---------------- 공통 ----------------

  async function main() {
    B.watchTaps(document);
    const state = await B.getState();
    B.setCleanup(document, state.settings.cleanup);
    B.trace("page", {
      path, loggedIn: B.isLoggedIn(document), cleanup: state.settings.cleanup,
      referrer: document.referrer ? document.referrer.split("?")[0] : ""
    });
    if (path === RESERVE_PATH) return onReservePage(state);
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
    const sels = SELECTORS[path] || {};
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
    } : undefined
  }));

  // 테스트용 노출
  globalThis.BGF_BEST = { chooseOption, presetSelection, reserveParts, selectorHealth, SELECTORS, main };
})();
