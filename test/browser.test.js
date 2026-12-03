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
    "/sso/usr/bucheon/login/view": "sso_real.html"
  };
  const visited = [];
  await ctx.route(/^https:\/\/(www\.best\.or\.kr|sso\.bucheon\.go\.kr)\//, (route) => {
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
