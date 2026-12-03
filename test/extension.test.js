"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, settle, shown, closeAll } = require("./helpers");

test.after(closeAll);

const BEST = ["extension/src/content/common.js", "extension/src/content/best.js"];
const SSO = ["extension/src/content/common.js", "extension/src/content/sso.js"];
const CREDS = { credentials: { id: "gymuser", pw: "s3cret!" } };

const clickSpy = (selector, bucket) => (window) =>
  window.document.addEventListener("click", (e) => { if (e.target.closest(selector)) bucket.push(selector); }, true);

test("시작 화면 대체(메뉴 버튼 없음, 로그아웃): 확장의 로그인 버튼만 보이고, 누르면 로그인 흐름을 기록", async () => {
  const { window, document, store } = await load("home_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const btn = document.querySelector("#bgf-home button");
  assert.equal(btn.textContent, "로그인");
  assert.ok(shown(window, btn));
  assert.ok(!shown(window, document.getElementById("header_area")));
  assert.ok(!shown(window, document.querySelector(".main_visual")));
  btn.click();
  await settle(window, 50);
  assert.equal(store.flow.intent, "login");
  assert.equal(store.flow.returnTo, "https://www.best.or.kr/fmcs/1");
});

test("시작 화면(로그인됨, 일일입장(1회) 없음): 가운데 예약을 누르면 예약 화면으로 이동", async () => {
  const { window, document, navigations } = await load("home_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const btn = document.getElementById("bgf-reserve");
  assert.equal(btn.textContent, "예약");
  assert.equal(window.getComputedStyle(document.body).visibility, "hidden");
  btn.click();
  await settle(window, 50);
  assert.equal(navigations.length, 1, "fmcs/541 로 이동 시도");
});

// 실제 사이트처럼 메뉴를 열면 패널이 보이고 메뉴 버튼에 close 클래스가 붙는다(오른쪽 위 X)
const openMenu = (w) => w.document.getElementById("menuBtn").addEventListener("click", () => {
  w.document.getElementById("allmenu").style.display = "block";
  w.document.getElementById("menuBtn").classList.add("close");
});
const has = (document, id) => document.getElementById(id).classList.contains("bgf-show");

test("시작 화면(로그아웃): 처음엔 로그인 1(메뉴 버튼)만, 메뉴를 열면 로그인 2만 보임", async () => {
  const { window, document, store } = await load("home_menu_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST, before: openMenu });
  assert.ok(document.documentElement.classList.contains("bgf-spot"));
  assert.equal(window.getComputedStyle(document.body).visibility, "hidden");
  assert.ok(has(document, "menuBtn"), "로그인 1 보임");
  const btn = document.getElementById("menuBtn");
  assert.ok(btn.classList.contains("bgf-center"), "메뉴가 닫혀 있으면 가운데 큰 버튼");
  assert.equal(btn.dataset.bgfText, "로그인 1");
  assert.equal(window.getComputedStyle(btn).position, "fixed");
  // 실제 사이트처럼 버튼 안에 맨 글자 "전체메뉴 보기/닫기"가 있어도 보이지 않아야 함(글자 크기 0·투명)
  assert.equal(window.getComputedStyle(btn).fontSize, "0px");
  assert.equal(window.getComputedStyle(btn).color, "rgba(0, 0, 0, 0)");
  for (const id of ["hLogin", "mLogin", "mDaily", "visual"]) assert.ok(!has(document, id), `${id} 숨김`);
  assert.equal(document.getElementById("bgf-home"), null, "확장 대체 버튼 없음");

  document.getElementById("menuBtn").click();
  await settle(window, 300);
  assert.ok(!document.getElementById("bgf-login2").hidden, "로그인 2 보임(대리 버튼)");
  assert.ok(has(document, "menuBtn"));
  assert.ok(!btn.classList.contains("bgf-center"), "메뉴를 열면 가운데 버튼 해제");
  assert.ok(btn.classList.contains("bgf-back"), "메뉴를 열면 뒤로가기 버튼");
  assert.equal(btn.dataset.bgfText, "뒤로가기");
  for (const id of ["hLogin", "mJoin", "mDaily", "mLecture", "menuClose"]) assert.ok(!has(document, id), `${id} 숨김`);
  const login2 = document.getElementById("mLogin");
  const proxy = document.getElementById("bgf-login2");
  assert.ok(proxy && !proxy.hidden, "로그인 2 대리 버튼을 화면 가운데에");
  assert.equal(proxy.textContent, "로그인 2");
  assert.ok(proxy.parentElement === document.body, "패널 transform 영향을 안 받게 body 에");
  assert.ok(!has(document, "mLogin"), "원래 자리의 작은 로그인은 숨김");
  assert.ok(!login2.classList.contains("bgf-center"));

  let realClicked = 0;
  login2.addEventListener("click", () => realClicked++);
  proxy.click();
  await settle(window, 50);
  assert.equal(realClicked, 1, "대리 버튼이 진짜 로그인 링크를 누름");
  assert.equal(store.flow.intent, "login");

  // 뒤로가기(메뉴 닫기) → 로그인 2 는 원래대로, 메뉴 버튼은 다시 가운데 "로그인 1"
  document.getElementById("allmenu").style.display = "none";
  btn.classList.remove("close");
  await settle(window, 300);
  assert.ok(proxy.hidden, "메뉴를 닫으면 로그인 2 숨김");
  assert.ok(!has(document, "mLogin"));
  assert.ok(btn.classList.contains("bgf-center"));
  assert.equal(btn.dataset.bgfText, "로그인 1");
  assert.equal(store.flow.returnTo, "https://www.best.or.kr/fmcs/1");
});

test("시작 화면(로그인됨): 가운데 '예약'만, 누르면 본문의 일일입장(1회)을 누름", async () => {
  const { window, document } = await load("home_menu_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST, before: openMenu });
  const reserve = document.getElementById("bgf-reserve");
  assert.ok(reserve && !reserve.hidden, "예약 버튼");
  assert.equal(reserve.textContent, "예약");
  assert.ok(reserve.parentElement === document.body);
  assert.equal(window.getComputedStyle(document.body).visibility, "hidden", "나머지는 모두 숨김");
  for (const id of ["menuBtn", "bodyDaily", "bodyLecture", "hLogout"]) assert.ok(!has(document, id), `${id} 숨김`);
  assert.ok(!document.getElementById("menuBtn").classList.contains("bgf-center"), "메뉴 버튼은 가운데로 옮기지 않음");

  let dailyClicked = 0;
  document.getElementById("bodyDaily").addEventListener("click", (e) => { e.preventDefault(); dailyClicked++; });
  reserve.click();
  await settle(window, 50);
  assert.equal(dailyClicked, 1, "진짜 일일입장(1회)을 누름");
  assert.equal(document.getElementById("bodyDaily").textContent, "일일입장(1회)", "사이트 글자는 그대로");
});

test("로그인 페이지: [로그인] 버튼으로 와도 통합 로그인은 누르지 않고, 그 버튼만 남김", async () => {
  const clicks = [];
  const { window, document } = await load("login198.html", "https://www.best.or.kr/fmcs/198", {
    scripts: BEST,
    storage: { flow: { intent: "login", returnTo: "https://www.best.or.kr/fmcs/1", ts: Date.now() } },
    before: clickSpy("#ssoLogin", clicks), wait: 2500
  });
  assert.deepEqual(clicks, []);
  assert.ok(shown(window, document.getElementById("ssoLogin")));
  assert.ok(!shown(window, document.querySelector(".guest_login")));
  assert.ok(!shown(window, document.querySelector(".lnb")));
  assert.ok(document.body.classList.contains("bgf-vbody"), "카드 세로 가운데");
});

test("로그인 페이지: 설정에서 켠 경우에만 통합 로그인 자동 클릭", async () => {
  const clicks = [];
  await load("login198.html", "https://www.best.or.kr/fmcs/198", {
    scripts: BEST, storage: { settings: { autoSsoClick: true } }, before: clickSpy("#ssoLogin", clicks), wait: 2500
  });
  assert.deepEqual(clicks, ["#ssoLogin"]);
});

test("SSO: 저장된 아이디·비밀번호 자동 입력, 기본값은 로그인 버튼 누르지 않음", async () => {
  const clicks = [];
  const { window, document } = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", {
    scripts: SSO, storage: CREDS, before: clickSpy("#loginBtn", clicks)
  });
  assert.equal(document.getElementById("userId").value, "gymuser");
  assert.equal(document.getElementById("userPw").value, "s3cret!");
  assert.deepEqual(clicks, []);
  // 폼 상자만이 아니라 안의 입력칸·버튼까지 보여야 함 (v0.1.0 버그: 폼 안쪽이 전부 숨겨짐)
  for (const id of ["loginForm", "userId", "userPw", "loginBtn"]) {
    assert.ok(shown(window, document.getElementById(id)), `#${id} 보임`);
  }
  assert.ok(!shown(window, document.querySelector(".footer")));
  assert.ok(!shown(window, document.querySelector(".banner")));
  assert.ok(document.body.classList.contains("bgf-vbody"), "로그인 칸 세로 가운데");
  assert.equal(window.getComputedStyle(document.body).justifyContent, "center");
});

test("SSO: 자동 로그인 켜면 클릭, 90초 안에 다시 열면 재시도하지 않음", async () => {
  const clicks = [];
  const storage = { ...CREDS, settings: { autoSubmit: true } };
  const first = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", { scripts: SSO, storage, before: clickSpy("#loginBtn", clicks) });
  assert.deepEqual(clicks, ["#loginBtn"]);
  assert.ok(first.store.lastAutoSubmit > 0);

  const clicks2 = [];
  const second = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", {
    scripts: SSO, storage: { ...storage, lastAutoSubmit: first.store.lastAutoSubmit }, before: clickSpy("#loginBtn", clicks2)
  });
  assert.deepEqual(clicks2, []);
  assert.match(second.document.querySelector(".bgf-toast").textContent, /90초/);
});

