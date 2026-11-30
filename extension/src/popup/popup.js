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

load();
