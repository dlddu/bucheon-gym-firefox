"use strict";
const api = globalThis.browser || globalThis.chrome;
const DEFAULTS = {
  cleanup: true, autoFill: true, autoSubmit: false, autoAgree: true,
  center: "소사국민체육센터", event: "헬스프로그램", pgCard: "삼성"
};
const RESERVE_URL = "https://www.best.or.kr/fmcs/1";

async function load() {
  const { settings, credentials } = await api.storage.local.get(["settings", "credentials"]);
  const s = Object.assign({}, DEFAULTS, settings || {});
  document.querySelectorAll("input[data-key]").forEach((el) => (el.checked = !!s[el.dataset.key]));
  document.getElementById("cred-state").textContent = credentials && credentials.id
    ? `저장된 아이디: ${credentials.id}`
    : "저장된 로그인 정보가 없습니다.";
}

document.querySelectorAll("input[data-key]").forEach((el) =>
  el.addEventListener("change", async () => {
    const { settings } = await api.storage.local.get("settings");
    await api.storage.local.set({ settings: Object.assign({}, DEFAULTS, settings || {}, { [el.dataset.key]: el.checked }) });
  })
);

document.getElementById("open-reserve").addEventListener("click", async () => {
  await api.tabs.create({ url: RESERVE_URL });
  window.close();
});

document.getElementById("open-options").addEventListener("click", async () => {
  await api.runtime.openOptionsPage();
  window.close();
});

// ---------- 새 버전 확인 ----------
// Firefox 는 확장이 직접 업데이트를 실행하는 API(runtime.requestUpdateCheck)가 없어서,
// 최신 버전을 보여주고 설치 파일(xpi) 받기만 돕는다. 실제 자동 업데이트는 manifest 의 update_url 로 하루 1번.
// api.github.com 은 CORS 를 허용하므로 확장 권한을 늘리지 않아도 된다(권한이 늘면 자동 업데이트가 승인 대기로 멈춤).
const LATEST_API = "https://api.github.com/repos/dlddu/bucheon-gym-firefox/releases/latest";

function compareVersions(a, b) {
  const pa = String(a).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

const current = api.runtime.getManifest().version;
document.getElementById("cur-ver").textContent = current;
let latestXpi = null;

document.getElementById("check-update").addEventListener("click", async () => {
  const state = document.getElementById("update-state");
  const get = document.getElementById("get-update");
  const howto = document.getElementById("update-howto");
  get.hidden = true;
  howto.hidden = true;
  state.textContent = "확인 중…";
  try {
    const res = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rel = await res.json();
    const latest = String(rel.tag_name || "").replace(/^v/, "");
    const asset = (rel.assets || []).find((a) => /\.xpi$/.test(a.name));
    if (!latest) throw new Error("버전 정보 없음");
    if (compareVersions(latest, current) > 0 && asset) {
      latestXpi = asset.browser_download_url;
      state.textContent = `새 버전 ${latest}이(가) 있어요.`;
      get.hidden = false;
      howto.hidden = false;
    } else {
      state.textContent = `최신 버전이에요. (${latest})`;
    }
  } catch (e) {
    state.textContent = `확인하지 못했어요: ${e.message}`;
  }
});

document.getElementById("get-update").addEventListener("click", async () => {
  if (latestXpi) await api.tabs.create({ url: latestXpi });
});

// ---------- 리포트 만들기 ----------
// 사이트 탭의 content script 에 진단을 요청하고(권한 추가 없이 host 권한으로 탭을 찾음),
// 응답이 없으면 저장된 동작 기록만이라도 모은다.
const SITE_TABS = ["https://www.best.or.kr/*", "https://best.or.kr/*", "https://sso.bucheon.go.kr/*", "https://pg.firstpay.co.kr/*"];
let reportText = "";

document.getElementById("make-report").addEventListener("click", async () => {
  const state = document.getElementById("report-state");
  state.textContent = "만드는 중…";
  let report = null;
  let why = "";
  try {
    const tabs = await api.tabs.query({ url: SITE_TABS });
    tabs.sort((a, b) => (Number(b.active) - Number(a.active)) || ((b.lastAccessed || 0) - (a.lastAccessed || 0)));
    if (tabs[0]) report = await api.tabs.sendMessage(tabs[0].id, { type: "bgf-report" });
    else why = "열린 부천도시공사/통합로그인/결제창 탭이 없음";
  } catch (e) {
    why = String((e && e.message) || e);
  }
  if (!report) {
    const { debugLog } = await api.storage.local.get("debugLog");
    report = { report: "bucheon-gym-firefox", version: current, at: new Date().toISOString(), page: null, note: `페이지 진단 없음: ${why}`, log: debugLog || [] };
  }
  reportText = JSON.stringify(report, null, 1);
  const ta = document.getElementById("report-text");
  ta.value = reportText;
  ta.hidden = false;
  document.getElementById("copy-report").hidden = false;
  document.getElementById("save-report").hidden = false;
  state.textContent = `${Math.round(reportText.length / 1024)}KB — 복사해서 채팅에 붙이거나 파일로 첨부하세요.`;
});

document.getElementById("copy-report").addEventListener("click", async () => {
  const state = document.getElementById("report-state");
  try {
    await navigator.clipboard.writeText(reportText);
    state.textContent = "복사했어요.";
  } catch (e) {
    const ta = document.getElementById("report-text");
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e2) { /* 무시 */ }
    state.textContent = ok ? "복사했어요." : "복사하지 못했어요. 글자를 길게 눌러 전체 선택 후 복사하세요.";
  }
});

document.getElementById("save-report").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([reportText], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `bucheon-gym-report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
});

globalThis.BGF_POPUP = { compareVersions };

load();
