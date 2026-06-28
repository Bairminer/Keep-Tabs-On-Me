// Popup JS for Keep Tabs On Me Extension

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const tabCountDisplay = document.getElementById('tab-count-display');
  const progressBar = document.getElementById('progress-bar');
  const statusMessage = document.getElementById('status-message');
  const btnCloseExcess = document.getElementById('btn-close-excess');
  
  const stackCountBadge = document.getElementById('stack-count-badge');
  const emptyStackMsg = document.getElementById('empty-stack-msg');
  const stackList = document.getElementById('stack-list');
  const btnClearStack = document.getElementById('btn-clear-stack');
  const btnShowMore = document.getElementById('btn-show-more');
  
  const inputTabLimit = document.getElementById('input-tab-limit');
  const inputTimeLimit = document.getElementById('input-time-limit');
  const toggleStackEnabled = document.getElementById('toggle-stack-enabled');
  const toggleRestoreEnabled = document.getElementById('toggle-restore-enabled');
  const toggleRestoreContainer = toggleRestoreEnabled.closest('.setting-item');

  let currentWindowId = null;
  let stackDisplayLimit = 10;

  // Initialize: get current window id and render UI
  chrome.windows.getCurrent((window) => {
    currentWindowId = window.id;
    updateUI();
  });

  // Listen for storage changes to keep popup synchronized
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local') {
      updateUI();
    }
  });

  // Update popup UI
  function updateUI() {
    chrome.storage.local.get([
      'tabLimit',
      'timeLimitDays',
      'stackEnabled',
      'restoreEnabled',
      'closedTabsStack'
    ], (data) => {
      const tabLimit = data.tabLimit !== undefined ? data.tabLimit : 30;
      const timeLimitDays = data.timeLimitDays !== undefined ? data.timeLimitDays : 30;
      const stackEnabled = data.stackEnabled !== undefined ? data.stackEnabled : true;
      const restoreEnabled = data.restoreEnabled !== undefined ? data.restoreEnabled : true;
      const stack = data.closedTabsStack || [];

      // Update input fields
      inputTabLimit.value = tabLimit;
      inputTimeLimit.value = timeLimitDays;
      toggleStackEnabled.checked = stackEnabled;
      toggleRestoreEnabled.checked = restoreEnabled;

      // Handle disabled state for restore toggle
      if (stackEnabled) {
        toggleRestoreContainer.classList.remove('disabled');
        toggleRestoreEnabled.disabled = false;
      } else {
        toggleRestoreContainer.classList.add('disabled');
        toggleRestoreEnabled.disabled = true;
      }

      // Query tabs in the current window
      if (currentWindowId !== null) {
        chrome.tabs.query({ windowId: currentWindowId }, (tabs) => {
          const tabCount = tabs.length;
          tabCountDisplay.textContent = `${tabCount} / ${tabLimit}`;

          // Update progress bar
          const percentage = Math.min((tabCount / tabLimit) * 100, 100);
          progressBar.style.width = `${percentage}%`;

          // Handle warning/excess state
          if (tabCount > tabLimit) {
            progressBar.classList.add('excess');
            statusMessage.textContent = `Excess tabs detected! (${tabCount - tabLimit} over limit)`;
            statusMessage.classList.add('warning');
            btnCloseExcess.classList.remove('hidden');
          } else {
            progressBar.classList.remove('excess');
            statusMessage.textContent = 'All good! Tabs are within the limit.';
            statusMessage.classList.remove('warning');
            btnCloseExcess.classList.add('hidden');
          }
        });
      }

      // Update stack badge
      stackCountBadge.textContent = stack.length;

      // Render stack items
      stackList.innerHTML = '';
      if (stack.length === 0) {
        emptyStackMsg.classList.remove('hidden');
        btnShowMore.classList.add('hidden');
      } else {
        emptyStackMsg.classList.add('hidden');
        
        // Show up to stackDisplayLimit items, newest on top
        const recentStack = [...stack].reverse().slice(0, stackDisplayLimit);
        
        recentStack.forEach((item, index) => {
          const li = document.createElement('li');
          li.className = 'stack-list-item';
          
          // Reconstruct array index in original stack
          const originalIndex = stack.length - 1 - index;
          
          // Main link to restore tab
          const a = document.createElement('a');
          a.className = 'stack-item';
          a.href = '#';
          a.title = 'Click to restore this tab';
          
          a.addEventListener('click', (e) => {
            e.preventDefault();
            restoreSpecificTab(originalIndex);
          });

          const meta = document.createElement('div');
          meta.className = 'stack-item-meta';

          // Favicon or placeholder
          if (item.favIconUrl && !item.favIconUrl.startsWith('chrome://')) {
            const img = document.createElement('img');
            img.src = item.favIconUrl;
            img.className = 'favicon-img';
            img.onerror = () => {
              // Fallback to placeholder if icon fails to load
              img.replaceWith(createPlaceholder());
            };
            meta.appendChild(img);
          } else {
            meta.appendChild(createPlaceholder());
          }

          // Title
          const titleSpan = document.createElement('span');
          titleSpan.className = 'stack-item-title';
          titleSpan.textContent = item.title || item.url || 'Untitled';
          titleSpan.title = `${item.title}\n${item.url}`;
          meta.appendChild(titleSpan);

          a.appendChild(meta);

          // Timestamp
          const timeSpan = document.createElement('span');
          timeSpan.className = 'stack-item-time';
          timeSpan.textContent = getRelativeTime(item.timestamp);
          a.appendChild(timeSpan);

          li.appendChild(a);

          // Delete button (trash can)
          const deleteBtn = document.createElement('button');
          deleteBtn.className = 'btn-delete-item';
          deleteBtn.title = 'Remove from stack';
          deleteBtn.innerHTML = `<svg class="icon" viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>`;
          deleteBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            deleteSpecificTab(originalIndex);
          });
          li.appendChild(deleteBtn);

          stackList.appendChild(li);
        });

        // Show/hide "Show More" button based on stack size
        if (stack.length > stackDisplayLimit) {
          btnShowMore.classList.remove('hidden');
          btnShowMore.textContent = `Show More (+${stack.length - stackDisplayLimit} more)`;
        } else {
          btnShowMore.classList.add('hidden');
        }
      }
    });
  }

  // Restore a specific tab from stack by index when clicked (open at rightmost)
  function restoreSpecificTab(index) {
    chrome.storage.local.get(['closedTabsStack'], (data) => {
      let stack = data.closedTabsStack || [];
      if (index >= 0 && index < stack.length) {
        const item = stack.splice(index, 1)[0];
        chrome.storage.local.set({ closedTabsStack: stack }, () => {
          chrome.tabs.query({ windowId: currentWindowId }, (tabs) => {
            chrome.tabs.create({
              windowId: currentWindowId,
              url: item.url,
              index: tabs.length,
              active: true
            });
          });
        });
      }
    });
  }

  // Delete a specific tab from stack by index (trash can button click)
  function deleteSpecificTab(index) {
    chrome.storage.local.get(['closedTabsStack'], (data) => {
      let stack = data.closedTabsStack || [];
      if (index >= 0 && index < stack.length) {
        stack.splice(index, 1);
        chrome.storage.local.set({ closedTabsStack: stack });
      }
    });
  }

  // Create a default favicon placeholder
  function createPlaceholder() {
    const div = document.createElement('div');
    div.className = 'favicon-placeholder';
    return div;
  }

  // Relative time string helper
  function getRelativeTime(timestamp) {
    const diff = Date.now() - timestamp;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 10) return 'Just now';
    if (seconds < 60) return `${seconds}s ago`;
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  }

  // Event Listeners for settings changes
  inputTabLimit.addEventListener('change', () => {
    let value = parseInt(inputTabLimit.value, 10);
    if (isNaN(value) || value < 1) value = 1;
    chrome.storage.local.set({ tabLimit: value });
  });

  inputTimeLimit.addEventListener('change', () => {
    let value = parseInt(inputTimeLimit.value, 10);
    if (isNaN(value) || value < 1) value = 1;
    chrome.storage.local.set({ timeLimitDays: value });
  });

  toggleStackEnabled.addEventListener('change', () => {
    const enabled = toggleStackEnabled.checked;
    const updates = { stackEnabled: enabled };
    
    // Auto-disable restore feature if stack feature is disabled
    if (!enabled) {
      updates.restoreEnabled = false;
      toggleRestoreEnabled.checked = false;
    }
    
    chrome.storage.local.set(updates);
  });

  toggleRestoreEnabled.addEventListener('change', () => {
    chrome.storage.local.set({ restoreEnabled: toggleRestoreEnabled.checked });
  });

  // Action: Close excess tabs
  btnCloseExcess.addEventListener('click', () => {
    if (currentWindowId !== null) {
      chrome.runtime.sendMessage({
        action: 'closeExcessTabs',
        windowId: currentWindowId
      }, (response) => {
        if (response && response.success) {
          updateUI();
        }
      });
    }
  });

  // Action: Clear stack
  btnClearStack.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear the closed tab stack?')) {
      chrome.storage.local.set({ closedTabsStack: [] });
    }
  });

  // Action: Show more tabs in stack history
  btnShowMore.addEventListener('click', () => {
    stackDisplayLimit += 10;
    updateUI();
  });
});
