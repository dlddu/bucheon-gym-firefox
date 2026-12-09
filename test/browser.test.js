"use strict";
/* 화면 정리 CSS(home·login·reserve·sso.css)를 진짜 브라우저 엔진(헤드리스 Chrome)에서 검사한다.
 * jsdom 은 레이아웃·:has·position:fixed 를 계산하지 못하므로 여기서:
 *  - 가운데 버튼이 화면 가운데에 있는지(조상의 transform 때문에 엉뚱한 곳에 가지 않는지)
 *  - 가운데를 누르면 그 버튼이 실제로 눌리고(elementFromPoint) 페이지가 이동하는지
 *  - 나머지는 안 보이는지, html.bgf-off 면 원래 화면인지
 * 실행: npm run test:browser  (playwright-core + 설치된 Chrome. Chrome 이 없으면 건너뜀. CI 에서도 돈다) */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const css = (...names) => names.map((n) => read(`extension/src/content/${n}.css`)).join("\n");

let playwright = null;
for (const p of ["playwright-core", "playwright", "/opt/npm-tools/node_modules/playwright"]) {
  try { playwright = require(p); break; } catch (_) { /* 다음 후보 */ }
}
const CHROME = process.env.CHROME_PATH || ["/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
const skip = !playwright ? "playwright 없음" : !CHROME ? "Chrome 없음" : false;

const W = 412, H = 915; // 갤럭시 폰 크기
let browser;
test.before(async () => {
  if (skip) return;
  browser = await playwright.chromium.launch({ executablePath: CHROME });
});
test.after(async () => { if (browser) await browser.close(); });

/** 사이트 주소를 fixture 로 응답하고, 확장처럼 CSS 를 넣은 페이지를 연다 */
async function open(url, { styles, width = W } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const routes = {
    "/fmcs/1": "home_real_out.html", "/fmcs/198": "login198_real.html", "/fmcs/541": "reserve_real.html",
    "/sso/usr/bucheon/login/view": "sso_real.html", "/jsp/crdt/m/terms.jsp": "pg_terms.html", "/jsp/crdt/m/start.jsp": "pg_start.html", "/jsp/crdt/m/xansimstart.jsp": "pg_xansimstart.html",
    "/VbV/mobile/MBITFX201.htm": "card_samsung.html"
  };
  const visited = [];
  await ctx.route(/^https:\/\/(www\.best\.or\.kr|sso\.bucheon\.go\.kr|pg\.firstpay\.co\.kr|vbv\.samsungcard\.co\.kr)\//, (route) => {
    const u = new URL(route.request().url());
    if (route.request().resourceType() === "document") visited.push(u.pathname);
    const fixture = ctx._fixtures && ctx._fixtures[u.pathname] || routes[u.pathname];
    if (fixture) return route.fulfill({ contentType: "text/html; charset=utf-8", body: read(`test/fixtures/${fixture}`) });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><title>${u.pathname}</title><p>${u.pathname}</p>` });
  });
  // content script 의 css 처럼 문서가 만들어질 때 넣는다(페이지가 바뀌어도 매번)
  await ctx.addInitScript(({ text }) => {
    const add = () => {
      if (document.getElementById("bgf-test-css")) return;
      const s = document.createElement("style");
      s.id = "bgf-test-css";
      s.textContent = text;
      (document.head || document.documentElement).appendChild(s);
    };
    if (document.documentElement) add();
    document.addEventListener("DOMContentLoaded", add);
  }, { text: styles });
  const page = await ctx.newPage();
  page.visited = visited;
  page.ctx = ctx;
  await page.goto(url);
  return page;
}
const fixtureAt = (page, p, file) => { page.ctx._fixtures = Object.assign(page.ctx._fixtures || {}, { [p]: file }); };

/** 선택자 첫 요소의 위치·가운데를 눌렀을 때 맞는 요소·::after 글자·보임 여부 */
function probe(page, sel) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return {
      cx, cy, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top,
      hit: !!top && (top === el || el.contains(top)),
      after: getComputedStyle(el, "::after").content,
      visibility: getComputedStyle(el).visibility,
      display: getComputedStyle(el).display
    };
  }, sel);
}
/** 사람처럼 화면이 그려진 뒤에 누른다(로드 직후 수십 ms 안에 누르면 헤드리스 Chrome 이 아직 이전 배치로 hit-test 함) */
async function tap(page, x, y) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(350); // 앞 탭과 더블탭으로 묶이지 않게
  await page.touchscreen.tap(x, y);
}
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;
const centered = (p) => near(p.cx, W / 2) && near(p.cy, H / 2);

/** content script(JS)를 CSS 가 적용된 진짜 페이지에서 실행. browser API 는 흉내 */
async function runContent(page, files, storage = {}, waitMs = 1500) {
  await page.evaluate((storage) => {
    const store = JSON.parse(JSON.stringify(storage));
    const listeners = [];
    window.browser = {
      storage: {
        local: {
          async get(keys) {
            const ks = keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const k of ks) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
            return out;
          },
          async set(obj) {
            const changes = {};
            for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: store[k], newValue: v }; store[k] = v; }
            listeners.forEach((l) => l(JSON.parse(JSON.stringify(changes)), "local"));
          },
          async remove(k) { delete store[k]; }
        },
        onChanged: { addListener: (fn) => listeners.push(fn) }
      },
      runtime: { getManifest: () => ({ version: "test" }), onMessage: { addListener() {} } }
    };
  }, storage);
  for (const f of files) await page.addScriptTag({ content: read(`extension/src/content/${f}.js`) });
  await page.waitForTimeout(waitMs);
}

const HOME = css("base", "home");
const DAILY = 'a[style*="5365de"]';

test("홈(로그아웃): 메뉴 버튼만 가운데 '로그인 1', 나머지는 안 보임", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME });
  const p = await probe(page, ".mobile_menu");
  assert.ok(centered(p), JSON.stringify(p));
  assert.ok(p.hit, "가운데를 누르면 메뉴 버튼이 눌림");
  assert.equal(p.after, '"로그인 1"');
  assert.ok(p.w > 200 && p.h >= 100, "크게");
  for (const s of [DAILY, "#topmenu_id_509", "#footer", "h1 a"]) {
    assert.equal((await probe(page, s)).visibility, "hidden", `${s} 안 보임`);
  }
  await page.ctx.close();
});

test("홈(로그아웃): 로그인 1 → 메뉴 열림: 오른쪽 위 '← 뒤로가기' + 가운데 '로그인 2'(패널 transform 무시) → 누르면 로그인 페이지", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME });
  await tap(page, W / 2, H / 2);
  await page.waitForFunction(() => document.querySelector(".mobile_menu").classList.contains("close"));

  const back = await probe(page, ".mobile_menu");
  assert.equal(back.after, '"← 뒤로가기"');
  assert.ok(back.top >= 0 && back.top < 20 && near(back.right, W - 8), JSON.stringify(back));
  assert.ok(back.hit);

  const login2 = await probe(page, "#process_login");
  assert.ok(centered(login2), "로그인 2가 화면 가운데(패널 기준 아님): " + JSON.stringify(login2));
  assert.ok(login2.hit, "가운데를 누르면 로그인 링크가 눌림");
  assert.equal(login2.after, '"로그인 2"');
  assert.equal((await probe(page, "#topmenu_id_526")).visibility, "hidden", "메뉴의 다른 로그인 경로는 안 보임");

  await Promise.all([page.waitForURL("**/fmcs/198"), tap(page, W / 2, H / 2)]);
  assert.deepEqual(page.visited, ["/fmcs/1", "/fmcs/198"]);
  await page.ctx.close();
});

test("홈(로그아웃): 뒤로가기를 누르면 메뉴가 닫히고 다시 로그인 1", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME });
  await tap(page, W / 2, H / 2);
  await page.waitForFunction(() => document.querySelector(".mobile_menu").classList.contains("close"));
  const back = await probe(page, ".mobile_menu");
  await tap(page, back.cx, back.cy);
  await page.waitForFunction(() => !document.querySelector(".mobile_menu").classList.contains("close"));
  const p = await probe(page, ".mobile_menu");
  assert.ok(centered(p) && p.after === '"로그인 1"', JSON.stringify(p));
  assert.equal((await probe(page, "#process_login")).after, "none");
  await page.ctx.close();
});

test("홈(로그인): 본문 일일입장(1회)만 가운데 '예약'(swiper transform 무시) → 누르면 예약 화면", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME });
  fixtureAt(page, "/fmcs/1", "home_real_in.html");
  await page.reload();
  const p = await probe(page, DAILY);
  assert.ok(centered(p), JSON.stringify(p));
  assert.ok(p.hit);
  assert.equal(p.after, '"예약"');
  for (const s of [".mobile_menu", "#topmenu_id_509", 'a[href="/fmcs/271"]']) {
    const q = await probe(page, s);
    assert.ok(q.visibility === "hidden" && !centered(q), `${s} 안 보임`);
  }
  await Promise.all([page.waitForURL("**/fmcs/541"), tap(page, W / 2, H / 2)]);
  await page.ctx.close();
});

test("홈: html.bgf-off(원래 화면)면 아무것도 바꾸지 않음", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME });
  await page.evaluate(() => document.documentElement.classList.add("bgf-off"));
  const p = await probe(page, ".mobile_menu");
  assert.equal(p.w, 40);
  assert.equal(p.visibility, "visible");
  assert.equal((await probe(page, DAILY)).visibility, "visible");
  await page.ctx.close();
});

test("홈: 넓은 화면(PC 레이아웃)에서는 적용 안 함", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME, width: 1200 });
  assert.equal((await probe(page, ".mobile_menu")).w, 40);
  await page.ctx.close();
});

test("로그인 페이지: 통합 로그인 카드만 화면 가운데, 바로가기를 누르면 이동(자동 클릭 없음)", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/198", { styles: css("base", "login") });
  const card = await probe(page, "fieldset");
  assert.ok(near(card.cx, W / 2) && near(card.cy, H / 2 - 24), JSON.stringify(card));
  assert.equal(card.visibility, "visible");
  const btn = await probe(page, "a.btn_tlog");
  assert.ok(btn.hit && btn.visibility === "visible", JSON.stringify(btn));
  for (const s of ["#footer", "h3", ".mobile_menu", 'a[href="#sec01"]']) assert.equal((await probe(page, s)).visibility, "hidden", s);
  assert.deepEqual(page.visited, ["/fmcs/198"], "열기만 해서는 이동하지 않음");
  await Promise.all([page.waitForURL("**/sso/login"), tap(page, btn.cx, btn.cy)]);
  await page.ctx.close();
});

test("통합 로그인: 폼만 가운데, 입력칸·로그인 버튼을 누를 수 있음", { skip }, async () => {
  const page = await open("https://sso.bucheon.go.kr/sso/usr/bucheon/login/view", { styles: css("base", "sso") });
  const form = await probe(page, 'form[name="loginForm"]');
  assert.ok(near(form.cx, W / 2) && near(form.cy, H / 2 - 24), JSON.stringify(form));
  for (const s of ["#login_id", "#login_pwd", 'img[alt="로그인"]']) {
    const q = await probe(page, s);
    assert.ok(q.hit && q.visibility === "visible", `${s}: ${JSON.stringify(q)}`);
  }
  for (const s of [".banner", ".footer", ".top img"]) assert.equal((await probe(page, s)).visibility, "hidden", s);
  await page.ctx.close();
});

test("예약 화면: 선택 상자·달력·시간표만, 안내문·취소규정·머리말 숨김(다시 그려져도), preset-ok 면 선택 상자도 숨김", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/541", { styles: css("base", "reserve") });
  const disp = (s) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, s);
  for (const s of ["#resveList", ".drop_box", "table.calendar", "table.time", "#searchBtn", "#BCS01"]) assert.notEqual(await disp(s), "none", `${s} 보임`);
  for (const s of [".text_box04", "#subjectDetail", "#header", "#footer", ".sub_visual", "article > div:not([id]):not([class])"]) {
    assert.equal(await disp(s), "none", `${s} 숨김`);
  }
  // 조회하면 사이트가 취소규정 표를 새 요소로 다시 그린다 → CSS 라 그대로 숨음
  await page.evaluate(() => {
    const fresh = document.createElement("div");
    fresh.id = "subjectDetail";
    fresh.innerHTML = "<table><tr><td>취소규정</td></tr></table>";
    document.getElementById("subjectDetail").replaceWith(fresh);
  });
  assert.equal(await disp("#subjectDetail"), "none");
  const cal = await probe(page, "table.calendar");
  assert.ok(cal.w > 300 && cal.hit, "달력이 화면 폭에 맞고 누를 수 있음: " + JSON.stringify(cal));

  await page.evaluate(() => document.documentElement.classList.add("bgf-preset-ok"));
  assert.equal(await disp(".drop_box"), "none");
  assert.notEqual(await disp("#resveList"), "none");

  await page.evaluate(() => document.documentElement.classList.add("bgf-off"));
  for (const s of [".drop_box", ".text_box04", "#header"]) assert.notEqual(await disp(s), "none", `원래 화면: ${s}`);
  await page.ctx.close();
});

test("예약 화면 상품선택: 상품이 하나이고 골라져 있으면 숨김, 안 골라졌거나 여러 개면 보임, 예약신청은 늘 보임", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/541", { styles: css("base", "reserve") });
  const shown = (s) => page.evaluate((s) => document.querySelector(s).getClientRects().length > 0, s);
  const product = '#reservationSection > .all_day';
  assert.equal(await shown(product), false, "하나 + 골라짐 → 숨김");
  assert.equal(await shown("#reservationBtn"), true, "예약신청 보임");
  const btn = await probe(page, "#reservationBtn");
  assert.ok(btn.hit, "예약신청 누를 수 있음");

  await page.evaluate(() => { document.getElementById("item0").checked = false; });
  assert.equal(await shown(product), true, "안 골라짐 → 보임(직접 고르게)");

  await page.evaluate(() => {
    document.getElementById("item0").checked = true;
    const tr = document.querySelector("#item0").closest("tr");
    const tr2 = tr.cloneNode(true);
    tr2.querySelector("input").id = "item1";
    tr2.querySelector("input").checked = false;
    tr.after(tr2);
  });
  assert.equal(await shown(product), true, "상품 여러 개 → 보임");

  await page.evaluate(() => { document.getElementById("item1").remove(); document.documentElement.classList.add("bgf-off"); });
  assert.equal(await shown(product), true, "원래 화면");
  await page.ctx.close();
});

test("예약 화면 상품선택: 하나뿐인데 아직 안 골라진 순간엔 '불러오는 중…'(깜빡임 대신), 2초 지나도 그대로면 표를 보임", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/541", { styles: css("base", "reserve") });
  const product = "#reservationSection > .all_day";
  const state = () => page.evaluate((s) => {
    const box = document.querySelector(s);
    const td = box.querySelector("td.itemclick");
    return {
      shown: box.getClientRects().length > 0, h: Math.round(box.getBoundingClientRect().height),
      table: getComputedStyle(td).visibility, loading: getComputedStyle(box, "::after").content
    };
  }, product);
  // 사이트가 상품 상자를 새로 그린 직후(아직 안 골라짐)
  await page.evaluate(() => {
    const box = document.querySelector("#reservationSection > .all_day");
    const fresh = box.cloneNode(true);
    fresh.querySelector("#item0").checked = false;
    fresh.querySelector("#item0").removeAttribute("checked");
    box.replaceWith(fresh);
  });
  let st = await state();
  assert.equal(st.shown, true);
  assert.equal(st.table, "hidden", "표는 안 보이고");
  assert.match(st.loading, /불러오는 중/, "불러오는 중… 보임");
  assert.ok(st.h <= 52, "작은 칸만 차지: " + st.h);
  // 사이트가 곧 골라 주면 → 상자째 숨김
  await page.evaluate(() => { document.getElementById("item0").checked = true; });
  assert.equal((await state()).shown, false);

  // 2초가 지나도 안 골라지면 표를 보임(직접 고르게)
  await page.evaluate(() => { document.getElementById("item0").checked = false; });
  await page.waitForTimeout(2300);
  st = await state();
  assert.equal(st.table, "visible", JSON.stringify(st));
  assert.ok(st.h > 80, "표 높이만큼: " + st.h);
  const radio = await probe(page, "#item0");
  assert.ok(radio.hit, "상품을 직접 고를 수 있음");
  await page.ctx.close();
});

test("예약 화면: #resveList 가 없으면(구조 변경) 아무것도 숨기지 않음", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/541", { styles: css("base", "reserve") });
  await page.evaluate(() => document.getElementById("resveList").remove());
  for (const s of ["#header", ".text_box04", "#footer"]) {
    assert.notEqual(await page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, s), "none", s);
  }
  await page.ctx.close();
});

test("바·리포트 같은 확장 UI 는 정리된 화면에서도 보임", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: HOME });
  await page.evaluate(() => {
    const bar = document.createElement("div");
    bar.id = "bgf-bar"; bar.className = "bgf-ui";
    bar.innerHTML = "<strong>부천 헬스 예약</strong><button>원래 화면</button>";
    document.body.appendChild(bar);
  });
  const b = await probe(page, "#bgf-bar button");
  assert.ok(b.hit && b.visibility === "visible", JSON.stringify(b));
  await page.ctx.close();
});

// ---------------- CSS + content script 함께 (v0.2.0 회귀: body 가 visibility:hidden 이라 입력칸을 "안 보임"으로 판단해 자동 입력이 멈춤) ----------------

test("통합 로그인(CSS 적용 상태): 저장된 아이디·비밀번호 자동 입력 + 아래 바", { skip }, async () => {
  const page = await open("https://sso.bucheon.go.kr/sso/usr/bucheon/login/view", { styles: css("loading", "base", "sso") });
  await runContent(page, ["common", "sso"], { credentials: { id: "gymuser", pw: "s3cret!" } });
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("bgf-ready")), "자동 입력 후 로딩 화면 걷힘");
  assert.equal(await page.inputValue("#login_id"), "gymuser");
  assert.equal(await page.inputValue("#login_pwd"), "s3cret!");
  const bar = await probe(page, "#bgf-bar button");
  assert.ok(bar && bar.visibility === "visible" && bar.hit, "바 보임: " + JSON.stringify(bar));
  const form = await probe(page, 'form[name="loginForm"]');
  assert.ok(near(form.cx, W / 2), "폼은 여전히 가운데");
  await page.ctx.close();
});

test("시작·로그인·예약 화면(CSS 적용 상태): 아래 바가 보이고 누를 수 있음", { skip }, async () => {
  for (const p of ["/fmcs/1", "/fmcs/198", "/fmcs/541"]) {
    const name = { "/fmcs/1": "home", "/fmcs/198": "login", "/fmcs/541": "reserve" }[p];
    const page = await open("https://www.best.or.kr" + p, { styles: css("loading", "base", name) });
    await runContent(page, ["common", "best"], { settings: { center: "", event: "" } }, 800);
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("bgf-ready")), `${p} 로딩 화면 걷힘`);
    const bar = await probe(page, "#bgf-bar button:last-of-type");
    assert.ok(bar && bar.visibility === "visible" && bar.hit, `${p} 바: ${JSON.stringify(bar)}`);
    await tap(page, bar.cx, bar.cy); // 원래 화면
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("bgf-off")), `${p} 원래 화면 토글`);
    await page.ctx.close();
  }
});

test("예약 화면(CSS 적용 상태): 센터·종목 자동 선택 + 조회 → 선택 상자 숨김", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/541", { styles: css("loading", "base", "reserve") });
  await page.evaluate(() => {
    // 실제 사이트 동작 흉내: 센터 클릭 → li.on + 종목 목록, 종목 → li.on, 조회 → 시간표
    window.__calls = [];
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (!a) return;
      if (/^BCS/.test(a.id)) {
        __calls.push("center:" + a.textContent);
        a.parentElement.classList.add("on");
        document.getElementById("subjectList").innerHTML = '<li><a href="#none" id="02">수영프로그램</a></li><li><a href="#none" id="03">헬스프로그램</a></li>';
      } else if (a.id === "03" || a.id === "02") {
        __calls.push("event:" + a.textContent);
        a.parentElement.classList.add("on");
      } else if (a.id === "searchBtn") {
        __calls.push("search");
        // 실제처럼 조회 결과는 서버 응답 뒤(비동기)에 그려진다
        setTimeout(() => {
          document.getElementById("timeList").innerHTML = '<tr><td><input type="radio" name="time" id="t2"></td><td>2부</td></tr>';
          window.__drawnAt = performance.now();
        }, 600);
      }
    }, true);
  });
  // 처음엔 로딩 화면이 가운데를 덮고 있음
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement, "::before").content), '"불러오는 중…"');
  assert.equal(await page.evaluate(() => document.elementFromPoint(206, 457).tagName), "HTML", "로딩 중엔 사이트를 못 누름");
  await runContent(page, ["common", "best"], {}, 0);
  await page.waitForFunction(() => document.documentElement.classList.contains("bgf-ready"), null, { timeout: 8000 });
  const t = await page.evaluate(() => ({ drawn: window.__drawnAt, radio: !!document.getElementById("t2") }));
  assert.ok(t.radio && t.drawn, "로딩 화면이 걷힐 때 조회 결과가 이미 그려져 있음");
  assert.deepEqual(await page.evaluate(() => __calls), ["center:소사국민체육센터", "event:헬스프로그램", "search"]);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".drop_box")).display), "none");
  const radio = await probe(page, "#t2");
  assert.ok(radio.hit, "시간 선택 칸을 누를 수 있음");
  await page.ctx.close();
});

test("결제 화면(CSS + JS, 실제 구조): 요금정보·동의 체크·결제하기만, 결제하기가 크고 눌림, 나중에 뜨는 결제창은 안 가림", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: css("loading", "base", "reserve") });
  fixtureAt(page, "/fmcs/541", "pay_real.html");
  await page.goto("https://www.best.or.kr/fmcs/541");
  await page.evaluate(() => {
    window.__clicks = [];
    document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a) { e.preventDefault(); __clicks.push(a.id || a.className); } }, true);
  });
  await runContent(page, ["common", "best"], {}, 800);
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("bgf-ready")), "로딩 화면 걷힘");
  // 조상이 숨으면 안 그려진다 → getClientRects 로 판단
  const disp = (s) => page.evaluate((s) => (document.querySelector(s).getClientRects().length ? "shown" : "none"), s);
  const T = (n) => `[data-t="${n}"]`;
  for (const s of ["#jump_menu", T("header"), T("visual"), T("footer"), T("banner"), T("discount"), ".process_gov_discount",
    T("payinfo-title"), T("payinfo"), T("note"), T("terms-title"), T("terms"), T("agree-note")]) {
    assert.equal(await disp(s), "none", `${s} 숨김`);
  }
  for (const s of [T("price"), T("agree-label"), "#apply_payment", ".b_btn.color02"]) assert.notEqual(await disp(s), "none", `${s} 보임`);
  assert.equal(await page.evaluate(() => document.querySelector('input[name="agree_refund"]').checked), true, "동의 자동 체크");
  const fs = await page.evaluate(() => { const r = document.querySelector("#fdpay fieldset").getBoundingClientRect(); return r.height; });
  assert.ok(fs < 2, "결제정보를 숨긴 뒤 빈 fieldset 테두리가 남지 않음: " + fs);

  const pay = await probe(page, "#apply_payment");
  const cancel = await probe(page, ".b_btn.color02");
  assert.ok(pay.h >= 50 && pay.w > cancel.w && pay.w > 200, "결제하기가 크다: " + JSON.stringify({ pay, cancel }));
  assert.ok(Math.abs(pay.cy - cancel.cy) < 4 && cancel.h >= 50, "취소 | 결제하기 한 줄: " + JSON.stringify({ pay, cancel }));
  assert.ok(pay.right <= W, "화면 폭 안");
  await page.evaluate((y) => window.scrollBy(0, y - 300), pay.cy);
  const p2 = await probe(page, "#apply_payment");
  assert.ok(p2.hit, "결제하기 가운데를 누르면 결제하기가 눌림");
  await tap(page, p2.cx, p2.cy);
  assert.deepEqual(await page.evaluate(() => __clicks), ["apply_payment"], "확장은 아무것도 누르지 않았고, 사람이 누른 결제하기만");

  const bar = await probe(page, "#bgf-bar strong");
  assert.equal(bar.visibility, "visible");
  assert.match(await page.textContent("#bgf-bar strong"), /결제 남은 시간 \d+:\d\d/);

  // 결제창 레이어(처음엔 숨어 있던 요소)가 나중에 뜨면 보여야 함
  await page.evaluate(() => { document.getElementById("pg_layer").style.display = "block"; });
  assert.equal(await disp("#pg_layer"), "shown");

  await page.evaluate(() => document.documentElement.classList.add("bgf-off"));
  for (const s of [T("header"), T("discount"), T("banner"), T("payinfo"), T("terms")]) assert.notEqual(await disp(s), "none", `원래 화면: ${s}`);
  await page.ctx.close();
});

test("결제창 약관(pg.css + pg.js, 실제 구조): 금액·전체동의·취소|다음만, 전체동의는 줄 어디를 눌러도 체크, 자동 클릭 없음", { skip }, async () => {
  const page = await open("https://pg.firstpay.co.kr/jsp/crdt/m/terms.jsp", { styles: css("base", "pg") });
  fixtureAt(page, "/jsp/crdt/m/terms.jsp", "pg_terms.html");
  await page.goto("https://pg.firstpay.co.kr/jsp/crdt/m/terms.jsp");
  await page.evaluate(() => {
    window.__clicks = [];
    document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a) { e.preventDefault(); __clicks.push(a.closest("li").id); } }, true);
  });
  await runContent(page, ["common", "pg"], {}, 300);
  const shown = (s) => page.evaluate((s) => document.querySelector(s).getClientRects().length > 0, s);
  for (const s of ["#title_wrap", ".top_info_list3", ".cont_txt1", "#agree1", "#agree3", "#agree4", "#agree1_info", "#copy_wrap", "#language_wrap"]) {
    assert.equal(await shown(s), false, `${s} 숨김`);
  }
  for (const s of [".top_info_list1", ".top_info_list2", "#all_agree", 'label[for="all_agree"]', "#cancel a", "#next a", "#bgf-bar"]) assert.equal(await shown(s), true, `${s} 보임`);
  // 사이트가 li 에 그린 버튼 모양·덩어리 가로줄이 남지 않음(둥근 버튼 뒤로 비치던 것)
  const look = await page.evaluate(() => {
    const cs = (s) => getComputedStyle(document.querySelector(s));
    return {
      next: [cs("#next").backgroundColor, cs("#next").borderTopWidth], cancel: [cs("#cancel").backgroundColor, cs("#cancel").borderTopWidth],
      line: cs("#content_wrap").borderTopWidth, topBg: cs("#top_info").backgroundColor
    };
  });
  assert.deepEqual(look, { next: ["rgba(0, 0, 0, 0)", "0px"], cancel: ["rgba(0, 0, 0, 0)", "0px"], line: "0px", topBg: "rgba(0, 0, 0, 0)" }, JSON.stringify(look));
  const nextA = await probe(page, "#next a"), nextLi = await probe(page, "#next");
  assert.ok(Math.abs(nextA.h - nextLi.h) < 1 && Math.abs(nextA.w - nextLi.w) < 1, "li 가 버튼보다 크지 않음: " + JSON.stringify({ nextA, nextLi }));
  assert.equal(await page.evaluate(() => document.getElementById("all_agree").checked), false, "자동 체크 안 함");
  assert.deepEqual(await page.evaluate(() => __clicks), [], "자동 클릭 안 함");

  const top = await probe(page, ".top_info_list1");
  const bottom = await probe(page, "#next a");
  const mid = (top.top + top.top + (bottom.top + bottom.h - top.top)) / 2;
  assert.ok(Math.abs(mid - (H - 64) / 2) < 30, `세로 가운데(아래 바 빼고): 위 ${top.top}, 아래 ${bottom.top + bottom.h}, 가운데 ${mid} vs ${(H - 64) / 2}`);

  const row = await probe(page, '.chk-list > li:has(#all_agree)');
  assert.ok(row.h >= 60 && row.w > 300, "전체동의 줄이 크다: " + JSON.stringify(row));
  await tap(page, row.left + row.w * 0.8, row.cy); // 글자 말고 줄 오른쪽 빈 곳
  assert.equal(await page.evaluate(() => document.getElementById("all_agree").checked), true, "줄 어디를 눌러도 전체동의 체크");

  // 사이트가 개별 동의를 따라 체크하지 않는 경우: 덜 체크된 줄이 다시 보여 직접 체크할 수 있음
  assert.equal(await shown("#agree1"), true, "전체동의만 체크되고 개별은 아직 → 개별 줄 다시 보임");
  await page.evaluate(() => ["agree1", "agree3", "agree4"].forEach((id) => { document.getElementById(id).checked = true; }));
  assert.equal(await shown("#agree1"), false, "다 체크되면 다시 숨김");

  const cancel = await probe(page, "#cancel a");
  const next = await probe(page, "#next a");
  assert.ok(next.h >= 56 && next.w > cancel.w && Math.abs(next.cy - cancel.cy) < 4 && next.right <= W, "취소 | 다음 한 줄, 다음이 큼: " + JSON.stringify({ cancel, next }));
  await page.evaluate((y) => window.scrollBy(0, y - 300), next.cy);
  const n2 = await probe(page, "#next a");
  assert.ok(n2.hit, "다음 가운데를 누르면 다음이 눌림");
  await tap(page, n2.cx, n2.cy);
  assert.deepEqual(await page.evaluate(() => __clicks), ["next"]);

  await page.evaluate(() => document.documentElement.classList.add("bgf-off"));
  for (const s of ["#title_wrap", "#agree1", "#copy_wrap"]) assert.equal(await shown(s), true, `원래 화면: ${s}`);
  await page.ctx.close();
});

test("카드 선택 화면(pg.js + pg.css): 삼성 골라 두고 '결제 카드 삼성' 글자 줄 + 다음만, 세로 가운데, 나중에 뜨는 키패드는 보임", { skip }, async () => {
  const page = await open("https://pg.firstpay.co.kr/jsp/crdt/m/start.jsp", { styles: css("loading", "base", "pg") });
  await page.evaluate(() => {
    window.__clicks = [];
    document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a && !a.closest(".bgf-ui")) { e.preventDefault(); __clicks.push(a.closest("li") ? a.closest("li").id : a.textContent.trim()); } }, true);
  });
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement, "::before").content), '"불러오는 중…"', "정리 전엔 로딩 화면");
  await runContent(page, ["common", "pg"], {}, 800);
  assert.equal(await page.textContent("#card_selected"), "삼성", "사이트 insControl 로 삼성이 골라짐");
  assert.equal(await page.evaluate(() => document.querySelector('#crdtform input[name="CardSelect"]').value), "03");
  const shown = (s) => page.evaluate((s) => document.querySelector(s).getClientRects().length > 0, s);
  for (const s of ["#title_wrap", "#top_info", "#content_wrap", "#card_select_title", ".card_arrow1", "#inst_wrap", "#app_card_wrap", "#cancel", "#copy_wrap"]) {
    assert.equal(await shown(s), false, `${s} 숨김`);
  }
  for (const s of ["#card_selected", "#next a", "#bgf-bar"]) assert.equal(await shown(s), true, `${s} 보임`);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("select_card_wrap"), "::before").content), '"결제 카드"');

  // 고른 카드는 버튼이 아님: 눌러도 카드 목록이 안 열리고 링크도 안 눌림
  const cardRow = await probe(page, "#select_card_wrap");
  await tap(page, cardRow.cx, cardRow.cy);
  assert.deepEqual(await page.evaluate(() => __clicks), [], "카드 줄은 눌리지 않음");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#select_card_wrap a")).pointerEvents), "none");

  const next = await probe(page, "#next a");
  assert.ok(next.h >= 56 && next.w > 300 && next.right <= W, "다음이 크다: " + JSON.stringify(next));
  const mid = (cardRow.top + next.top + next.h) / 2;
  assert.ok(Math.abs(mid - (H - 64) / 2) < 40, `세로 가운데: ${mid} vs ${(H - 64) / 2}`);
  assert.ok(next.hit);
  await tap(page, next.cx, next.cy);
  assert.deepEqual(await page.evaluate(() => __clicks), ["next"], "사람이 누른 다음만");

  // 나중에 뜨는 키패드(처음엔 숨어 있던 것)는 보임
  await page.evaluate(() => { document.getElementById("keypad_layer").style.display = "block"; });
  assert.equal(await shown("#keypad_layer iframe"), true);

  await page.evaluate(() => document.documentElement.classList.add("bgf-off"));
  for (const s of ["#title_wrap", "#app_card_wrap", "#cancel"]) assert.equal(await shown(s), true, `원래 화면: ${s}`);
  await page.ctx.close();
});

test("결제창 안의 창(iframe): 카드사로 넘어가는 사이트 이름만 기록, 창 안엔 아래 바 없음, 값·토큰·쿼리 없음", { skip }, async () => {
  const page = await open("https://pg.firstpay.co.kr/jsp/crdt/m/start.jsp", { styles: css("base") });
  // 사이트처럼: 숨어 있던 #cert_show 를 보이고 그 안의 CERT_SHOW_FRAME 을 xansimstart.jsp 로 연다
  await page.evaluate(() => {
    document.getElementById("cert_show").style.display = "block";
    document.getElementById("CERT_SHOW_FRAME").src = "https://pg.firstpay.co.kr/jsp/crdt/m/xansimstart.jsp";
  });
  let frame = null;
  for (let i = 0; i < 50 && !(frame && /xansimstart/.test(frame.url())); i++) { await page.waitForTimeout(100); frame = page.frame({ name: "CERT_SHOW_FRAME" }); }
  await frame.waitForLoadState("domcontentloaded");
  await runContent(frame, ["common", "pg"], {}, 600); // 창 안에서도 같은 스크립트(manifest all_frames)
  assert.equal(await frame.evaluate(() => document.getElementById("bgf-bar")), null, "창 안엔 아래 바 없음");
  const log = await frame.evaluate(async () => (await browser.storage.local.get("debugLog")).debugLog || []);
  const e = log.find((x) => x.type === "pg-frame");
  assert.ok(e, JSON.stringify(log));
  assert.equal(e.data.path, "/jsp/crdt/m/xansimstart.jsp");
  assert.equal(e.data.name, "CERT_SHOW_FRAME");
  // (테스트는 확장 스크립트를 인라인 <script> 로 넣어서 그 안의 주소도 잡힌다 — 실제 content script 는 페이지 스크립트가 아님)
  assert.ok(e.data.hosts.includes("card-auth.example.test"), JSON.stringify(e.data.hosts));
  assert.ok(!e.data.hosts.includes("pg.firstpay.co.kr"), "자기 사이트는 빼고");
  assert.equal(e.data.forms[0].action, "https://card-auth.example.test/pay/start.do");
  const all = JSON.stringify(log);
  for (const secret of ["SECRET-TID", "SECRET-ENC", "buyer@example.com"]) assert.ok(!all.includes(secret), `${secret} 없음`);
  await page.ctx.close();
});

test("삼성카드 인증 창: monimo pay 결제 칸만 가운데, 나머지 안 보임, 누르지 않음, 원래 화면 따라감", { skip }, async () => {
  const page = await open("https://vbv.samsungcard.co.kr/VbV/mobile/MBITFX201.htm", { styles: css("base", "card") });
  await runContent(page, ["common", "card"], {}, 600);
  const shown = (s) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"; }, s);
  assert.equal(await page.evaluate(() => document.querySelector("[data-bgf-keep]") && document.querySelector("[data-bgf-keep]").id), "monimo", "monimo 칸을 남김");
  assert.equal(await shown("#monimo-pay"), true);
  for (const s of ["#close", "#install", "#open", "#other", "#simple"]) assert.equal(await shown(s), false, `${s} 안 보임`);
  const p = await probe(page, "#monimo");
  assert.ok(near(p.cy, H / 2, 4), `세로 가운데 ${JSON.stringify(p)}`);
  const pay = await probe(page, "#monimo-pay");
  assert.ok(pay.hit, "결제 버튼은 누를 수 있음");
  assert.deepEqual(await page.evaluate(() => __clicks), [], "스스로 누르지 않음");
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("layer")).display), "none", "숨어 있던 레이어는 건드리지 않음");
  assert.equal(await page.evaluate(() => document.getElementById("layer").hasAttribute("data-bgf-hide")), false);

  const log = await page.evaluate(async () => (await browser.storage.local.get("debugLog")).debugLog || []);
  const e = log.find((x) => x.type === "card-frame");
  assert.ok(e, JSON.stringify(log));
  assert.equal(e.data.path, "/VbV/mobile/MBITFX201.htm");
  assert.ok(e.data.hidden >= 4);
  const all = JSON.stringify(log);
  for (const secret of ["SECRET-XID", "010-1234-5678"]) assert.ok(!all.includes(secret), `${secret} 없음`);

  // 결제창(바깥)에서 "원래 화면"을 누르면 저장소로 전해져 이 창도 원래대로
  await page.evaluate(() => browser.storage.local.set({ bgfViewOff: { off: true, t: Date.now() } }));
  for (const s of ["#close", "#install", "#open"]) assert.equal(await shown(s), true, `원래 화면: ${s}`);
  await page.evaluate(() => browser.storage.local.set({ bgfViewOff: { off: false, t: Date.now() } }));
  assert.equal(await shown("#open"), false, "다시 정리된 화면");
  await page.ctx.close();
});

test("삼성카드 인증 창: monimo 글자가 없으면 아무것도 안 바꾸고 구조만 기록", { skip }, async () => {
  const page = await open("https://vbv.samsungcard.co.kr/VbV/mobile/other.htm", { styles: css("base", "card") });
  await page.setContent('<html><body><div id="a">오픈앱카드</div><div id="b">다른결제</div></body></html>');
  await runContent(page, ["common", "card"], {}, 5600);
  assert.equal(await page.evaluate(() => document.querySelectorAll("[data-bgf-hide]").length), 0);
  const log = await page.evaluate(async () => (await browser.storage.local.get("debugLog")).debugLog || []);
  const e = log.find((x) => x.type === "card-frame");
  assert.ok(e && e.data.keep === null && e.data.hidden === 0, JSON.stringify(log));
  await page.ctx.close();
});

test("로딩 화면: JS 가 준비되기 전엔 덮고, JS 가 없어도 8초 뒤 저절로 사라짐", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: css("loading", "base", "home") });
  const cover = () => page.evaluate(() => ({
    text: getComputedStyle(document.documentElement, "::before").content,
    vis: getComputedStyle(document.documentElement, "::before").visibility,
    top: document.elementFromPoint(206, 457).className || document.elementFromPoint(206, 457).tagName
  }));
  const a = await cover();
  assert.equal(a.text, '"불러오는 중…"');
  assert.equal(a.top, "HTML", "로딩 화면이 덮음");
  await page.waitForTimeout(8300);
  const b = await cover();
  assert.equal(b.vis, "hidden");
  assert.equal(b.top, "mobile_menu", "8초 뒤엔 로그인 1을 누를 수 있음");
  await page.ctx.close();
});

test("로딩 화면: 원래 화면(bgf-off)이면 처음부터 안 보임", { skip }, async () => {
  const page = await open("https://www.best.or.kr/fmcs/1", { styles: css("loading", "base", "home") });
  await page.evaluate(() => document.documentElement.classList.add("bgf-off"));
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement, "::before").content), "none");
  await page.ctx.close();
});
