const keyForTab = (tabId) => `tab:${tabId}`;

const getTabConfig = async (tabId) => {
  const key = keyForTab(tabId);
  const stored = await chrome.storage.local.get(key);
  return stored[key] || null;
};

const saveTabConfig = async (tabId, config) => {
  await chrome.storage.local.set({ [keyForTab(tabId)]: config });
  return config;
};

const clearTabConfig = async (tabId) => {
  await chrome.storage.local.remove(keyForTab(tabId));
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message.type === "GET_TAB_CONFIG") {
      const tabId = message.tabId || sender.tab?.id;
      sendResponse({ ok: true, config: tabId ? await getTabConfig(tabId) : null });
      return;
    }

    if (message.type === "SAVE_TAB_CONFIG") {
      const { tabId, config } = message;
      await saveTabConfig(tabId, config);
      try {
        await chrome.tabs.sendMessage(tabId, { type: "APPLY_CONFIG", config });
      } catch (error) {
        await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          files: ["content.js"]
        });
        await chrome.tabs.sendMessage(tabId, { type: "APPLY_CONFIG", config });
      }
      sendResponse({ ok: true, config });
      return;
    }

    if (message.type === "STOP_TAB_CONFIG") {
      const { tabId } = message;
      const current = (await getTabConfig(tabId)) || {};
      const stopped = { ...current, enabled: false };
      await saveTabConfig(tabId, stopped);
      try {
        await chrome.tabs.sendMessage(tabId, { type: "STOP_TIMER" });
      } catch (error) {
        // The tab may not have a content script yet. Persisted state is still stopped.
      }
      sendResponse({ ok: true, config: stopped });
      return;
    }

    if (message.type === "MARK_RELOAD_FIRED") {
      const tabId = sender.tab?.id;
      if (tabId) {
        const current = (await getTabConfig(tabId)) || {};
        const shouldContinue = current.mode === "countdown" && current.loop;
        const hasClickTarget = current.clickTargetType === "text"
          ? Boolean(current.clickText?.trim())
          : Boolean(current.clickSelector?.trim());
        await saveTabConfig(tabId, {
          ...current,
          enabled: shouldContinue,
          lastReloadAt: new Date().toISOString(),
          pendingPostReloadClick: Boolean(current.clickAfterLoad && hasClickTarget)
        });
      }
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "POST_RELOAD_CLICK_DONE") {
      const tabId = sender.tab?.id;
      if (tabId) {
        const current = (await getTabConfig(tabId)) || {};
        await saveTabConfig(tabId, {
          ...current,
          pendingPostReloadClick: false,
          lastPostReloadClickAt: new Date().toISOString()
        });
      }
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false, error: "Unknown message type." });
  })().catch((error) => {
    sendResponse({ ok: false, error: error.message });
  });

  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  clearTabConfig(tabId);
});
