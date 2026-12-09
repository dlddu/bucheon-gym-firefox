"use strict";
/* JS 동작(jsdom): 자동 입력, 예약 화면 센터·종목 고정 + 조회, "원래 화면" 토글, 진단 기록·리포트.
 * 화면 정리(CSS)는 test/browser.test.js 에서 진짜 브라우저로 검사한다. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, settle, closeAll } = require("./helpers");

test.after(closeAll);

const BEST = ["extension/src/content/common.js", "extension/src/content/best.js"];
const SSO = ["extension/src/content/common.js", "extension/src/content/sso.js"];
const PG = ["extension/src/content/common.js", "extension/src/content/pg.js"];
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

// ---------------- 결제 화면(예약신청 뒤 같은 주소) ----------------

const PAY_URL = "https://www.best.or.kr/fmcs/541";
const payClicks = (bucket) => (w) => w.document.addEventListener("click", (e) => {
  const a = e.target.closest("a, input");
  if (a) bucket.push(a.id || a.className || a.tagName);
}, true);

// pay_real.html = 2026-12-08 실기기 리포트 구조. data-t 는 테스트용 표시
const T = (name) => `[data-t="${name}"]`;
const hiddenBy = (document) => (sel) => document.querySelector(sel).closest("[data-bgf-hide]") !== null;
const AGREE = 'input[name="agree_refund"]';

test("결제 화면: 센터·종목 자동 선택을 하지 않고(안내 없음), 결제 화면으로 정리 + 로딩 화면 바로 걷힘", async () => {
  const clicks = [];
  const { document, store, navigations } = await load("pay_real.html", PAY_URL, { scripts: BEST, before: payClicks(clicks), wait: 600 });
  const html = document.documentElement;
  assert.ok(html.classList.contains("bgf-pay"));
  assert.ok(!html.classList.contains("bgf-preset-ok"));
  assert.equal(document.querySelector(".bgf-toast"), null, "'소사국민체육센터 항목을 찾지 못해' 안내 없음");
  assert.ok(!store.debugLog.some((e) => e.type === "preset"), "센터·종목 선택 시도 안 함");
  assert.equal(store.debugLog.find((e) => e.type === "ready").data.why, "pay");
  assert.deepEqual(navigations, [], "이동·새로고침 없음(예약 취소 방지)");
  assert.ok(!clicks.includes("apply_payment"), "결제하기는 누르지 않음");
  assert.ok(!clicks.some((c) => /color02|process_gov_discount/.test(c)), "취소·행정감면도 누르지 않음");
});

test("결제 화면(실제 구조): 요금정보·동의 체크·취소/결제하기만 남김 — form#fdpay 안의 결제정보도 숨김", async () => {
  const { document, store } = await load("pay_real.html", PAY_URL, { scripts: BEST, wait: 600 });
  const hide = hiddenBy(document);
  for (const s of ["#jump_menu", T("header"), T("visual"), T("footer"), T("banner"), T("discount"), ".process_gov_discount",
    T("payinfo-title"), T("payinfo"), "#mobile_tel", T("note"), T("terms-title"), T("terms"), T("agree-note")]) {
    assert.ok(hide(s), `${s} 숨김`);
  }
  for (const s of [T("price"), T("agree-label"), AGREE, "#apply_payment", ".b_btn.color02"]) assert.ok(!hide(s), `${s} 남김`);
  assert.ok(!document.getElementById("fdpay").hasAttribute("data-bgf-hide"), "form 자체엔 안 붙임(결제창이 그 안에 생길 수 있음)");
  assert.ok(!document.getElementById("pg_layer").hasAttribute("data-bgf-hide"), "처음에 숨어 있던 결제창 레이어는 건드리지 않음");
  assert.equal(document.querySelector("[data-bgf-pay-root]").tagName, "ARTICLE");
  assert.equal(document.querySelector("[data-bgf-pay-btn]").id, "apply_payment");
  assert.ok(document.querySelector("[data-bgf-pay-row]").matches(".btn_wrap.two"), "취소|결제하기 줄은 span 이 아니라 div.btn_wrap");
  assert.equal(document.querySelector("[data-bgf-agree]").tagName, "LABEL");
  assert.equal(store.debugLog.find((e) => e.type === "pay-page").data.payInfoKept, null);
});

test("결제 화면(실제 구조): 휴대전화가 비어 있으면 결제정보는 남김(직접 입력해야 하므로), 할인정보는 숨김", async () => {
  const { document, store } = await load("pay_real.html", PAY_URL, {
    scripts: BEST, wait: 600, before: (w) => { w.document.getElementById("mobile_tel").setAttribute("value", ""); }
  });
  const hide = hiddenBy(document);
  assert.ok(!hide(T("payinfo")) && !hide("#mobile_tel"), "결제정보 남김");
  assert.ok(hide(T("discount")), "할인정보는 그대로 숨김");
  assert.equal(store.debugLog.find((e) => e.type === "pay-page").data.payInfoKept, "empty:mobile_tel");
});

test("결제 화면: 이용약관 동의 자동 체크(설정으로 끌 수 있음)", async () => {
  const on = await load("pay_real.html", PAY_URL, { scripts: BEST, wait: 600 });
  assert.equal(on.document.querySelector(AGREE).checked, true);
  assert.equal(on.store.debugLog.find((e) => e.type === "pay-page").data.agreed, "checked");
  const off = await load("pay_real.html", PAY_URL, { scripts: BEST, storage: { settings: { autoAgree: false } }, wait: 600 });
  assert.equal(off.document.querySelector(AGREE).checked, false);
  assert.equal(off.store.debugLog.find((e) => e.type === "pay-page").data.agreed, "off");
});

test("결제 화면: 아래 바에 10분 남은 시간, 2분 이하면 빨간 바", async () => {
  const { window, document } = await load("pay_real.html", PAY_URL, { scripts: BEST, wait: 600 });
  const bar = document.getElementById("bgf-bar");
  assert.match(bar.querySelector("strong").textContent, /^결제 남은 시간 (10:00|9:5\d)$/);
  assert.ok(!bar.classList.contains("bgf-warn"));
  assert.ok(!barButton(document, "로그인"), "결제 화면엔 이동 버튼 없음");
  // 8분 59초가 지난 것처럼
  const now = Date.now;
  window.Date.now = () => now() + 8 * 60 * 1000 + 59 * 1000;
  await settle(window, 1100);
  assert.match(bar.querySelector("strong").textContent, /^결제 남은 시간 [01]:\d\d$/);
  assert.ok(bar.classList.contains("bgf-warn"));
  window.Date.now = () => now() + 11 * 60 * 1000;
  await settle(window, 1100);
  assert.match(bar.querySelector("strong").textContent, /초과/);
});

// pay_variant.html = 실제 화면을 보기 전의 추정 모형. 구조가 달라도(글자로 찾으므로) 동작하는지 확인용
test("결제 화면(구조 변형): 본문 전체가 form, label for 로 연결된 체크박스, 안내가 체크박스와 같은 상자 안", async () => {
  const { document } = await load("pay_variant.html", PAY_URL, { scripts: BEST, wait: 600 });
  const hide = hiddenBy(document);
  for (const s of ["#header", ".sub_visual", ".location", "#footer", ".text_box03", "#discountTable", ".process_gov_discount", ".scroll_txt",
    "#payTable", ".note", ".text_box04", ".agree p"]) {
    assert.ok(hide(s), `${s} 숨김`);
  }
  for (const s of ["#priceTable", "#agree01", 'label[for="agree01"]', "#payBtn", ".b_btn.color02"]) assert.ok(!hide(s), `${s} 남김`);
  assert.ok([...document.querySelectorAll("h5")].every((h) => h.closest("[data-bgf-hide]")), "결제정보·약관동의 제목 숨김");
  assert.equal(document.getElementById("agree01").checked, true);
  assert.equal(document.querySelector("[data-bgf-pay-root]").tagName, "FORM");
  assert.ok(document.querySelector("[data-bgf-pay-row]").contains(document.querySelector(".b_btn.color02")));
});

test("결제 화면(구조 변형): 약관 글 상자가 동의 체크와 같은 덩어리 안", async () => {
  const { document } = await load("pay_variant.html", PAY_URL, {
    scripts: BEST, wait: 600,
    before: (w) => {
      const d = w.document;
      const wrap = d.createElement("div");
      const terms = d.querySelector(".text_box04");
      terms.replaceWith(wrap);
      wrap.append(terms, d.querySelector(".agree"));
    }
  });
  const hide = hiddenBy(document);
  assert.ok(hide(".text_box04") && hide("#payTable"), "약관 글·결제정보 숨김");
  assert.ok(!hide("#agree01") && !hide('label[for="agree01"]'), "동의 체크 남김");
});

test("결제 화면(구조 변형): form 없이 평평한 본문, label 이 체크박스를 감쌈, 결제하기가 <button>", async () => {
  const { document } = await load("pay_variant.html", PAY_URL, {
    scripts: BEST, wait: 600,
    before: (w) => {
      const d = w.document;
      const form = d.querySelector("form");
      form.prepend(d.querySelector(".text_box03"));
      form.replaceWith(...form.childNodes); // 평평하게
      const cb = d.getElementById("agree01");
      const label = d.querySelector('label[for="agree01"]');
      label.removeAttribute("for");
      label.prepend(cb);
      const btn = d.createElement("button");
      btn.type = "button"; btn.id = "payBtn"; btn.textContent = "결제하기";
      d.getElementById("payBtn").replaceWith(btn);
    }
  });
  const hide = hiddenBy(document);
  for (const s of [".text_box03", "#discountTable", ".process_gov_discount", "#header", "#footer", "#payTable", ".text_box04"]) assert.ok(hide(s), `${s} 숨김`);
  for (const s of ["#priceTable", "#agree01", "#payBtn"]) assert.ok(!hide(s), `${s} 남김`);
  assert.equal(document.getElementById("agree01").checked, true);
  assert.equal(document.querySelector("[data-bgf-pay-btn]").tagName, "BUTTON");
  assert.equal(document.querySelector("[data-bgf-agree]").tagName, "LABEL");
});

test("결제 화면 진단: 결제 버튼·동의·숨김 개수와 화면 구조 요약", async () => {
  const { window } = await load("pay_real.html", PAY_URL, { scripts: BEST, wait: 600 });
  const r = await window.BGF.buildReport();
  assert.equal(r.page.css.selectors.payButton.count, 1);
  assert.equal(r.page.css.selectors.agree.count, 1);
  assert.ok(r.page.css.selectors.hidden.count >= 5);
  assert.equal(r.page.pay.agreeChecked, true);
  assert.ok(r.page.outline.some((l) => /a#apply_payment.*결제하기/.test(l)), r.page.outline.join("\n"));
  assert.ok(!r.page.outline.join("\n").includes("010-0000-0000"), "입력값은 넣지 않음");
  const all = JSON.stringify(r);
  assert.ok(!all.includes("홍길동") && !all.includes("MEMBER_NAME"), "본문 인라인 script(회원 이름 등)는 리포트에 넣지 않음");
});

test("처음 보는 예약 화면(달력·결제하기 둘 다 없음): 예전처럼 안내 + 리포트에 구조 요약", async () => {
  const { window } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/541", { scripts: BEST, wait: 6500 });
  const r = await window.BGF.buildReport();
  assert.ok(Array.isArray(r.page.outline) && r.page.outline.length > 3);
  assert.equal(r.page.pay, undefined);
});

// ---------------- 카드 결제창(pg.firstpay.co.kr) ----------------

const PG_URL = "https://pg.firstpay.co.kr/jsp/crdt/m/terms.jsp?token=SECRET-QUERY";

test("결제창: 아래 바(리포트)만 붙이고 아무것도 누르거나 바꾸지 않음", async () => {
  const clicks = [];
  const { document, navigations } = await load("pg_terms.html", PG_URL, {
    scripts: PG, wait: 300,
    before: (w) => w.document.addEventListener("click", (e) => { if (e.isTrusted === false && !e.target.closest(".bgf-ui")) clicks.push(e.target.id || e.target.className); }, true)
  });
  assert.ok(barButton(document, "리포트"), "리포트 버튼");
  assert.deepEqual(clicks, [], "자동 클릭 없음");
  assert.deepEqual(navigations, []);
  assert.ok([...document.querySelectorAll('input[type="checkbox"]')].every((c) => !c.checked), "동의 체크 안 건드림");
});

test("결제창 리포트: 체크박스·버튼·구조 요약은 넣고, 입력값·쿼리·긴 숫자·이메일·탭 기록은 넣지 않음", async () => {
  const { window, document, store } = await load("pg_terms.html", PG_URL, { scripts: PG, wait: 300 });
  document.getElementById("agree1").click(); // 사람이 누른 것처럼
  const r = await window.BGF.buildReport();
  assert.equal(r.url, "https://pg.firstpay.co.kr/jsp/crdt/m/terms.jsp");
  assert.equal(r.page.pg.path, "/jsp/crdt/m/terms.jsp");
  assert.equal(JSON.stringify(r.page.pg.checkboxes.map((c) => c.label)), JSON.stringify(["전체동의", "동의", "동의", "동의"]));
  assert.equal(r.page.pg.checkboxes[1].checked, true);
  assert.ok(r.page.pg.clickables.includes("a — 다음") && r.page.pg.clickables.includes("a — 취소"), JSON.stringify(r.page.pg.clickables));
  assert.ok(r.page.outline.some((l) => /span\.fr\.bold\.top_info_txt2 — 1,300 원/.test(l)), "금액은 그대로");
  const all = JSON.stringify(r);
  for (const secret of ["9411222233334444", "SECRET-MXID", "SECRET-QUERY", "1234-5678", "01012345678", "buyer@example.com"]) {
    assert.ok(!all.includes(secret), `리포트에 ${secret} 없음`);
  }
  assert.ok(all.includes("010-####-####") && all.includes("***@***"), "긴 숫자·이메일은 가려서");
  assert.ok(!store.debugLog.some((e) => e.type === "tap"), "결제창에선 탭 기록 안 남김");
  assert.ok(store.debugLog.some((e) => e.type === "pg-page"));
});

// 카드 선택 화면(start.jsp). jsdom 은 인라인 onclick 을 안 돌리므로 사이트의 insControl 을 흉내 내 붙인다
const START_URL = "https://pg.firstpay.co.kr/jsp/crdt/m/start.jsp";
const fakeInsControl = (clicks) => (w) => {
  const d = w.document;
  d.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (a && !a.closest(".bgf-ui")) { e.preventDefault(); clicks.push(B_label(a)); }
    const opt = e.target.closest("#card_list .card_btn2");
    if (opt) { d.getElementById("card_selected").textContent = opt.textContent.trim(); clicks.push("card:" + opt.id); }
  }, true);
};
const B_label = (a) => a.closest("li") && a.closest("li").id || a.textContent.trim();

test("카드 선택 화면: 설정한 카드(기본 삼성)를 골라 두고, 고른 카드·다음만 남김. 다음·취소는 안 누름", async () => {
  const clicks = [];
  const { document, store, navigations } = await load("pg_start.html", START_URL, { scripts: PG, before: fakeInsControl(clicks), wait: 600 });
  assert.equal(document.getElementById("card_selected").textContent, "삼성");
  assert.deepEqual([...clicks], ["card:ssCard"], "카드 목록의 삼성만 누름");
  assert.deepEqual(navigations, []);
  const html = document.documentElement;
  assert.ok(html.classList.contains("bgf-pg-start") && html.classList.contains("bgf-ready"));
  const hide = (sel) => document.querySelector(sel).closest("[data-bgf-hide]") !== null;
  for (const s of ["#title_wrap", "#top_info", "#content_wrap", "#inst_wrap", "#app_card_wrap", "#cancel", "#copy_wrap"]) assert.ok(hide(s), `${s} 숨김`);
  for (const s of ["#select_card_wrap", "#card_selected", "#next a"]) assert.ok(!hide(s), `${s} 남김`);
  assert.ok(!hide("#keypad_layer") && !hide("#cert_show"), "처음에 숨어 있던 키패드·인증 창은 표시 안 붙임(나중에 뜨면 보임)");
  assert.ok(document.querySelector("#next a").hasAttribute("data-bgf-next"));
  assert.ok(document.getElementById("select_card_wrap").hasAttribute("data-bgf-card"));
  const t = store.debugLog.find((e) => e.type === "pg-start").data;
  assert.equal(t.card, "selected");
  assert.equal(t.root, "div#base_wrap");
});

test("카드 선택 화면: 카드 설정을 비우면 안 고르고 화면도 그대로, 이미 골라져 있으면 다시 안 누름", async () => {
  const c1 = [];
  const off = await load("pg_start.html", START_URL, { scripts: PG, before: fakeInsControl(c1), storage: { settings: { pgCard: "" } }, wait: 600 });
  assert.equal(off.document.getElementById("card_selected").textContent, "신용카드 선택");
  assert.equal(c1.length, 0);
  assert.ok(!off.document.documentElement.classList.contains("bgf-pg-start"), "카드가 안 골라졌으면 정리 안 함");
  assert.equal(off.document.querySelectorAll("[data-bgf-hide]").length, 0);
  assert.ok(off.document.documentElement.classList.contains("bgf-ready"));

  const c2 = [];
  const already = await load("pg_start.html", START_URL, {
    scripts: PG, wait: 600,
    before: (w) => { fakeInsControl(c2)(w); w.document.getElementById("card_selected").textContent = "삼성"; }
  });
  assert.equal(c2.length, 0);
  assert.equal(already.store.debugLog.find((e) => e.type === "pg-start").data.card, "already");
  assert.ok(already.document.documentElement.classList.contains("bgf-pg-start"));
});

test("카드 선택 화면: 목록에 없는 카드면 안 고르고 화면 그대로(직접 고르게)", async () => {
  const c = [];
  const { document, store } = await load("pg_start.html", START_URL, { scripts: PG, before: fakeInsControl(c), storage: { settings: { pgCard: "롯데" } }, wait: 600 });
  assert.equal(store.debugLog.find((e) => e.type === "pg-start").data.card, "no-option");
  assert.ok(!document.documentElement.classList.contains("bgf-pg-start"));
  assert.equal(c.length, 0);
});

test("결제창 리포트: 숨은 입력칸은 줄마다가 아니라 개수만(구조가 잘리지 않게)", async () => {
  const { window } = await load("pg_start.html", START_URL, { scripts: PG, before: fakeInsControl([]), wait: 600 });
  const r = await window.BGF.buildReport();
  assert.ok(!r.page.outline.some((l) => /input \{type=hidden/.test(l)), r.page.outline.join("\n"));
  assert.ok(r.page.outline.some((l) => /\(숨은 입력칸 3개\)/.test(l)));
  assert.ok(r.page.outline.some((l) => /^ +a \{href=#\} — 취소$/.test(l)) && !r.page.outline.includes("…(생략)"), "뒤쪽(취소/다음)까지 찍힘");
  assert.equal(r.page.pg.start.cardSelected, "삼성");
  assert.ok(!JSON.stringify(r).includes("SECRET-MXID"));
});

test("결제창 리포트: 카드사 인증 창(iframe)이 어느 주소로 열렸는지 — form 의 action·target, iframe 이름·보임(쿼리 제외)", async () => {
  const { window } = await load("pg_start.html", START_URL, {
    scripts: PG, wait: 600,
    before: (w) => {
      fakeInsControl([])(w);
      const d = w.document;
      // 다음을 누른 뒤처럼: 사이트가 카드사 인증 form 을 CERT_SHOW_FRAME 으로 보내고 그 창을 보인다
      const f = d.querySelector('form[name="xansimform"]');
      f.setAttribute("action", "https://card.example.test/auth/start.do?token=SECRET-Q");
      f.setAttribute("target", "CERT_SHOW_FRAME");
      d.getElementById("cert_show").style.display = "block";
      d.getElementById("base_wrap").style.display = "none";
    }
  });
  const r = await window.BGF.buildReport();
  const form = r.page.pg.forms.find((x) => x.form === "xansimform");
  assert.equal(JSON.stringify(form), JSON.stringify({ form: "xansimform", action: "https://card.example.test/auth/start.do", target: "CERT_SHOW_FRAME", method: "post" }));
  const frame = r.page.pg.frames.find((x) => x.name === "CERT_SHOW_FRAME");
  assert.equal(frame.shown, true);
  assert.ok(!JSON.stringify(r).includes("SECRET-Q"), "쿼리(토큰) 없음");
});

test("예약 화면 리포트: 시간표·상품선택 영역(#reservationSection) 구조 요약", async () => {
  const { window } = await load("reserve_real.html", "https://www.best.or.kr/fmcs/541", { scripts: BEST, wait: 300 });
  const r = await window.BGF.buildReport();
  assert.ok(r.page.reserveOutline.some((l) => /p\.tt — 상품선택/.test(l)), JSON.stringify(r.page.reserveOutline));
  assert.ok(r.page.reserveOutline.some((l) => /input#item0 \{type=radio name=item_detail\}/.test(l)));
  assert.equal(r.page.outline, undefined);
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
  assert.equal(r.page.reserve.timeRadios, 2, "시간 1 + 상품 1 (실기기 리포트도 시간 3 + 상품 1 = 4)");
});

test("진단: 터치/클릭이 어느 요소로 갔는지 기록", async () => {
  const { window, document, store } = await load("home_real_out.html", "https://www.best.or.kr/fmcs/1", { scripts: BEST });
  document.querySelector(".mobile_menu").dispatchEvent(new window.MouseEvent("click", { bubbles: true, clientX: 10, clientY: 20 }));
  await settle(window, 400);
  const taps = store.debugLog.filter((e) => e.type === "tap");
  assert.ok(taps.some((e) => e.data.phase === "capture" && /button\.mobile_menu/.test(e.data.target)), JSON.stringify(taps));
  assert.ok(store.debugLog.some((e) => e.type === "page"));
});
