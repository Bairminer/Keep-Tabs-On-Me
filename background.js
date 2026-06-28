// Background script for Keep Tabs On Me Extension

const extensionClosedTabIds = new Set();

// Clean up old tabs from stack on startup
chrome.runtime.onStartup.addListener(() => {
  cleanOldTabsFromStack();
});

chrome.runtime.onInstalled.addListener(() => {
  // Initialize defaults if they don't exist
  chrome.storage.local.get([
    'tabLimit',
    'timeLimitDays',
    'stackEnabled',
    'restoreEnabled',
    'closedTabsStack'
  ], (data) => {
    const updates = {};
    if (data.tabLimit === undefined) updates.tabLimit = 30;
    if (data.timeLimitDays === undefined) updates.timeLimitDays = 30; // 1 month default
    if (data.stackEnabled === undefined) updates.stackEnabled = true;
    if (data.restoreEnabled === undefined) updates.restoreEnabled = true;
    if (data.closedTabsStack === undefined) updates.closedTabsStack = [];
    
    if (Object.keys(updates).length > 0) {
      chrome.storage.local.set(updates);
    }
  });
  cleanOldTabsFromStack();
});

// Helper function to clean up tabs older than the limit from the stack
function cleanOldTabsFromStack() {
  chrome.storage.local.get(['timeLimitDays', 'closedTabsStack'], (data) => {
    const timeLimitDays = data.timeLimitDays !== undefined ? data.timeLimitDays : 30;
    let stack = data.closedTabsStack || [];
    const now = Date.now();
    const cutoff = now - (timeLimitDays * 24 * 60 * 60 * 1000);
    
    const initialLength = stack.length;
    stack = stack.filter(tab => tab.timestamp > cutoff);
    
    if (stack.length !== initialLength) {
      chrome.storage.local.set({ closedTabsStack: stack });
    }
  });
}

// Check if tab is storeable in the stack (non-blank)
function isTabStoreable(tab) {
  const url = tab.url || tab.pendingUrl || '';
  if (!url) return false;
  if (url.startsWith('chrome://newtab') || url.startsWith('about:blank') || url === 'chrome://newtab/') {
    return false;
  }
  return true;
}

// Handle tab count increase (created or attached)
function handleTabCountIncrease(windowId, triggeringTabId) {
  chrome.storage.local.get([
    'tabLimit',
    'stackEnabled',
    'timeLimitDays',
    'closedTabsStack'
  ], (data) => {
    const tabLimit = data.tabLimit !== undefined ? data.tabLimit : 30;
    const stackEnabled = data.stackEnabled !== undefined ? data.stackEnabled : true;
    const timeLimitDays = data.timeLimitDays !== undefined ? data.timeLimitDays : 30;
    
    chrome.tabs.query({ windowId: windowId }, (tabs) => {
      // Only close leftmost tabs if we exceed the limit
      if (tabs.length > tabLimit) {
        const excessCount = tabs.length - tabLimit;
        
        // Find the leftmost tabs to close, excluding the triggering tab
        const tabsToClose = [];
        for (const t of tabs) {
          if (t.id === triggeringTabId) continue;
          tabsToClose.push(t);
          if (tabsToClose.length === excessCount) break;
        }
        
        let stack = data.closedTabsStack || [];
        
        tabsToClose.forEach(tab => {
          if (stackEnabled && isTabStoreable(tab)) {
            stack.push({
              url: tab.url || tab.pendingUrl || 'chrome://newtab/',
              title: tab.title || 'New Tab',
              favIconUrl: tab.favIconUrl || '',
              windowId: tab.windowId,
              timestamp: Date.now()
            });
          }
          extensionClosedTabIds.add(tab.id);
          chrome.tabs.remove(tab.id);
        });
        
        if (stackEnabled) {
          // Keep stack clean
          const now = Date.now();
          const cutoff = now - (timeLimitDays * 24 * 60 * 60 * 1000);
          stack = stack.filter(item => item.timestamp > cutoff);
          chrome.storage.local.set({ closedTabsStack: stack });
        }
      }
    });
  });
}

