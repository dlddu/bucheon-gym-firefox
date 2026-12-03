/* www.best.or.kr/fmcs/* 페이지 라우터
 * - /fmcs/1   시작 화면: 로그아웃이면 메뉴 버튼(로그인 1) → 메뉴 안 로그인(로그인 2),
 *              로그인이면 가운데 "예약"(본문의 일일입장(1회)을 누름)
 * - /fmcs/198 로그인: "통합 로그인 바로가기"만 남김(직접 누름) → SSO 에서 자동 입력
 * - /fmcs/541 일일이용신청: 안내문 숨김, 센터·종목 고정 후 조회, 달력·시간표·상품·예약신청만 남김
 * - 그 외: 로그인 직후라면 시작 화면으로 복귀 */
(function () {
  "use strict";
  const B = globalThis.BGF;
  if (!B || window.top !== window) return;

  const HOME_PATH = "/fmcs/1";
  const RESERVE_PATH = "/fmcs/541";
  const LOGIN_PATH = "/fmcs/198";
  const path = location.pathname.replace(/\/+$/, "");

  // 헤더/메뉴/푸터 안의 요소는 핵심 요소 후보에서 제외
  const CHROME_SELECTOR = "header, nav, footer, #header, #footer, #gnb, .gnb, #lnb, .lnb, #topmenu, #skip, .skip";
  const outsideChrome = (el) => !el.closest(CHROME_SELECTOR);
  const nearSurvey = (el) => !!B.closestWith(el, (n) => B.compact(n.textContent).includes("만족도") && B.compact(n.textContent).length < 400, 5);

  function contentScope(doc) {
    const c = doc.getElementById("contents") || doc.getElementById("content") || doc.querySelector("main, [role=main]");
    // 건너뛰기 링크 대상이 빈 <a id="contents"> 인 경우도 있으므로 자식이 있는지 확인
    return c && c.children.length ? c : doc.body;
  }

  function prevHeading(el) {
    const p = el.previousElementSibling;
    if (p && (/^H[2-6]$/.test(p.tagName) || /tit|title/i.test(p.className))) return p;
    return null;
  }

  // ---------------- 시작 화면 (fmcs/1) ----------------

  // 사이트의 진짜 버튼만 보이게 한다(spotlight). 배치는 원래대로 두고 나머지를 visibility:hidden.
  //  - 로그인 1: 메뉴(☰) 버튼 — 항상 보임. 메뉴가 닫혀 있을 땐 화면 가운데 큰 버튼("로그인 1" / 로그인 상태면 "예약")
  //  - 로그인 2: 메뉴 안의 "로그인" — 메뉴가 열려 새로 화면에 나타났을 때만 보임
  //  - 로그인 상태면 로그인 2 대신 메뉴 안의 "일일입장"을 "예약"이라는 글자로 보임
  const MENU_RE = /전체\s*메뉴|메뉴\s*(열기|보기|버튼)?$|^menu$|all.?menu|btn.?menu|menu.?btn|menu.?open|m.?menu|hamburger|gnb.?(open|btn)|nav.?(open|btn|toggle)|sitemap.?open/i;

  /** 실제로 그려졌는가: 크기가 있고, overflow 로 잘린 조상(닫힌 메뉴 탭은 높이 0 + overflow:hidden) 밖이 아님 */
  function laidOut(el) {
    const r = el.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return false;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.opacity === "0") return false;
      if (/(hidden|clip|auto|scroll)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
        const p = n.getBoundingClientRect();
        if (r.bottom <= p.top || r.top >= p.bottom || r.right <= p.left || r.left >= p.right) return false;
      }
    }
    return true;
  }

  /** 지금 화면 안에 보이는가 */
  function rendered(el) {
    if (!laidOut(el)) return false;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    return r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
  }

  function menuButtons(doc) {
    return [...doc.querySelectorAll('a, button, [role="button"]')].filter((el) => {
      if (el.closest("#skip, .skip, #skipNav, #skipnav, .bgf-ui")) return false;
      const img = el.querySelector("img[alt]");
      const hay = [B.labelOf(el), el.getAttribute("aria-label"), el.title, img && img.alt, el.id, typeof el.className === "string" ? el.className : ""].filter(Boolean);
      const all = hay.join(" ");
      if (/바로가기/.test(all)) return false;
      // 부천도시공사 메뉴 버튼은 "전체메뉴 보기/닫기"(열면 X 로 바뀜) — '닫기'만 있고 메뉴가 아닌 버튼은 제외
      if (/닫기|close/i.test(all) && !/메뉴|menu/i.test(all)) return false;
      return hay.some((h) => MENU_RE.test(B.norm(h)) || /(^|[\s_-])(menu|allmenu|gnb)([\s_-]|$)/i.test(h));
    });
  }

  /** 로그인 2(fmcs/198) 또는 일일이용신청(fmcs/541) 링크 — 주소로만 판단("프로그램 및 일일입장 안내" 같은 글자 오인 방지) */
  function targetLinks(doc, loggedIn) {
    const re = loggedIn ? /^(https?:\/\/[^/]+)?\/fmcs\/541(\/?$|[?#])/ : /^(https?:\/\/[^/]+)?\/fmcs\/198(\/?$|[?#])/;
    // 로그아웃 상태: "회원기능" 탭도 같은 주소(/fmcs/198)로 가므로 글자가 "로그인"인 것만
    return [...doc.querySelectorAll("a[href]")].filter((el) => !el.closest(".bgf-ui") && re.test(el.getAttribute("href")) &&
      (loggedIn || B.compact(B.labelOf(el)) === "로그인"));
  }

  /** 메뉴 탭(예: 온라인신청) 링크: target 을 품은 LI 의 첫 링크 */
  function categoryLinks(target) {
    const out = [];
    for (let li = target.parentElement && target.parentElement.closest("li"); li; li = li.parentElement && li.parentElement.closest("li")) {
      const a = li.querySelector(":scope > a");
      if (a && a !== target && !a.contains(target)) out.push(a);
    }
    return out;
  }

  function relabel(el, text) {
    if (el.dataset.bgfLabel) return;
    const walker = document.createTreeWalker(el, 4 /* SHOW_TEXT */);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.trim()) nodes.push(n);
    if (!nodes.length) return;
    el.dataset.bgfLabel = text;
    el.dataset.bgfOrig = B.norm(el.textContent);
    nodes[0].nodeValue = text;
    nodes.slice(1).forEach((n) => (n.nodeValue = ""));
  }

  /** 홈페이지 본문 "체육시설 온라인 신청 서비스"의 일일입장(1회) — 누르면 fmcs/541 로 간다. 메뉴 안의 링크는 제외 */
  function dailyEntry(doc) {
    const cands = [...doc.querySelectorAll("a, button, [onclick]")]
      .filter((el) => !el.closest("nav, .menu_topmenu, #gnb, .gnb, .bgf-ui"));
    const t = (el) => B.compact(B.labelOf(el));
    // 화면에 실제로 그려진 것(본문)을 먼저, 닫힌 메뉴 안의 것은 나중에
    const pick = (pred) => cands.find((el) => pred(el) && laidOut(el)) || cands.find(pred);
    return pick((el) => t(el) === "일일입장(1회)") ||
      pick((el) => /^일일입장/.test(t(el))) ||
      pick((el) => /^(https?:\/\/[^/]+)?\/fmcs\/541(\/?$|[?#])/.test(el.getAttribute("href") || "")) || null;
  }

  /** 화면(body) 가운데 큰 버튼. 사이트 요소 안에 있으면 transform 조상 때문에 위치가 틀어지므로 body 에 둔다 */
  /**
   * v0.1.7 리포트: 대리 버튼에 touchstart/pointerdown 은 오는데, 손을 뗀 뒤 브라우저가 만드는 click 은
   * html 로 가 버려(그 순간 그 좌표의 맨 위 요소도 html) 아무 일도 안 일어났다. 사이트의 진짜 버튼은 정상.
   * touchend 는 손가락이 처음 닿은 요소로 항상 전달되므로, 대리 버튼은 touchend 에서 바로 실행하고
   * 뒤따르는 click 합성은 막는다. 마우스·키보드용 click 도 남기되 두 번 실행되지 않게 한다.
   */
  let touchActive = false; // 손가락이 대리 버튼에 닿아 있는 동안 버튼을 숨기거나 옮기지 않기 위함
  function proxyButton(id, text, onActivate) {
    const el = document.createElement("button");
    el.type = "button";
    el.id = id;
    el.className = "bgf-ui bgf-proxy";
    el.textContent = text;
    let start = null;
    let lastFire = 0;
    const fire = (via) => {
      const now = Date.now();
      if (now - lastFire < 800) return;
      lastFire = now;
      B.trace("proxy-activate", { id, via });
      onActivate();
    };
    el.addEventListener("touchstart", (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      start = t ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
      touchActive = true;
    }, { passive: true });
    el.addEventListener("touchend", (e) => {
      touchActive = false;
      const t = e.changedTouches && e.changedTouches[0];
      const moved = start && t ? Math.hypot(t.clientX - start.x, t.clientY - start.y) : 0;
      const tap = start && moved < 20 && Date.now() - start.at < 1500;
      B.trace("proxy-touchend", { id, tap: !!tap, moved: Math.round(moved) });
      start = null;
      if (!tap) return;
      e.preventDefault(); // 엉뚱한 곳(html)으로 가는 click 합성을 막는다
      fire("touchend");
    }, { passive: false });
    el.addEventListener("touchcancel", () => { start = null; touchActive = false; }, { passive: true });
    el.addEventListener("click", () => fire("click"));
    document.body.appendChild(el);
    return el;
  }

  function onHomePage(state) {
    if (!state.settings.cleanup) return;
    const loggedIn = B.isLoggedIn(document);

    // 로그인 상태: 메뉴는 감추고 가운데 "예약" 하나. 누르면 본문의 진짜 일일입장(1회)을 누른다(못 찾으면 예약 화면으로 이동)
    if (loggedIn) {
      proxyButton("bgf-reserve", "예약", async () => {
        const daily = dailyEntry(document);
        await B.traceNow("reserve-click", { chosen: B.describe(daily) });
        if (daily) daily.click(); else location.href = RESERVE_PATH;
        B.trace("reserve-clicked", { via: daily ? "click" : "location" });
        // 이동이 일어났는지: 1.5초 뒤에도 이 페이지면 기록(이동했다면 다음 페이지의 page 기록이 남는다)
        setTimeout(() => B.traceNow("reserve-after", { stillHere: location.pathname + location.hash }), 1500);
      });
      B.trace("home", { loggedIn: true, dailyFound: !!dailyEntry(document) });
      document.documentElement.classList.add("bgf-spot");
      B.setCleanup(document, true);
      B.mountBar(document, { title: "부천 헬스 예약 · 로그인됨" });
      return;
    }

    const menus = menuButtons(document).filter(rendered);
    if (!menus.length) {
      B.log("메뉴 버튼을 찾지 못해 확장 버튼으로 대신합니다.");
      B.trace("home", { loggedIn: false, menuButtons: 0, fallback: true });
      return homeFallback(loggedIn);
    }

    // 처음부터 그려져 있던 링크(헤더·본문의 것)는 메뉴 안의 것이 아니므로 제외. 메뉴 안의 링크는 닫힌 상태에서 크기 0 이거나 잘려 있음
    const initial = new Set(targetLinks(document, loggedIn).filter(laidOut));

    // 바뀐 것만 고친다(클래스를 매번 지웠다 붙이면 MutationObserver 가 다시 불려 무한 반복)
    const cls = (el) => (typeof el.className === "string" ? el.className : "");
    // 우리가 가운데/뒤로가기로 옮긴 요소는 원래 자리의 잘림(overflow) 판정이 맞지 않으므로 크기·display 만 본다
    const styled = (el) => el.classList.contains("bgf-center") || el.classList.contains("bgf-back");
    const weakShown = (el) => {
      const r = el.getBoundingClientRect();
      if (!r || r.width <= 0 || r.height <= 0) return false;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).display === "none") return false;
      }
      return true;
    };
    const visibleNow = (el) => (styled(el) ? weakShown(el) : rendered(el));
    const setClass = (el, name, on) => { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); };
    const setText = (el, text) => { if (el.dataset.bgfText !== text) el.dataset.bgfText = text; };

    const proxy = { el: null, target: null };
    proxy.el = proxyButton("bgf-login2", "로그인 2", async () => {
      const t = proxy.target;
      await B.traceNow("login2-click", { target: B.describe(t) });
      if (!t) return;
      await B.setLocal({ flow: { intent: "login", returnTo: location.href, ts: Date.now() } });
      t.click();
    });
    proxy.el.hidden = true;

    let lastOpen = null;
    const update = () => {
      const menusNow = menuButtons(document).filter(visibleNow);
      const want = new Set(menusNow);
      const targets = targetLinks(document, loggedIn).filter((el) => !initial.has(el));
      const links = targets.filter(visibleNow);
      links.forEach((el) => want.add(el));
      // 로그인 상태: 일일이용신청은 "온라인신청" 탭을 눌러야 보이므로 그 탭도 보이게
      const cats = [];
      if (loggedIn) targets.forEach((t) => categoryLinks(t).filter(rendered).forEach((a) => { cats.push(a); want.add(a); }));

      // 메뉴 열림: 실제 사이트는 메뉴 버튼에 close 클래스가 붙음. 그 밖엔 메뉴 안의 대상이 보이는지로 판단
      const open = links.length > 0 || cats.length > 0 ||
        menusNow.some((m) => /(^|\s)(close|open|on|active)(\s|$)/.test(cls(m)));
      // 메뉴 버튼(로그인 1): 닫혀 있으면 가운데 큰 버튼, 열려 있으면 오른쪽 위 "뒤로가기"
      const label = open ? "뒤로가기" : loggedIn ? "예약" : "로그인 1";
      menusNow.forEach((m) => {
        setText(m, label);
        setClass(m, "bgf-center", !open);
        setClass(m, "bgf-back", open);
      });
      // 메뉴 안의 로그인(로그인 2): 메뉴가 열려 있으면 화면 가운데 큰 버튼 "로그인 2".
      // 실제 사이트의 메뉴 패널은 transform 으로 움직여서, 그 안의 링크를 position:fixed 로 옮기면
      // 화면이 아니라 패널 기준으로 놓인다(왼쪽 위로 밀려 잘림). 그래서 화면(body)에 대리 버튼을 두고,
      // 누르면 사이트의 진짜 로그인 링크를 누른다.
      const login2 = !loggedIn && open ? links[0] || null : null;
      if (open !== lastOpen) {
        lastOpen = open;
        B.trace("menu", { open, menuButtons: menusNow.map(B.shortName), login2: login2 && B.shortName(login2) });
      }
      if (!touchActive || login2) proxy.target = login2;
      if (proxy.el.hidden !== !login2 && !(touchActive && login2 === null && proxy.target)) {
        proxy.el.hidden = !login2;
        B.trace("proxy-visibility", { id: proxy.el.id, hidden: !login2, open, links: links.length });
      }
      if (login2) want.delete(login2); // 원래 자리의 작은 로그인은 숨김(대리 버튼과 중복)
      document.querySelectorAll(".bgf-center").forEach((el) => {
        if (!menusNow.includes(el)) setClass(el, "bgf-center", false);
      });

      document.querySelectorAll(".bgf-show").forEach((el) => { if (!want.has(el)) el.classList.remove("bgf-show"); });
      want.forEach((el) => setClass(el, "bgf-show", true));
      if (loggedIn) targets.forEach((el) => relabel(el, "예약"));
    };

    document.documentElement.classList.add("bgf-spot");
    B.setCleanup(document, true);
    B.trace("home", { loggedIn: false, menuButtons: menus.map(B.shortName), initialTargets: initial.size });
    update();

    // 메뉴 열고 닫기는 사이트가 처리 → DOM/스타일 변화, 클릭, 스크롤 때 다시 계산
    let t = 0;
    const schedule = () => { clearTimeout(t); t = setTimeout(update, 80); };
    new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "aria-expanded", "hidden"] });
    ["click", "transitionend", "animationend", "resize", "scroll"].forEach((ev) => window.addEventListener(ev, schedule, true));
    setInterval(update, 1000);

    // 로그인 2를 누르면 로그인 후 이 화면으로 돌아오게 표시
    if (!loggedIn) {
      document.addEventListener("click", (e) => {
        const a = e.target.closest && e.target.closest(".bgf-show");
        if (a && targetLinks(document, false).includes(a)) {
          B.setLocal({ flow: { intent: "login", returnTo: location.href, ts: Date.now() } });
        }
      }, true);
    }
    B.mountBar(document, { title: loggedIn ? "부천 헬스 예약 · 로그인됨" : "부천 헬스 예약" });
  }

  /** 메뉴 버튼을 못 찾았을 때: 확장이 만든 큰 버튼 하나 */
  function homeFallback(loggedIn) {
    const panel = document.createElement("div");
    panel.id = "bgf-home";
    panel.className = "bgf-ui";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bgf-big";
    btn.textContent = loggedIn ? "예약" : "로그인";
    btn.addEventListener("click", async () => {
      if (loggedIn) {
        location.href = RESERVE_PATH;
      } else {
        await B.setLocal({ flow: { intent: "login", returnTo: location.href, ts: Date.now() } });
        location.href = LOGIN_PATH;
      }
    });
    panel.appendChild(btn);
    document.body.appendChild(panel);
    document.documentElement.classList.add("bgf-home");
    B.setCleanup(document, true);
    B.mountBar(document, { title: loggedIn ? "부천 헬스 예약 · 로그인됨" : "부천 헬스 예약" });
  }

  // ---------------- 로그인 (fmcs/198) ----------------

  function loginKeep(doc) {
    const scope = contentScope(doc);
    const links = [...scope.querySelectorAll("a, button")].filter((el) => {
      const t = B.compact(B.labelOf(el));
      return t.includes("통합로그인") && !/찾기|재발급|가입/.test(t) && outsideChrome(el);
    });
    const keep = links.map((l) => B.closestWith(l, (n) => B.compact(n.textContent).includes("회원로그인") && !B.compact(n.textContent).includes("비회원"), 4) || l.parentElement || l);
    const fields = B.findLoginFields(doc);
    if (fields) keep.push(fields.form || fields.scope);
    return { keep, links, scope };
  }

  async function onLoginPage(state) {
    if (B.isLoggedIn(document)) return;
    const { keep, links, scope } = loginKeep(document);
    B.trace("login-page", { links: links.map(B.shortName), keep: keep.map(B.shortName) });
    if (state.settings.cleanup && keep.length) {
      if (B.isolate(keep, { root: scope })) document.body.classList.add("bgf-vbody"); // 카드를 화면 세로 가운데로
      B.setCleanup(document, true);
      B.mountBar(document, { title: "부천 헬스 예약 · 로그인" });
    }

    // 공사 페이지 안에 직접 로그인 폼이 있으면 바로 입력
    const r = await B.autoLogin(document, state, { timeoutMs: 1500 });
    if (r.status === "cooldown") B.toast(document, "자동 로그인은 90초에 한 번만 시도합니다. 직접 로그인 버튼을 눌러 주세요.");
    if (r.fields) return; // 이 페이지에 로그인 폼이 있었으면 SSO 로 넘어갈 필요 없음

    // "통합 로그인 바로가기"(로그인 3)는 기본적으로 사용자가 직접 누른다. 설정에서 켠 경우에만 자동 클릭
    if (state.settings.autoSsoClick && links.length) {
      // 무한 반복 방지: 같은 탭에서 30초 안에 다시 누르지 않음
      const last = Number(sessionStorage.getItem("bgf-sso-click") || 0);
      if (Date.now() - last > 30000) {
        sessionStorage.setItem("bgf-sso-click", String(Date.now()));
        setTimeout(() => links[0].click(), 300);
      }
    }
  }

  // ---------------- 일일이용신청 (fmcs/541) ----------------

  /** 예약 화면에서 남길 요소. select 는 선택 상자(센터·종목 + 조회) */
  function reserveKeep(doc) {
    const scope = contentScope(doc);
    const keep = [];
    const actions = B.findClickables(scope, ["조회", "예약신청", "예약하기", "신청하기", "결제하기"]).filter(outsideChrome);
    actions.forEach((a) => a.classList.add("bgf-action"));
    const query = actions.find((a) => B.compact(B.labelOf(a)) === "조회") || null;
    keep.push(...actions);

    // 센터·종목 선택 영역: 안내 문구 ~ 조회 버튼을 함께 감싸는 상자
    let select = null;
    for (const p of B.findByText(scope, ["종목을 선택", "센터를 선택", "센터과 종목", "센터와 종목"]).filter(outsideChrome)) {
      const box = (query && B.closestWith(p, (n) => n.contains(query), 5)) || p;
      select = select || box;
      keep.push(box);
    }
    if (!select && query) select = B.closestWith(query, (n) => n.querySelector("select"), 4);

    // 입력 요소(셀렉트, 라디오 등) — 검색창/만족도 조사 제외
    const controls = [...scope.querySelectorAll("select, input, textarea, button")].filter((el) =>
      outsideChrome(el) &&
      !(el.tagName === "INPUT" && el.type === "hidden") &&
      !/search|query|keyword|kwd|검색|satis|survey|poll/i.test(`${el.id} ${el.name} ${el.className} ${el.placeholder || ""}`) &&
      !nearSurvey(el)
    );
    keep.push(...controls);

    // 표: 달력, 시간대별 신청, 상품 선택 (취소규정 같은 안내 표는 제외)
    for (const table of scope.querySelectorAll("table")) {
      if (!outsideChrome(table)) continue;
      const t = B.compact(table.textContent);
      const isCalendar = t.includes("일월화수목금토") || /sunmontue/i.test(t);
      const isData = ["사전예약인원", "잔여석", "상품명"].some((w) => t.includes(w));
      if (isCalendar || isData) {
        const box = isCalendar ? (B.closestWith(table, (n) => B.findClickables(n, ["이전", "다음", "오늘"]).length > 0, 4) || table) : table;
        keep.push(box);
        const h = prevHeading(box);
        if (h) keep.push(h);
      }
    }

    const hasCore = actions.length > 0 || keep.some((k) => k.tagName === "TABLE");
    return { keep: hasCore ? keep : [], scope, select, query };
  }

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

  /** 센터·종목을 고정하고 조회. 페이지가 새로 고쳐지는 구조여도 무한 반복하지 않게 30초 가드 */
  async function presetSelection(doc, settings, r) {
    const box = r.select || r.scope;
    const targets = [settings.center, settings.event].filter(Boolean);
    let changed = false;
    for (const target of targets) {
      const res = await B.waitFor(doc, () => chooseOption(box, target), 4000);
      if (!res) return { ok: false, missing: target };
      if (res === "changed") {
        changed = true;
        await new Promise((ok) => setTimeout(ok, 800)); // 센터를 바꾸면 종목 목록이 다시 그려질 수 있음
      }
    }
    if (changed) {
      // 종목 목록이 다시 그려지며 초기화됐을 수 있으니 한 번 더 확인
      for (const target of targets) chooseOption(box, target);
    }
    const key = "bgf-auto-query";
    const last = Number(sessionStorage.getItem(key) || 0);
    if (r.query && (changed || Date.now() - last > 30000)) {
      sessionStorage.setItem(key, String(Date.now()));
      r.query.click();
    }
    return { ok: true, changed };
  }

  async function onReservePage(state) {
    if (state.flow && B.isLoggedIn(document)) await B.setLocal({ flow: null });

    let r = reserveKeep(document);
    if (!r.keep.length) {
      // 표/버튼이 스크립트로 늦게 그려지는 경우 대기
      await B.waitFor(document, () => reserveKeep(document).keep.length > 0, 5000);
      r = reserveKeep(document);
    }

    B.trace("reserve-page", { keep: r.keep.length, select: B.shortName(r.select), query: B.shortName(r.query) });
    const buttons = [];
    if (!B.isLoggedIn(document)) {
      buttons.push({
        label: "로그인",
        onClick: async () => {
          await B.setLocal({ flow: { intent: "login", returnTo: location.href, ts: Date.now() } });
          location.href = LOGIN_PATH;
        }
      });
    }

    let presetOk = false;
    const hideSelect = (rr) => { if (presetOk && rr.select && rr.select !== rr.scope) rr.select.classList.add("bgf-hidden"); };

    if (state.settings.cleanup && r.keep.length) {
      B.isolate(r.keep, { root: r.scope });
      B.setCleanup(document, true);
      // 사이트가 조회·날짜 선택 때 영역을 통째로 다시 그리면(예: #subjectDetail 취소규정 표) 숨김 표시가 사라진다
      // → 본문에 노드가 바뀔 때마다 다시 정리. 우리는 class 만 바꾸고 childList 만 감시하므로 감시 루프 없음
      const root = r.scope;
      const MARKS = ["bgf-hidden", "bgf-keep", "bgf-block", "bgf-inner"];
      let t = 0;
      const reapply = () => {
        root.querySelectorAll("." + MARKS.join(", .")).forEach((el) => el.classList.remove(...MARKS));
        const rr = reserveKeep(document);
        if (!rr.keep.length) return;
        B.isolate(rr.keep, { root });
        hideSelect(rr);
      };
      new MutationObserver(() => { clearTimeout(t); t = setTimeout(reapply, 120); }).observe(root, { childList: true, subtree: true });
    } else if (state.settings.cleanup) {
      B.log("예약 화면 핵심 요소를 찾지 못해 정리하지 않았습니다.");
    }

    const fixed = [state.settings.center, state.settings.event].filter(Boolean).join(" · ");
    B.mountBar(document, { title: fixed || "부천 헬스 예약", buttons });

    if (fixed) {
      const res = await presetSelection(document, state.settings, r);
      B.trace("preset", res);
      if (res.ok) {
        // 고정했으니 선택 상자는 숨김 (원래 화면 버튼으로 다시 볼 수 있음)
        presetOk = true;
        hideSelect(r);
      } else {
        B.toast(document, `"${res.missing}" 항목을 찾지 못해 자동 선택하지 못했습니다. 직접 골라 주세요.`);
      }
    }
  }

  // ---------------- 공통 ----------------

  /** 로그인 직후면 원래 화면으로 복귀. 이동했으면 true */
  async function returnIfLoggedIn(state) {
    const { settings, flow } = state;
    if (!flow || !flow.returnTo) return false;
    if (Date.now() - (flow.ts || 0) > B.FLOW_TTL_MS) { await B.setLocal({ flow: null }); return false; }
    if (!B.isLoggedIn(document)) return false;
    await B.setLocal({ flow: null });
    state.flow = null;
    if (settings.returnAfterLogin && location.href !== flow.returnTo) {
      await B.traceNow("return-after-login", { to: flow.returnTo.split("?")[0] });
      location.href = flow.returnTo;
      return true;
    }
    return false;
  }

  async function main() {
    B.watchTaps(document);
    const state = await B.getState();
    B.trace("page", {
      path, loggedIn: B.isLoggedIn(document), cleanup: state.settings.cleanup,
      flow: state.flow ? { intent: state.flow.intent, ageSec: Math.round((Date.now() - (state.flow.ts || 0)) / 1000) } : null,
      referrer: document.referrer ? document.referrer.split("?")[0] : ""
    });
    if (path === RESERVE_PATH) return onReservePage(state);
    if (await returnIfLoggedIn(state)) return;
    if (path === HOME_PATH) return onHomePage(state);
    if (path === LOGIN_PATH) return onLoginPage(state);
  }

  // 팝업에서 "화면 정리"를 바꾸면 즉시 반영
  B.api.storage.onChanged.addListener((changes) => {
    if (changes.settings && document.querySelector(".bgf-root, #bgf-home, .bgf-show")) {
      const s = Object.assign({}, B.DEFAULT_SETTINGS, changes.settings.newValue || {});
      B.setCleanup(document, s.cleanup);
    }
  });

  main().catch((e) => { B.log("오류", e); B.trace("error", String((e && e.stack) || e).slice(0, 600)); });

  // ---------------- 진단 리포트: 페이지별로 확장이 보고 있는 것 ----------------
  const diagEl = (el) => el && Object.assign(B.describe(el), {
    laidOut: laidOut(el), rendered: rendered(el), inMenu: !!el.closest("nav, .menu_topmenu, #gnb, .gnb")
  });
  B.registerDiag(() => {
    if (path === HOME_PATH) {
      const all = [...document.querySelectorAll("a, button, [onclick]")].filter((el) => !el.closest(".bgf-ui"));
      return {
        home: {
          menuButtons: menuButtons(document).slice(0, 6).map(diagEl),
          loginLinks: targetLinks(document, false).slice(0, 6).map(diagEl),
          reserveLinks: targetLinks(document, true).slice(0, 6).map(diagEl),
          dailyCandidates: all.filter((el) => /일일입장|일일이용/.test(el.textContent || "") ||
            /fmcs\/541/.test(el.getAttribute("href") || "")).slice(0, 12).map(diagEl),
          dailyChosen: diagEl(dailyEntry(document)),
          proxies: [...document.querySelectorAll(".bgf-proxy")].map((el) => {
            const r = el.getBoundingClientRect();
            const cx = Math.round(r.x + r.width / 2), cy = Math.round(r.y + r.height / 2);
            // 버튼 한가운데의 맨 위 요소가 버튼 자신이 아니면, 무언가가 덮고 있어 터치가 버튼에 안 온다
            return Object.assign(B.describe(el), { id: el.id, hidden: el.hidden, center: [cx, cy], topAtCenter: B.hitAt(document, cx, cy) });
          }),
          viewportMode: window.innerWidth > 800 ? "넓음(PC 레이아웃일 수 있음)" : "모바일"
        }
      };
    }
    if (path === LOGIN_PATH) {
      const { keep, links } = loginKeep(document);
      return { login: { links: links.map(diagEl), keep: keep.map(B.shortName) } };
    }
    if (path === RESERVE_PATH) {
      const r = reserveKeep(document);
      const sec = document.getElementById("reservationSection");
      return {
        reserve: {
          keep: r.keep.length,
          actions: r.keep.filter((k) => k.classList.contains("bgf-action")).map((a) => B.labelOf(a)),
          select: B.shortName(r.select), query: diagEl(r.query),
          selected: [...document.querySelectorAll(".drop_box li.on, .drop_box a.on")].map((el) => B.norm(el.textContent).slice(0, 30)),
          tables: [...r.scope.querySelectorAll("table")].slice(0, 10).map((t) => ({
            el: B.shortName(t), shown: B.isShown(t), text: B.compact(t.textContent).slice(0, 60)
          })),
          timeRadios: document.querySelectorAll("#resveList input[type=radio]").length,
          reservationSection: sec ? getComputedStyle(sec).display : null,
          hiddenTop: [...r.scope.querySelectorAll(":scope > * > .bgf-hidden, :scope > .bgf-hidden")].slice(0, 15).map(B.shortName)
        }
      };
    }
    return {};
  });

  // 테스트용 노출
  globalThis.BGF_BEST = { reserveKeep, loginKeep, chooseOption, menuButtons, targetLinks, laidOut, rendered, main };
})();