test("SSO: 저장된 정보가 없으면 안내만 표시", async () => {
  const { document } = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", { scripts: SSO });
  assert.equal(document.getElementById("userId").value, "");
  assert.match(document.querySelector(".bgf-toast").textContent, /설정/);
});

test("예약 화면: 안내문 숨김, 센터·종목 고정 후 조회, 달력·시간표·상품·예약신청만 남김", async () => {
  const clicks = [];
  const { window, document } = await load("reserve.html", "https://www.best.or.kr/fmcs/541", {
    scripts: BEST, before: clickSpy("#btnSearch", clicks), wait: 2500
  });
  const vis = (s) => shown(window, document.querySelector(s));

  assert.equal(document.getElementById("sel_center").value, "BCS01");
  assert.equal(document.getElementById("sel_event").value, "HL");
  assert.deepEqual(clicks, ["#btnSearch"]);

  // 남는 것
  assert.ok(vis(".calendar"), "달력");
  assert.ok(vis("#timeList"), "시간대별 신청");
  assert.ok(vis("#goodsList"), "상품 선택");
  assert.ok(vis("#btnReserve"), "예약신청");
  // 숨는 것
  for (const s of ["#guide", ".tools", ".search_box", "table.info", ".satisfaction", "#header_area", ".lnb", ".sub_visual", ".location", "#footer_area"]) {
    assert.ok(!vis(s), `${s} 숨김`);
  }
  assert.match(document.querySelector("#bgf-bar strong").textContent, /소사국민체육센터/);

  // 원래 화면 토글
  const toggle = [...document.querySelectorAll("#bgf-bar button")].find((b) => b.textContent === "원래 화면");
  toggle.click();
  assert.ok(vis("#guide"));
});

