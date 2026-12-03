"use strict";
/* JS 동작(jsdom): 자동 입력, 예약 화면 센터·종목 고정 + 조회, "원래 화면" 토글, 진단 기록·리포트.
 * 화면 정리(CSS)는 test/browser.test.js 에서 진짜 브라우저로 검사한다. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, settle, closeAll } = require("./helpers");

test.after(closeAll);

const BEST = ["extension/src/content/common.js", "extension/src/content/best.js"];
const SSO = ["extension/src/content/common.js", "extension/src/content/sso.js"];
const CREDS = { credentials: { id: "gymuser", pw: "s3cret!" } };

const clickSpy = (selector, bucket) => (window) =>
  window.document.addEventListener("click", (e) => { if (e.target.closest(selector)) bucket.push(selector); }, true);
const barButton = (document, label) => [...document.querySelectorAll("#bgf-bar button, #bgf-bar a")].find((b) => b.textContent === label);
const off = (document) => document.documentElement.classList.contains("bgf-off");

// ---------------- 시작 화면·로그인 페이지: JS 는 바만 붙이고 아무것도 누르지 않음 ----------------

test("시작 화면: 바만 붙이고, 아무것도 누르거나 이동하지 않음(대리 버튼 없음)", async () => {
  const clicks = [];
  const { document, navigations, store } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/1", {
    scripts: BEST, before: clickSpy("a, button", clicks)
  });
  assert.ok(document.getElementById("bgf-bar"));
  assert.ok(!off(document), "정리된 화면(CSS 적용)");
  assert.deepEqual(clicks, []);
  assert.deepEqual(navigations, []);
  assert.equal(document.querySelectorAll(".bgf-proxy, #bgf-home").length, 0);
  assert.ok(document.documentElement.classList.contains("bgf-ready"), "로딩 화면 걷힘");
  assert.ok(!("flow" in store), "로그인 후 복귀용 기록 없음");
});

test("로그인 페이지: 통합 로그인 바로가기를 누르지 않음", async () => {
  const clicks = [];
  const { document, navigations } = await load("login198_real.html", "https://www.best.or.kr/fmcs/198", {
    scripts: BEST, storage: { settings: { autoSsoClick: true } }, before: clickSpy("a.btn_tlog", clicks), wait: 2000
  });
  assert.deepEqual(clicks, []);
  assert.deepEqual(navigations, []);
  assert.match(document.querySelector("#bgf-bar strong").textContent, /로그인/);
});

test("예전 버전이 남긴 로그인 후 복귀 기록이 있어도 이동하지 않음(사이트가 스스로 /fmcs/1 로 보냄)", async () => {
  const { navigations } = await load("home_real_in.html", "https://www.best.or.kr/fmcs/304", {
    scripts: BEST, storage: { flow: { intent: "login", returnTo: "https://www.best.or.kr/fmcs/541", ts: Date.now() } }
  });
  assert.deepEqual(navigations, []);
});

// ---------------- 원래 화면 토글 ----------------

test("'원래 화면' 버튼 = html.bgf-off 토글", async () => {
  const { document } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const toggle = barButton(document, "원래 화면");
  toggle.click();
  assert.ok(off(document));
  assert.equal(toggle.textContent, "정리된 화면");
  toggle.click();
  assert.ok(!off(document));
});

test("설정에서 화면 정리를 끄면 처음부터 원래 화면, 팝업에서 켜면 즉시 반영", async () => {
  const { window, document } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/1", {
    scripts: BEST, storage: { settings: { cleanup: false } }
  });
  assert.ok(off(document));
  await window.browser.storage.local.set({ settings: { cleanup: true } });
  assert.ok(!off(document));
});

// ---------------- 통합 로그인: 자동 입력 ----------------

test("SSO: 저장된 아이디·비밀번호 자동 입력, 기본값은 로그인 버튼 누르지 않음", async () => {
  const clicks = [];
  const { document } = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", {
    scripts: SSO, storage: CREDS, before: clickSpy("#loginBtn", clicks)
  });
  assert.equal(document.getElementById("userId").value, "gymuser");
  assert.equal(document.getElementById("userPw").value, "s3cret!");
  assert.deepEqual(clicks, []);
  assert.ok(document.getElementById("bgf-bar"));
  assert.ok(document.documentElement.classList.contains("bgf-ready"), "자동 입력 후 로딩 화면 걷힘");
});

test("SSO(실제 구조): #login_id·#login_pwd 에 입력", async () => {
  const { document } = await load("sso_real.html", "https://sso.bucheon.go.kr/sso/usr/bucheon/login/view", { scripts: SSO, storage: CREDS });
  assert.equal(document.getElementById("login_id").value, "gymuser");
  assert.equal(document.getElementById("login_pwd").value, "s3cret!");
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

// ---------------- 일일이용신청: 센터·종목 고정 + 조회 ----------------

// 실제 사이트 동작 흉내: 센터 클릭 → li.on + 종목 목록, 종목 클릭 → li.on, 조회 → 시간표 채움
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
      d.getElementById("timeList").innerHTML = '<tr><td><input type="radio" name="time" id="t2"></td><td>2부</td></tr>';
    } else if (a.id === "reservationBtn") {
      calls.push("RESERVE"); // 절대 눌리면 안 됨
    }
  }, true);
};

test("예약 화면(실제 구조): 센터·종목을 골라 조회하고 html.bgf-preset-ok(선택 상자 숨김)", async () => {
  const calls = [];
  const { document, store } = await load("reserve_real.html", "https://www.best.or.kr/fmcs/541", {
    scripts: BEST, before: realSite(calls), wait: 3500
  });
  assert.deepEqual(calls, ["center:소사국민체육센터", "event:헬스프로그램", "search"]);
  assert.ok(document.getElementById("BCS01").parentElement.classList.contains("on"));
  assert.ok(document.getElementById("t2"), "조회 결과");
  assert.ok(document.documentElement.classList.contains("bgf-preset-ok"));
  assert.match(document.querySelector("#bgf-bar strong").textContent, /소사국민체육센터 · 헬스프로그램/);
  assert.ok(barButton(document, "로그인"), "로그아웃 상태면 바에 로그인 버튼");
  assert.ok(document.documentElement.classList.contains("bgf-ready"));
  const ready = store.debugLog.find((e) => e.type === "ready");
  assert.equal(ready.data.why, "preset");
  assert.ok(store.debugLog.findIndex((e) => e.type === "preset") < store.debugLog.findIndex((e) => e.type === "ready"), "조회 뒤에 걷힘");
});

test("예약 화면(select 구조): 선택 상자 값을 바꾸고 조회", async () => {
  const clicks = [];
  const { document } = await load("reserve.html", "https://www.best.or.kr/fmcs/541", {
    scripts: BEST, before: clickSpy("#btnSearch", clicks), wait: 2500
  });
  assert.equal(document.getElementById("sel_center").value, "BCS01");
  assert.equal(document.getElementById("sel_event").value, "HL");
  assert.deepEqual(clicks, ["#btnSearch"]);
});

test("예약 화면: 30초 안에 다시 열리면(조회가 새로고침하는 경우) 조회를 반복하지 않음", async () => {
  const clicks = [];
  const { document } = await load("reserve.html", "https://www.best.or.kr/fmcs/541", {
    scripts: BEST,
    sessionStorage: { "bgf-auto-query": String(Date.now()) },
    before: (w) => {
      w.document.getElementById("sel_center").value = "BCS01";
      w.document.getElementById("sel_event").value = "HL";
      clickSpy("#btnSearch", clicks)(w);
    }
  });
  assert.equal(document.getElementById("sel_center").value, "BCS01");
  assert.deepEqual(clicks, []);
  assert.ok(document.documentElement.classList.contains("bgf-preset-ok"));
});

test("예약 화면: 센터를 못 찾으면 안내만, 선택 상자는 그대로(preset-ok 없음)", async () => {
  const { document } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/541", { scripts: BEST, wait: 5000 });
  assert.ok(!document.documentElement.classList.contains("bgf-preset-ok"));
  assert.match(document.querySelector(".bgf-toast").textContent, /소사국민체육센터/);
  assert.ok(document.documentElement.classList.contains("bgf-ready"), "실패해도 로딩 화면은 걷힘");
});

// ---------------- 진단 ----------------

test("진단: 리포트 버튼 → 페이지 진단 + 기록, 비밀번호는 넣지 않음", async () => {
  const { window, document } = await load("sso.html", "https://sso.bucheon.go.kr/sso/usr/login", { scripts: SSO, storage: CREDS });
  barButton(document, "리포트").click();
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

test("진단: 홈 리포트에 CSS 가 노리는 요소(메뉴 버튼·로그인 링크·일일입장)가 있는지 들어감", async () => {
  const { window } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  const r = await window.BGF.buildReport();
  const s = r.page.css.selectors;
  assert.equal(s.menuButton.count, 1);
  assert.equal(s.menuOpen.count, 0);
  assert.equal(s.loginLink.count, 1);
  assert.equal(s.dailyLink.count, 1, "본문 일일입장(1회)만 — 메뉴·헤더 링크 제외");
  assert.ok(s.dailyLink.first.html.includes("일일입장(1회)"));
  assert.equal(r.page.css.off, false);
});

test("진단: 예약 화면 리포트에 목록·선택 상자·조회 버튼 상태", async () => {
  const { window } = await load("reserve_real.html", "https://www.best.or.kr/fmcs/541", { scripts: BEST, before: realSite([]), wait: 3500 });
  const r = await window.BGF.buildReport();
  assert.equal(r.page.css.selectors.list.count, 1);
  assert.equal(r.page.css.selectors.query.count, 1);
  assert.equal(r.page.css.presetOk, true);
  assert.deepEqual([...r.page.reserve.selected], ["소사국민체육센터", "헬스프로그램"]);
  assert.equal(r.page.reserve.timeRadios, 1);
});

test("진단: 터치/클릭이 어느 요소로 갔는지 기록", async () => {
  const { window, document, store } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  document.querySelector(".mobile_menu").dispatchEvent(new window.MouseEvent("click", { bubbles: true, clientX: 10, clientY: 20 }));
  await settle(window, 400);
  const taps = store.debugLog.filter((e) => e.type === "tap");
  assert.ok(taps.some((e) => e.data.phase === "capture" && /button\.mobile_menu/.test(e.data.target)), JSON.stringify(taps));
  assert.ok(store.debugLog.some((e) => e.type === "page"));
});
