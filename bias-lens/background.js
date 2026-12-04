// Clicking the toolbar icon opens the side panel.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => {});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "bias-lens-selection",
      title: "Check selected text with Bias Lens",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "bias-lens-page",
      title: "Check this article with Bias Lens",
      contexts: ["page"],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  // Must run first, while Chrome still counts this as a user action.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  chrome.storage.session.set({
    pendingRequest: {
      mode: info.menuItemId === "bias-lens-selection" ? "selection" : "page",
      selectionText: info.selectionText || "",
      tabId: tab.id,
      at: Date.now(),
    },
  });
});