// Listen for new tab creation
chrome.tabs.onCreated.addListener((tab) => {
  // Check if we should enforce limit in this window, ignoring the new tab itself
  handleTabCountIncrease(tab.windowId, tab.id);
});

// Listen for tab attachments (dragged into a window)
chrome.tabs.onAttached.addListener((tabId, attachInfo) => {
  handleTabCountIncrease(attachInfo.newWindowId, tabId);
});

// Listen for tab closure
chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  // If the window is closing, don't trigger restoration
  if (removeInfo.isWindowClosing) {
    extensionClosedTabIds.delete(tabId);
    return;
  }
  
  // If the extension itself closed the tab, we don't restore anything
  if (extensionClosedTabIds.has(tabId)) {
    extensionClosedTabIds.delete(tabId);
    return;
  }
  
  // Tab closed manually by the user
  chrome.storage.local.get([
    'tabLimit',
    'restoreEnabled',
    'closedTabsStack'
  ], (data) => {
    const restoreEnabled = data.restoreEnabled !== undefined ? data.restoreEnabled : true;
    if (!restoreEnabled) return;
    
    const tabLimit = data.tabLimit !== undefined ? data.tabLimit : 30;
    let stack = data.closedTabsStack || [];
    if (stack.length === 0) return;
    
    chrome.tabs.query({ windowId: removeInfo.windowId }, (tabs) => {
      // If count of open tabs in this window is below limit, restore the most recent tab
      if (tabs.length < tabLimit) {
        const restoredTab = stack.pop();
        chrome.storage.local.set({ closedTabsStack: stack }, () => {
          chrome.tabs.create({
            windowId: removeInfo.windowId,
            url: restoredTab.url,
            index: 0,
            active: false
          });
        });
      }
    });
  });
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'closeExcessTabs') {
    const windowId = request.windowId;
    chrome.storage.local.get([
      'tabLimit',
      'stackEnabled',
      'timeLimitDays',
      'closedTabsStack'
    ], (data) => {
      const tabLimit = data.tabLimit !== undefined ? data.tabLimit : 30;
      const stackEnabled = data.stackEnabled !== undefined ? data.stackEnabled : true;
      const timeLimitDays = data.timeLimitDays !== undefined ? data.timeLimitDays : 30;
      
      chrome.tabs.query({ windowId: windowId }, (tabs) => {
        if (tabs.length > tabLimit) {
          const excessCount = tabs.length - tabLimit;
          const tabsToClose = tabs.slice(0, excessCount);
          
          let stack = data.closedTabsStack || [];
          
          const closePromises = [];

          tabsToClose.forEach(tab => {
            if (stackEnabled && isTabStoreable(tab)) {
              stack.push({
                url: tab.url || tab.pendingUrl || 'chrome://newtab/',
                title: tab.title || 'New Tab',
                favIconUrl: tab.favIconUrl || '',
                windowId: tab.windowId,
                timestamp: Date.now()
              });
            }
            extensionClosedTabIds.add(tab.id);
            closePromises.push(chrome.tabs.remove(tab.id).catch(() => {}));
          });
          
          const finalizeResponse = () => {
            sendResponse({ success: true, closedCount: excessCount });
          };
          
          Promise.all(closePromises).then(() => {
            if (stackEnabled) {
              const now = Date.now();
              const cutoff = now - (timeLimitDays * 24 * 60 * 60 * 1000);
              stack = stack.filter(item => item.timestamp > cutoff);
              chrome.storage.local.set({ closedTabsStack: stack }, finalizeResponse);
            } else {
              finalizeResponse();
            }
          });
        } else {
          sendResponse({ success: false, reason: 'No excess tabs' });
        }
      });
    });
    return true; // Keep message channel open for async response
  }
});
