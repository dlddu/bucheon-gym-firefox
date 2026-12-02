"use strict";
const api = globalThis.browser || globalThis.chrome;
const DEFAULTS = {
  cleanup: true, autoFill: true, autoSubmit: false, autoSsoClick: false, returnAfterLogin: true,
  center: "소사국민체육센터", event: "헬스프로그램"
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

globalThis.BGF_POPUP = { compareVersions };

load();
