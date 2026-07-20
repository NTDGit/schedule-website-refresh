const form = document.getElementById("settingsForm");
const statusEl = document.getElementById("status");
const tabLabel = document.getElementById("tabLabel");
const scheduleModeButton = document.getElementById("scheduleMode");
const countdownModeButton = document.getElementById("countdownMode");
const schedulePanel = document.getElementById("schedulePanel");
const countdownPanel = document.getElementById("countdownPanel");
const scheduleDate = document.getElementById("scheduleDate");
const scheduleTime = document.getElementById("scheduleTime");
const hours = document.getElementById("hours");
const minutes = document.getElementById("minutes");
const seconds = document.getElementById("seconds");
const loop = document.getElementById("loop");
const clickAfterLoad = document.getElementById("clickAfterLoad");
const clickDelayMs = document.getElementById("clickDelayMs");
const clickTargetType = document.getElementById("clickTargetType");
const clickSelector = document.getElementById("clickSelector");
const clickText = document.getElementById("clickText");
const selectorLabel = document.getElementById("selectorLabel");
const textLabel = document.getElementById("textLabel");
const stopButton = document.getElementById("stopButton");

let currentMode = "schedule";
let currentTab = null;

const queryActiveTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
};

const setStatus = (message, type = "") => {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`.trim();
};

const sendRuntimeMessage = (message) =>
  new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error || "Unexpected extension error."));
        return;
      }
      resolve(response);
    });
  });

const setMode = (mode) => {
  currentMode = mode;
  const isSchedule = mode === "schedule";
  scheduleModeButton.classList.toggle("active", isSchedule);
  countdownModeButton.classList.toggle("active", !isSchedule);
  schedulePanel.classList.toggle("hidden", !isSchedule);
  countdownPanel.classList.toggle("hidden", isSchedule);
};

const pad = (value) => String(value).padStart(2, "0");

const setDefaultSchedule = () => {
  const now = new Date(Date.now() + 5 * 60 * 1000);
  scheduleDate.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  scheduleTime.value = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

const getCountdownMs = () => {
  const h = Number(hours.value || 0);
  const m = Number(minutes.value || 0);
  const s = Number(seconds.value || 0);
  return ((h * 60 * 60) + (m * 60) + s) * 1000;
};

const setClickTargetType = (type) => {
  const isText = type === "text";
  clickTargetType.value = isText ? "text" : "selector";
  selectorLabel.classList.toggle("hidden", isText);
  textLabel.classList.toggle("hidden", !isText);
};

const validateClickOptions = () => {
  if (!clickAfterLoad.checked) {
    return;
  }

  const delay = Number(clickDelayMs.value || 0);
  if (!Number.isFinite(delay) || delay < 0) {
    throw new Error("Click delay must be 0 milliseconds or greater.");
  }

  if (clickTargetType.value === "text" && !clickText.value.trim()) {
    throw new Error("Enter inner text to click after load.");
  }

  if (clickTargetType.value !== "text" && !clickSelector.value.trim()) {
    throw new Error("Enter a selector, class, or id to click after load.");
  }
};

const buildConfig = () => {
  validateClickOptions();
  const targetType = clickTargetType.value === "text" ? "text" : "selector";

  const base = {
    enabled: true,
    mode: currentMode,
    clickAfterLoad: clickAfterLoad.checked,
    clickDelayMs: Math.max(0, Math.floor(Number(clickDelayMs.value || 0))),
    clickTargetType: targetType,
    clickSelector: targetType === "selector" ? clickSelector.value.trim() : "",
    clickText: targetType === "text" ? clickText.value.trim() : "",
    pendingPostReloadClick: false,
    createdAt: new Date().toISOString()
  };

  if (currentMode === "schedule") {
    const scheduledAt = new Date(`${scheduleDate.value}T${scheduleTime.value}`);
    if (!Number.isFinite(scheduledAt.getTime())) {
      throw new Error("Choose a valid date and time.");
    }
    if (scheduledAt.getTime() <= Date.now()) {
      throw new Error("Choose a future date and time.");
    }
    return { ...base, scheduledAt: scheduledAt.toISOString(), loop: false };
  }

  const countdownMs = getCountdownMs();
  if (countdownMs <= 0) {
    throw new Error("Countdown must be greater than 0 seconds.");
  }
  return { ...base, countdownMs, loop: loop.checked };
};

const restoreConfig = (config) => {
  if (!config) {
    setDefaultSchedule();
    return;
  }

  setMode(config.mode || "schedule");
  clickAfterLoad.checked = Boolean(config.clickAfterLoad);
  clickDelayMs.value = Number.isFinite(Number(config.clickDelayMs)) ? Number(config.clickDelayMs) : 300;
  setClickTargetType(config.clickTargetType || "selector");
  clickSelector.value = config.clickSelector || "";
  clickText.value = config.clickText || "";
  loop.checked = Boolean(config.loop);

  if (config.scheduledAt) {
    const date = new Date(config.scheduledAt);
    scheduleDate.value = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    scheduleTime.value = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  } else {
    setDefaultSchedule();
  }

  if (config.countdownMs) {
    const totalSeconds = Math.floor(config.countdownMs / 1000);
    hours.value = Math.floor(totalSeconds / 3600);
    minutes.value = Math.floor((totalSeconds % 3600) / 60);
    seconds.value = totalSeconds % 60;
  }

  setStatus(config.enabled ? "Timer is active for this tab." : "Timer is stopped.");
};

scheduleModeButton.addEventListener("click", () => setMode("schedule"));
countdownModeButton.addEventListener("click", () => setMode("countdown"));
clickTargetType.addEventListener("change", () => setClickTargetType(clickTargetType.value));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const config = buildConfig();
    await sendRuntimeMessage({
      type: "SAVE_TAB_CONFIG",
      tabId: currentTab.id,
      config
    });
    setStatus("Reload timer started.", "success");
  } catch (error) {
    setStatus(error.message, "error");
  }
});

stopButton.addEventListener("click", async () => {
  try {
    await sendRuntimeMessage({ type: "STOP_TAB_CONFIG", tabId: currentTab.id });
    setStatus("Reload timer stopped.", "success");
  } catch (error) {
    setStatus(error.message, "error");
  }
});

(async () => {
  try {
    currentTab = await queryActiveTab();
    tabLabel.textContent = currentTab?.title || currentTab?.url || "Current tab";
    const response = await sendRuntimeMessage({ type: "GET_TAB_CONFIG", tabId: currentTab.id });
    restoreConfig(response.config);
  } catch (error) {
    setDefaultSchedule();
    setStatus(error.message, "error");
  }
})();
