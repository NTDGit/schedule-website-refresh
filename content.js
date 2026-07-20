(() => {
  if (window.__autoRefreshSchedulerLoaded) {
    return;
  }
  window.__autoRefreshSchedulerLoaded = true;

  const MAX_TIMEOUT_MS = 2_147_483_647;
  const LOG_PREFIX = "[Auto Refresh Scheduler]";
  const IS_TOP_FRAME = window.top === window;
  let activeTimer = null;
  let activeClickTimer = null;
  let activeConfig = null;

  const clearActiveTimer = () => {
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
  };

  const clearActiveClickTimer = () => {
    if (activeClickTimer) {
      clearTimeout(activeClickTimer);
      activeClickTimer = null;
    }
  };

  const sendMessage = (message) =>
    new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => resolve(response));
    });

  const scheduleLongTimeout = (callback, delayMs) => {
    clearActiveTimer();

    const scheduleChunk = (remainingMs) => {
      activeTimer = setTimeout(() => {
        if (remainingMs > MAX_TIMEOUT_MS) {
          scheduleChunk(remainingMs - MAX_TIMEOUT_MS);
          return;
        }
        activeTimer = null;
        callback();
      }, Math.min(remainingMs, MAX_TIMEOUT_MS));
    };

    scheduleChunk(Math.max(0, delayMs));
  };

  const getSelectorCandidates = (input) => {
    const value = input.trim();
    if (!value) {
      return [];
    }
    if (value.startsWith("#") || value.startsWith(".") || value.startsWith("[") || value.includes(" ")) {
      return [value];
    }
    return [value, `#${CSS.escape(value)}`, `.${CSS.escape(value)}`];
  };

  const findElements = (selectorInput) => {
    const seen = new Set();
    const elements = [];

    for (const selector of getSelectorCandidates(selectorInput)) {
      try {
        document.querySelectorAll(selector).forEach((element) => {
          if (!seen.has(element)) {
            seen.add(element);
            elements.push(element);
          }
        });
      } catch (error) {
        console.error(`${LOG_PREFIX} Invalid selector "${selector}".`, error);
      }
    }

    return elements;
  };

  const normalizeText = (text) => {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase("vi-VN");
  };

  const getElementText = (element) => {
    return element.innerText || element.textContent || "";
  };

  const isVisible = (element) => {
    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && element.getClientRects().length > 0;
  };

  const elementContainsText = (element, normalizedText) => {
    return normalizeText(getElementText(element)).includes(normalizedText);
  };

  const getDirectTextElements = (root, normalizedText) => {
    const seen = new Set();
    const elements = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(parent.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        return normalizeText(node.nodeValue).includes(normalizedText)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      }
    });

    let node = walker.nextNode();
    while (node) {
      const element = node.parentElement;
      if (element && !seen.has(element)) {
        seen.add(element);
        elements.push(element);
      }
      node = walker.nextNode();
    }

    return elements;
  };

  const findElementsByText = (textInput) => {
    const text = normalizeText(textInput);
    if (!text) {
      return [];
    }
    if (!document.body) {
      console.error(`${LOG_PREFIX} Cannot search inner text because document.body is not available.`);
      return [];
    }

    return getDirectTextElements(document.body, text)
      .filter((element) => isVisible(element) && elementContainsText(element, text));
  };

  const CLICKABLE_SELECTOR = [
    "a[href]",
    "button",
    "input[type='button']",
    "input[type='submit']",
    "input[type='reset']",
    "[role='button']",
    "[onclick]"
  ].join(",");

  const getClickableTarget = (element, config) => {
    const target = element.closest(CLICKABLE_SELECTOR) || element;
    if (config.clickTargetType === "text") {
      const normalizedText = normalizeText(config.clickText || "");
      return elementContainsText(target, normalizedText) ? target : element;
    }
    return target;
  };

  const getUniqueClickTargets = (elements, config) => {
    const seen = new Set();
    const targets = [];

    elements.forEach((element) => {
      const target = getClickableTarget(element, config);
      if (!seen.has(target)) {
        seen.add(target);
        targets.push(target);
      }
    });

    return targets;
  };

  const clickElement = (element) => {
    element.scrollIntoView({ block: "center", inline: "center" });
    ["mouseover", "mousemove", "mousedown", "mouseup"].forEach((type) => {
      element.dispatchEvent(new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window
      }));
    });
    element.click();
  };

  const findConfiguredElements = (config) => {
    if (config.clickTargetType === "text") {
      return findElementsByText(config.clickText || "");
    }
    return findElements(config.clickSelector || "");
  };

  const getClickTargetLabel = (config) => {
    return config.clickTargetType === "text"
      ? `inner text "${config.clickText}"`
      : `selector "${config.clickSelector}"`;
  };

  const clickConfiguredElements = (config) => {
    if (!config?.clickAfterLoad) {
      return;
    }

    const run = () => {
      clearActiveClickTimer();
      activeClickTimer = setTimeout(() => {
        activeClickTimer = null;
        const elements = findConfiguredElements(config);
        if (!elements.length) {
          console.log(`${LOG_PREFIX} No elements found for ${getClickTargetLabel(config)}.`);
          return;
        }

        const targets = getUniqueClickTargets(elements, config);
        targets.forEach(clickElement);
        console.info(`${LOG_PREFIX} Clicked ${targets.length} matching element(s).`);
        sendMessage({ type: "POST_RELOAD_CLICK_DONE" });
      }, Math.max(0, Number(config.clickDelayMs) || 0));
    };

    if (document.readyState === "complete") {
      run();
    } else {
      window.addEventListener("load", run, { once: true });
    }
  };

  const reloadCurrentPage = async () => {
    if (!IS_TOP_FRAME) {
      return;
    }
    await sendMessage({ type: "MARK_RELOAD_FIRED" });
    window.location.reload();
  };

  const scheduleConfig = (config) => {
    clearActiveTimer();
    activeConfig = config;

    if (!IS_TOP_FRAME) {
      return;
    }

    if (!config?.enabled) {
      return;
    }

    let delayMs = 0;
    if (config.mode === "schedule") {
      delayMs = new Date(config.scheduledAt).getTime() - Date.now();
      if (!Number.isFinite(delayMs) || delayMs <= 0) {
        console.warn(`${LOG_PREFIX} The selected schedule is in the past.`);
        return;
      }
    } else if (config.mode === "countdown") {
      delayMs = Number(config.countdownMs);
      if (!Number.isFinite(delayMs) || delayMs <= 0) {
        console.warn(`${LOG_PREFIX} Countdown must be greater than 0.`);
        return;
      }
    } else {
      console.warn(`${LOG_PREFIX} Unknown mode "${config.mode}".`);
      return;
    }

    scheduleLongTimeout(reloadCurrentPage, delayMs);
    console.info(`${LOG_PREFIX} Reload scheduled in ${Math.round(delayMs / 1000)} second(s).`);
  };

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "APPLY_CONFIG") {
      clearActiveClickTimer();
      scheduleConfig(message.config);
      sendResponse({ ok: true });
      return true;
    }

    if (message.type === "STOP_TIMER") {
      clearActiveTimer();
      clearActiveClickTimer();
      if (activeConfig) {
        activeConfig = { ...activeConfig, enabled: false };
      }
      console.info(`${LOG_PREFIX} Timer stopped.`);
      sendResponse({ ok: true });
      return true;
    }

    return false;
  });

  sendMessage({ type: "GET_TAB_CONFIG" }).then((response) => {
    if (!response?.ok || !response.config) {
      return;
    }
    scheduleConfig(response.config);
    if (response.config.pendingPostReloadClick) {
      clickConfiguredElements(response.config);
    }
  });
})();
