"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const { read, settle } = require("./helpers");

/** 팝업을 열고 fetch·tabs.create 를 흉내낸다 */
async function openPopup({ installed, latestTag, ok = true }) {
  const dom = new JSDOM(read("extension/src/popup/popup.html").replace('<script src="popup.js"></script>', ""), {
    url: "moz-extension://test/src/popup/popup.html", runScripts: "outside-only"
  });
  const { window } = dom;
  const opened = [];
  const fetched = [];
  window.browser = {
    storage: { local: { get: async () => ({}), set: async () => {} } },
    runtime: { getManifest: () => ({ version: installed }), openOptionsPage: async () => {} },
    tabs: {
      create: async (o) => opened.push(o.url),
      query: async () => [{ id: 7, active: true }],
      sendMessage: async (id, msg) => (msg.type === "bgf-report" ? { report: "bucheon-gym-firefox", tab: id, page: { home: {} }, log: [] } : null)
    }
  };
  window.fetch = async (url) => {
    fetched.push(url);
    return {
      ok, status: ok ? 200 : 403,
      json: async () => ({
        tag_name: latestTag,
        assets: [
          { name: "updates.json", browser_download_url: "https://example.test/updates.json" },
          { name: `bucheon-gym-firefox-${latestTag}.xpi`, browser_download_url: `https://example.test/${latestTag}.xpi` }
        ]
      })
    };
  };
  window.eval(read("extension/src/popup/popup.js"));
  const $ = (id) => window.document.getElementById(id);
  return { window, $, opened, fetched };
}

test("팝업: 새 버전이 있으면 알려주고 설치 파일 받기 버튼", async () => {
  const { window, $, opened, fetched } = await openPopup({ installed: "0.1.5", latestTag: "v0.1.6" });
  assert.equal($("cur-ver").textContent, "0.1.5");
  assert.ok($("get-update").hidden);
  $("check-update").click();
  await settle(window, 50);
  assert.match(fetched[0], /api\.github\.com\/repos\/dlddu\/bucheon-gym-firefox\/releases\/latest/);
  assert.match($("update-state").textContent, /새 버전 0\.1\.6/);
  assert.ok(!$("get-update").hidden);
  assert.ok(!$("update-howto").hidden);
  $("get-update").click();
  await settle(window, 20);
  assert.deepEqual(opened, ["https://example.test/v0.1.6.xpi"], "updates.json 이 아니라 xpi 를 엶");
  window.close();
});

test("팝업: 최신이면 최신이라고만", async () => {
  const { window, $ } = await openPopup({ installed: "0.1.10", latestTag: "v0.1.9" });
  $("check-update").click();
  await settle(window, 50);
  assert.match($("update-state").textContent, /최신 버전/);
  assert.ok($("get-update").hidden);
  window.close();
});

test("팝업: 확인 실패 시 이유 표시", async () => {
  const { window, $ } = await openPopup({ installed: "0.1.5", latestTag: "v0.1.6", ok: false });
  $("check-update").click();
  await settle(window, 50);
  assert.match($("update-state").textContent, /확인하지 못했어요: HTTP 403/);
  window.close();
});

test("팝업: 리포트 만들기 → 사이트 탭의 진단을 받아 보여줌", async () => {
  const { window, $ } = await openPopup({ installed: "0.1.6", latestTag: "v0.1.6" });
  $("make-report").click();
  await settle(window, 50);
  const r = JSON.parse($("report-text").value);
  assert.equal(r.tab, 7);
  assert.ok(!$("copy-report").hidden);
  window.close();
});
