<div align="center">

# ⏱ Jira AutoLog

**Automatically track and log time on Jira tickets — zero manual effort.**

A browser extension that watches your Jira scrum board, starts a timer when you drag a ticket to "In Progress", and auto-logs the time to Jira when you move it to "Done".

[![Chrome](https://img.shields.io/badge/Chrome-Extension-4285F4?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/)
[![Edge](https://img.shields.io/badge/Edge-Extension-0078D7?logo=microsoftedge&logoColor=white)](https://www.microsoft.com/edge)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-green)](https://developer.chrome.com/docs/extensions/mv3/)
[![Jira Cloud](https://img.shields.io/badge/Jira-Cloud-0052CC?logo=jirasoftware&logoColor=white)](https://www.atlassian.com/software/jira)

</div>

---

## 🎯 Problem

Developers waste time manually tracking and entering work hours between status transitions on Jira (e.g., from "In Progress" to "Done"). This is error-prone and interrupts workflow.

## ✅ Solution

**Jira AutoLog** runs silently in the background. When you drag a card on the scrum board:

1. **To "In Progress"** → Timer starts automatically
2. **To "Done"** → Timer stops and work is logged to Jira instantly

No popups. No manual entry. No interruptions.

---

## 🚀 Features

- **🔄 Automatic Detection** — Detects card movements on the scrum board via API polling + network interception
- **⏱ Auto Timer** — Starts/stops timer based on status transitions
- **📝 Auto Worklog** — Posts tracked time to Jira's worklog API automatically
- **📋 History** — View all tracked tickets with time spent in the extension popup
- **📋 Copy Time** — One-click copy in Jira format (e.g., `2h 30m`)
- **📤 CSV Export** — Download full tracking history from settings
- **⚙️ Configurable** — Customize which statuses trigger start/stop
- **🔕 Silent** — No floating widgets or popups; runs entirely in the background
- **🔒 No API Token Needed** — Uses your existing Jira browser session

---

## 📦 Installation

### Chrome / Edge / Brave / Opera

1. **Download** — Clone this repo or download the ZIP:
   ```bash
   git clone https://github.com/MusW02/jira-autolog.git
   ```

2. **Load the extension**:
   - Open `chrome://extensions` (or `edge://extensions` for Edge)
   - Enable **Developer mode** (toggle in top-right corner)
   - Click **"Load unpacked"**
   - Select the `jira-autolog` folder

3. **Done** — Navigate to your Jira scrum board and start working!

---

## 🎮 How It Works

### On the Scrum Board

```
┌──────────┐      ┌──────────────┐      ┌──────────┐
│  TO DO   │      │ IN PROGRESS  │      │   DONE   │
│          │────▶│               │────▶│          │
│          │      │  ⏱ Timer    │      │  📝 Work │
│          │      │  starts!     │      │  logged! │
└──────────┘      └──────────────┘      └──────────┘
```

1. The extension scans all tickets visible on the board
2. Every 5 seconds, it checks each ticket's status via the Jira API
3. When a status changes to a **start status** → timer begins
4. When a status changes to a **stop status** → timer stops and work is auto-logged
5. A network interceptor (injected before Jira loads) also provides instant detection on drag-drop

### Timer States

| Status Transition | Action |
|:--|:--|
| Any → **In Progress** | ⏱ Timer starts |
| In Progress → **In Review** | Timer keeps running |
| In Review → **Done** | ⏱ Timer stops + work logged |
| To Do → **Code Review** | ⏱ Timer starts |
| Code Review → **Closed** | ⏱ Timer stops + work logged |

---

## ⚙️ Default Status Keywords

### Start Statuses (trigger timer start):
`In Progress` · `In Development` · `In Review` · `Code Review` · `Review` · `In Testing` · `In QA`

### Stop Statuses (trigger timer stop + log work):
`Done` · `Tested` · `Closed` · `Resolved` · `Released` · `Completed` · `Verified`

> 💡 **Customize these** in the extension options: right-click the icon → Options.

---

## 🔍 Viewing Tracked Time

### Extension Popup
Click the extension icon → **History** tab shows all completed timers with:
- Ticket key & title
- Time spent
- Date completed
- Copy button (Jira format)

### Jira Worklog
Open any tracked ticket → **Work Log** section shows the auto-logged entry with comment:
> *"Time automatically logged by Jira Time Tracker extension."*

### CSV Export
Right-click icon → **Options** → **Export CSV**

---

## 🏗 Architecture

```
┌──────────────────────────────────────────────────────┐
│                    JIRA TAB                           │
│                                                       │
│  ┌─────────────────┐    ┌─────────────────────────┐   │
│  │  interceptor.js  │    │      content.js        │   │
│  │  (document_start)│    │    (document_idle)     │   │
│  │                  │    │                        │   │
│  │  Intercepts      │───▶│  Polls ticket statuses │  │
│  │  fetch/XHR       │    │  via Jira REST API     │   │
│  │  before Jira     │    │  every 5 seconds       │   │
│  └─────────────────┘    └───────────┬─────────────┘   │
│                                     │                 │
└─────────────────────────────────────┼─────────────────┘
                                      │ chrome.runtime
                                      │ .sendMessage()
                              ┌───────▼───────────┐
                              │  service-worker.js │
                              │                    │
                              │  • Timer state     │
                              │  • Start/stop      │
                              │  • Auto-log work   │
                              │  • Storage         │
                              │  • Badge updates   │
                              └───────┬────────────┘
                                      │
                              ┌───────▼────────────┐
                              │ chrome.storage.local│
                              │                    │
                              │  • Active timers   │
                              │  • History         │
                              │  • Settings        │
                              └────────────────────┘
```

---

## 📂 Project Structure

```
jira-autolog/
├── manifest.json                 # Manifest V3 config
├── background/
│   └── service-worker.js         # Timer state machine, auto-log, storage
├── content/
│   ├── interceptor.js            # Early fetch/XHR hook (document_start)
│   ├── content.js                # Status polling, board watcher
│   └── widget.css                # (Reserved for future UI)
├── popup/
│   ├── popup.html                # Extension popup — timers & history
│   ├── popup.css                 # Dark theme popup styles
│   └── popup.js                  # Popup logic
├── options/
│   ├── options.html              # Settings page
│   ├── options.css               # Settings styles
│   └── options.js                # Settings logic, CSV export
├── shared/
│   ├── constants.js              # Status keywords, storage keys, config
│   └── utils.js                  # Time formatting, parsing helpers
├── assets/
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
└── README.md
```

---

## 🔐 Permissions

| Permission | Why |
|:--|:--|
| `storage` | Save timers, history, and settings locally |
| `alarms` | Periodic badge updates |
| `scripting` | Execute worklog API call in the Jira tab context |
| `activeTab` | Access the active Jira tab |
| `host_permissions: *.atlassian.net` | Content scripts and API access on Jira Cloud |

> ⚠️ **No data leaves your browser.** The extension only communicates with your Jira instance using your existing session cookies. No external servers, no analytics, no tracking.

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## 🗺 Roadmap

- [ ] Firefox support (Manifest V3)
- [ ] Auto-log with API token (for offline/background logging)
- [ ] Configurable worklog comments
- [ ] Time tracking across multiple browser sessions
- [ ] Team dashboard / time reports
- [ ] Slack notifications on timer stop

---

<div align="center">

**Built to save developer time, one Jira ticket at a time.** ⚡

</div>