// 실제 사이트 동작 흉내: 센터 클릭 → li.on + 종목 목록, 종목 클릭 → li.on, 조회 → #subjectDetail 을 새 요소로 교체·시간표 채움
const realSite = (calls) => (w) => {
  const d = w.document;
  d.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    if (/^BCS/.test(a.id)) {
      calls.push("center:" + a.textContent);
      d.querySelectorAll(".type03 > li:first-child li").forEach((li) => li.classList.remove("on"));
      a.parentElement.classList.add("on");
      d.getElementById("subjectList").innerHTML = '<li><a href="#none" id="02">수영프로그램</a></li><li><a href="#none" id="03">헬스프로그램</a></li>';
    } else if (a.id === "02" || a.id === "03") {
      calls.push("event:" + a.textContent);
      a.parentElement.classList.add("on");
    } else if (a.id === "searchBtn") {
      calls.push("search");
      const old = d.getElementById("subjectDetail");
      const fresh = d.createElement("div");
      fresh.id = "subjectDetail";
      fresh.innerHTML = "<table><tr><th>선택센터</th><th>취소규정</th></tr><tr><td>소사국민체육센터</td><td>이용 1시간 전까지</td></tr></table>";
      old.replaceWith(fresh);
      d.getElementById("timeList").innerHTML = '<tr><td><input type="radio" name="time" id="t2"></td><td>2부</td><td>14:01~17:00</td><td>30</td><td>15</td><td>15</td></tr>';
    }
  }, true);
};

