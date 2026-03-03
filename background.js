// Background Script for CCW Comment Manager

let attachedTabs = new Set();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'debuggerClick') {
    handleDebuggerClick(sender.tab.id, request.x, request.y)
      .then(() => sendResponse({ success: true }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true; // Keep channel open for async response
  }
});

async function handleDebuggerClick(tabId, x, y) {
  const target = { tabId: tabId };
  
  // 1. Ensure debugger is attached
  if (!attachedTabs.has(tabId)) {
    try {
      await chrome.debugger.attach(target, "1.3");
      attachedTabs.add(tabId);
      
      // Detach when tab is closed or navigated to avoid stale state
      chrome.tabs.onRemoved.addListener(onTabRemoved);
      chrome.debugger.onDetach.addListener(onDebuggerDetached);
    } catch (e) {
      if (!e.message.includes("Already attached")) {
        throw e;
      }
      attachedTabs.add(tabId); // It was attached by something else or previous session
    }
  }

  // 2. Dispatch Mouse Events
  try {
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: x,
      y: y,
      button: "left",
      clickCount: 1
    });
    
    await new Promise(r => setTimeout(r, 50)); // Small delay between press and release

    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: x,
      y: y,
      button: "left",
      clickCount: 1
    });

  } catch (e) {
    console.error("Debugger command failed", e);
    throw e;
  }
}

function onTabRemoved(tabId) {
  attachedTabs.delete(tabId);
}

function onDebuggerDetached(source, reason) {
  attachedTabs.delete(source.tabId);
}
