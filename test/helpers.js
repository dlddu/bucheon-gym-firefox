"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

function mockBrowser(initial = {}) {
  const store = JSON.parse(JSON.stringify(initial));
  const listeners = [];
  return {
    store,
    browser: {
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
            listeners.forEach((l) => l(changes, "local"));
          },
          async remove(k) { delete store[k]; }
        },
        onChanged: { addListener: (fn) => listeners.push(fn) }
      }
    }
  };
}

/** fixture 를 url 에서 연 것처럼 만들고 content script 들을 주입 */
async function load(fixture, url, { scripts, storage = {}, referrer, sessionStorage: ss = {}, before, wait = 1200 } = {}) {
  const navigations = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    if (/navigation/i.test(e.message)) navigations.push(e.message);
    else console.error(e);
  });
  const dom = new JSDOM(read(`test/fixtures/${fixture}`), { url, referrer, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const { window } = dom;
  const style = window.document.createElement("style");
  style.textContent = read("extension/src/content/cleanup.css");
  window.document.head.appendChild(style);
  for (const [k, v] of Object.entries(ss)) window.sessionStorage.setItem(k, v);

  const mock = mockBrowser(storage);
  window.browser = mock.browser;
  if (before) before(window);
  for (const s of scripts) window.eval(read(s));
  await settle(window, wait);
  return { window, document: window.document, store: mock.store, navigations };
}

async function settle(window, ms = 1200) {
  await new Promise((r) => window.setTimeout(r, ms));
}

const shown = (window, el) => {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (window.getComputedStyle(n).display === "none") return false;
  }
  return true;
};

module.exports = { load, settle, shown, read };