test("예약 화면(실제 구조): 센터·종목 링크를 골라 조회하고, 다시 그려진 취소규정 표도 숨김", async () => {
  const calls = [];
  const { window, document } = await load("reserve_real.html", "https://www.best.or.kr/fmcs/541", {
    scripts: BEST, before: realSite(calls), wait: 3500
  });
  const vis = (s) => shown(window, document.querySelector(s));
  assert.deepEqual(calls, ["center:소사국민체육센터", "event:헬스프로그램", "search"]);
  assert.ok(document.getElementById("BCS01").parentElement.classList.contains("on"));
  assert.ok(vis("table.calendar"), "달력");
  assert.ok(vis("table.time"), "시간표");
  assert.ok(vis("#t2"), "시간 선택 라디오");
  for (const s of [".drop_box", ".text_box04", "#subjectDetail", "#header", "#footer"]) assert.ok(!vis(s), `${s} 숨김`);
});

test("예약 화면: 30초 안에 다시 열리면(조회가 새로고침하는 경우) 조회를 반복하지 않음", async () => {
  const clicks = [];
  const { document } = await load("reserve.html", "https://www.best.or.kr/fmcs/541", {
    scripts: BEST,
    sessionStorage: { "bgf-auto-query": String(Date.now()) },
    before: (w) => {
      // 이미 고정값이 선택된 상태로 다시 열린 상황
      w.document.getElementById("sel_center").value = "BCS01";
      w.document.getElementById("sel_event").value = "HL";
      clickSpy("#btnSearch", clicks)(w);
    }
  });
  assert.equal(document.getElementById("sel_center").value, "BCS01");
  assert.deepEqual(clicks, []);
});

test("예약 화면: 핵심 요소를 못 찾으면 아무것도 숨기지 않음", async () => {
  const { window, document } = await load("home_out.html", "https://www.best.or.kr/fmcs/541", { scripts: BEST });
  assert.ok(shown(window, document.getElementById("header_area")));
  assert.equal(document.querySelectorAll(".bgf-hidden").length, 0);
});

test("로그인 직후 다른 페이지에 떨어지면 시작 화면으로 복귀", async () => {
  const { store, navigations } = await load("home_in.html", "https://www.best.or.kr/fmcs/304", {
    scripts: BEST,
    storage: { flow: { intent: "login", returnTo: "https://www.best.or.kr/fmcs/1", ts: Date.now() } }
  });
  assert.equal(store.flow, null);
  assert.equal(navigations.length, 1);
});

