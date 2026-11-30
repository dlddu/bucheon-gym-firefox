"use strict";
const api = globalThis.browser || globalThis.chrome;
const DEFAULTS = {
  cleanup: true, autoFill: true, autoSubmit: false, autoSsoClick: false, returnAfterLogin: true,
  center: "소사국민체육센터", event: "헬스프로그램"
};

async function saveSetting(key, value) {
  const { settings } = await api.storage.local.get("settings");
  await api.storage.local.set({ settings: Object.assign({}, DEFAULTS, settings || {}, { [key]: value }) });
  status("설정을 저장했습니다.");
}

const $ = (s) => document.querySelector(s);
const status = (msg) => {
  $("#status").textContent = msg;
  clearTimeout(status.t);
  status.t = setTimeout(() => ($("#status").textContent = ""), 2500);
};

async function load() {
  const { settings, credentials } = await api.storage.local.get(["settings", "credentials"]);
  const s = Object.assign({}, DEFAULTS, settings || {});
  document.querySelectorAll("input[data-key]").forEach((el) => (el.checked = !!s[el.dataset.key]));
  document.querySelectorAll("input[data-text]").forEach((el) => (el.value = s[el.dataset.text] || ""));
  $("#cred-id").value = (credentials && credentials.id) || "";
  $("#cred-pw").value = (credentials && credentials.pw) || "";
}

$("#cred-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("#cred-id").value.trim();
  const pw = $("#cred-pw").value;
  if (!id || !pw) return status("아이디와 비밀번호를 모두 입력하세요.");
  await api.storage.local.set({ credentials: { id, pw } });
  status("저장했습니다.");
});

$("#cred-clear").addEventListener("click", async () => {
  await api.storage.local.remove("credentials");
  $("#cred-id").value = "";
  $("#cred-pw").value = "";
  status("삭제했습니다.");
});

$("#toggle-pw").addEventListener("click", () => {
  const pw = $("#cred-pw");
  pw.type = pw.type === "password" ? "text" : "password";
  $("#toggle-pw").textContent = pw.type === "password" ? "보기" : "숨기기";
});

document.querySelectorAll("input[data-key]").forEach((el) =>
  el.addEventListener("change", () => saveSetting(el.dataset.key, el.checked))
);
document.querySelectorAll("input[data-text]").forEach((el) =>
  el.addEventListener("change", () => saveSetting(el.dataset.text, el.value.trim()))
);

load();
