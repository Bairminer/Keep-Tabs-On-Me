# Keep Tabs On Me Chrome Extension

![Intro](store_assets/intro.png)

[Download from the Chrome Store!](https://chromewebstore.google.com/detail/keep-tabs-on-me/kkfmnmgjjdndpjhoepmekhcfhjojiook)

**Are you a chronic tab hoarder? Does Google Chrome consume your system memory like an all-you-can-eat buffet?**

Say hello to **Keep Tabs On Me**, the extension that literally *keeps tabs on your tabs*!

**Keep Tabs On Me** keeps your browser light, fast, and responsive by automatically maintaining a strict, customizable tab limit per window. 

### Features:
1. **Tab Queueing:** Set your tab limit (e.g., 30 tabs). When you open tab number 31, the leftmost (oldest) tab in that window is gently "pushed off the end" and closed.
2. **Closed Tab Stack:** Closed tabs aren't gone forever! Non blank tabs are pushed onto a disk-backed stack so you can restore them whenever you need.
3. **Smart Autocomplete:** When you manually close an active tab and your count drops below the limit, **Keep Tabs On Me** pops the most recently queued tab right back into the leftmost slot of your window.
4. **Time-Based Expiration:** Outdated tabs in the stack automatically expire and clean themselves up after a configurable number of days (e.g., 30 days).

### Configurable Options:
* **Custom Tab Limits:** Tailor tab count boundaries for each window.
* **Stack Duration:** Set an expiration timeframe (e.g., 1 month) to discard ancient tabs.
* **Granular Controls:** Toggle the Tab Stack or Auto-Restore on/off independently. (Disabling the stack automatically turns off the restore feature).
* **Manual Sweep:** Display a breakdown of current tab counts vs. limit, with a single button to batch-close all excess tabs as if they were pushed off.
* **One Click Clear:** Wipe your stack history clean at any time.
* **Individual Stack Deletions:** Click the trash can icon next to any closed tab in the stack to delete it without restoring it.

---

## 1. System Overview
**Keep Tabs On Me** is a Chrome extension (Manifest V3) that maintains browser speed and reduces memory footprints by enforcing tab boundaries. It implements a smart FIFO (First-In, First-Out) tab queue per window, closing the oldest tabs and storing them in an on-disk stack, allowing users to restore them when space opens up.

```
+-----------------------------------------------------------+
|                        Google Chrome                      |
+-----------------------------+-----------------------------+
                              | (Tab Events & Messaging)
                              v
+-----------------------------+-----------------------------+
|               Service Worker (background.js)              |
|                                                           |
|  * FIFO Enforcer      * Stack Restorer    * Expiry Agent  |
+--------------+-----------------------------+--------------+
               | (chrome.storage.local)      | (OnMessage API)
               v                             v
+--------------+--------------+  +-----------+--------------+
|     Local Storage (Disk)    |  |     Popup User Interface |
|                             |  |  (popup.html/js/css)     |
|  * Settings Configurations  |  |                          |
|  * Closed Tabs History Stack|  |  * Configs Editor        |
+-----------------------------+  |  * Queue Progress Bar    |
                                 |  * Click-to-Restore Stack|
                                 |  * Trash Bin Remover     |
                                 +--------------------------+
```

---

## 2. Core Logic Flows

### 2.1 Tab Count Increase (Created/Attached)
When a tab is created or dragged into a window, the background script checks if the count exceeds the window limit.

```mermaid
graph TD
    A["Tab Created or Attached"] --> B["Query all tabs in window"]
    B --> C{"Total Tabs > Limit?"}
    C -- "Yes" --> D["Identify leftmost tabs to close (lowest index first)"]
    D --> E["Exclude newly created/attached tab ID"]
    E --> F{"Stack Enabled & Tab is storeable (non-blank)?"}
    F -- "Yes" --> G["Push tab metadata onto stack"]
    F -- "No" --> H["Skip stack push"]
    G --> I["Register tab ID to exclusion list & Close tab"]
    H --> I
    I --> J["Clean stack of expired tabs"]
    C -- "No" --> K["Do nothing"]
```

### 2.2 Manual Tab Closure (Restoration)
When a tab is manually closed by the user and the count falls below the limit, the background script pops the latest item off the stack.

```mermaid
graph TD
    A["Tab Closed by User"] --> B{"Is Window Closing?"}
    B -- "Yes" --> C["Do nothing"]
    B -- "No" --> D{"Is Extension-initiated Close?"}
    D -- "Yes" --> E["Remove tab ID from exclusion list & Stop"]
    D -- "No" --> F{"Restore Enabled & Stack has items?"}
    F -- "Yes" --> G["Query remaining tabs in window"]
    G --> H{"Remaining count < Limit?"}
    H -- "Yes" --> I["Pop newest tab from stack"]
    I --> J["Recreate tab at leftmost position (index 0)"]
    H -- "No" --> K["Do nothing (limit buffer changed)"]
    F -- "No" --> K
```

---

## 3. Data Storage Models
Data is persisted on disk using `chrome.storage.local` to remain asynchronous and non-blocking.

### 3.1 Extension Settings
| Setting Name | Type | Default Value | Description |
| :--- | :--- | :--- | :--- |
| `tabLimit` | `number` | `30` | Max active tabs allowed per window. |
| `timeLimitDays`| `number` | `30` | Number of days before closed tabs expire in the stack. |
| `stackEnabled` | `boolean`| `true` | Toggle for pushing closed tabs to disk. |
| `restoreEnabled`| `boolean`| `true` | Toggle for auto-restoring tabs when count falls below limit. |

### 3.2 Tab Stack Object
Stored under the key `closedTabsStack` as a JSON array of objects:
```json
{
  "url": "https://example.com/page",
  "title": "Example Page",
  "favIconUrl": "https://example.com/favicon.ico",
  "windowId": 12345,
  "timestamp": 1782364725769
}
```

---

## 4. File Anatomy
* **[manifest.json](manifest.json):** Registers script assets, extension permissions, popup entry points, and icon scales.
* **[background.js](background.js):** Enforces FIFO queue logic, monitors manual tab closes, and manages disk storage.
* **[popup.html](popup.html) / [popup.js](popup.js):** Handles settings configuration, renders stack lists with relative times, and triggers manual restoration or trash deletions.
* **[popup.css](popup.css):** Glassmorphic dark theme styled to align with modern Chrome UI standards.
* **[icon.png](icon.png):** High-resolution icon format for toolbar visibility.