test("진단: 동작 기록이 storage 에 쌓이고, 예약을 누르면 누른 요소가 기록됨", async () => {
  const { window, document, store } = await load("home_menu_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  document.getElementById("bodyDaily").addEventListener("click", (e) => e.preventDefault());
  document.getElementById("bgf-reserve").click();
  await settle(window, 400);
  const types = store.debugLog.map((e) => e.type);
  assert.ok(types.includes("page") && types.includes("home"), types.join(","));
  const click = store.debugLog.find((e) => e.type === "reserve-click");
  assert.ok(click, "reserve-click 기록");
  assert.match(click.data.chosen.el, /a#bodyDaily/);
  assert.equal(click.data.chosen.href, "/fmcs/541");
  assert.ok(click.data.chosen.html.includes("일일입장(1회)"));
});

test("진단: 리포트 버튼 → 페이지 진단 + 기록, 비밀번호는 넣지 않음", async () => {
  const { window, document } = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", { scripts: SSO, storage: CREDS });
  const btn = [...document.querySelectorAll("#bgf-bar button")].find((b) => b.textContent === "리포트");
  assert.ok(btn, "바에 리포트 버튼");
  btn.click();
  await settle(window, 300);
  const text = document.querySelector("#bgf-report textarea").value;
  assert.ok(!text.includes("s3cret!"), "비밀번호 없음");
  assert.ok(!text.includes("gymuser"), "아이디 값도 없음");
  const r = JSON.parse(text);
  assert.equal(r.report, "bucheon-gym-firefox");
  assert.equal(r.credentialsSaved, true);
  assert.equal(r.page.sso.fields.pw.el, "input#userPw");
  assert.ok(r.log.some((e) => e.type === "sso"));
});

test("진단: 홈 리포트에 일일입장 후보와 고른 요소가 들어감", async () => {
  const { window, document } = await load("home_menu_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const r = await window.BGF.buildReport();
  assert.match(r.page.home.dailyChosen.el, /a#bodyDaily/);
  assert.ok(r.page.home.dailyCandidates.length >= 2, "본문·메뉴 후보 모두");
  assert.ok(r.page.home.dailyCandidates.some((c) => c.inMenu === false));
  assert.ok(r.url.endsWith("/fmcs/1"));
});

test("진단: 터치/클릭이 어느 요소로 갔는지 기록, 리포트에 예약 버튼 위치", async () => {
  const { window, document, store } = await load("home_menu_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  document.getElementById("bodyDaily").addEventListener("click", (e) => e.preventDefault());
  document.getElementById("bgf-reserve").dispatchEvent(new window.MouseEvent("click", { bubbles: true, clientX: 10, clientY: 20 }));
  await settle(window, 400);
  const taps = store.debugLog.filter((e) => e.type === "tap");
  assert.ok(taps.some((e) => e.data.phase === "capture" && e.data.target === "button#bgf-reserve.bgf-ui.bgf-proxy"), JSON.stringify(taps));
  assert.ok(taps.some((e) => e.data.phase === "bubble"), "클릭이 document 끝까지 전달됨");
  const r = await window.BGF.buildReport();
  const p = r.page.home.proxies[0];
  assert.equal(p.id, "bgf-reserve");
  assert.ok(Array.isArray(p.center));
  assert.ok("topAtCenter" in p);
});

// 터치 흉내: touchstart → touchend (jsdom 에는 Touch 생성자가 없어 changedTouches 를 직접 붙인다)
function touch(window, el, type, x = 100, y = 100) {
  const e = new window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "changedTouches", { value: [{ clientX: x, clientY: y }] });
  el.dispatchEvent(e);
  return e;
}

test("대리 버튼 '예약': click 을 기다리지 않고 touchend 에서 실행, 뒤따르는 click 은 중복 실행 안 함", async () => {
  const { window, document, store, navigations } = await load("home_menu_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const reserve = document.getElementById("bgf-reserve");
  let dailyClicked = 0;
  document.getElementById("bodyDaily").addEventListener("click", (e) => { e.preventDefault(); dailyClicked++; });
  touch(window, reserve, "touchstart");
  const end = touch(window, reserve, "touchend", 103, 101);
  assert.ok(end.defaultPrevented, "브라우저의 click 합성을 막음");
  reserve.click(); // 혹시 click 이 와도
  await settle(window, 400);
  assert.equal(dailyClicked, 1, "일일입장(1회)을 한 번만 누름");
  const acts = store.debugLog.filter((e) => e.type === "proxy-activate");
  assert.deepEqual(acts.map((e) => e.data.via), ["touchend"]);
  assert.equal(navigations.length, 0);
});

test("대리 버튼: 손가락을 끌면(스크롤) 실행하지 않음", async () => {
  const { window, document, store } = await load("home_menu_in.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const reserve = document.getElementById("bgf-reserve");
  let dailyClicked = 0;
  document.getElementById("bodyDaily").addEventListener("click", (e) => { e.preventDefault(); dailyClicked++; });
  touch(window, reserve, "touchstart", 100, 100);
  const end = touch(window, reserve, "touchend", 100, 180);
  await settle(window, 300);
  assert.ok(!end.defaultPrevented);
  assert.equal(dailyClicked, 0);
  assert.ok(store.debugLog.some((e) => e.type === "proxy-touchend" && e.data.tap === false));
});

test("대리 버튼 '로그인 2': touchend 에서 진짜 로그인 링크를 누름", async () => {
  const { window, document, store } = await load("home_menu_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST, before: openMenu });
  document.getElementById("menuBtn").click();
  await settle(window, 300);
  const proxy = document.getElementById("bgf-login2");
  assert.ok(!proxy.hidden);
  let realClicked = 0;
  document.getElementById("mLogin").addEventListener("click", (e) => { e.preventDefault(); realClicked++; });
  touch(window, proxy, "touchstart");
  touch(window, proxy, "touchend");
  await settle(window, 300);
  assert.equal(realClicked, 1);
  assert.equal(store.flow.intent, "login");
});
