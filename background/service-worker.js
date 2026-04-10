/**
 * Jira Time Tracker — Background Service Worker
 * Manages timer state, storage, alarms, and messaging.
 */

// ── Import shared modules ───────────────────────────────────────────────
importScripts('../shared/constants.js', '../shared/utils.js');

const C = JTT_CONSTANTS;
const U = JTT_UTILS;
const ACTIONS = C.ACTIONS;

// ── Initialization ──────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // Set default settings
    await chrome.storage.local.set({
      [C.STORAGE_KEYS.SETTINGS]: { ...C.DEFAULT_SETTINGS },
      [C.STORAGE_KEYS.ACTIVE_TIMERS]: {},
      [C.STORAGE_KEYS.HISTORY]: [],
    });
    console.log('[JTT] Extension installed, defaults set.');
  }

  // Start the tick alarm (fires every 1 second via a workaround — alarms min is 0.5 min,
  // so we use 0.5 for periodic and rely on the popup/widget for live display)
  chrome.alarms.create(C.ALARM_TICK, { periodInMinutes: 0.5 });
});

// ── Alarm Handler (periodic badge/state update) ─────────────────────────

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === C.ALARM_TICK) {
    await updateBadge();
  }
});

// ── Message Handler ─────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((err) => {
      console.error('[JTT] Message error:', err);
      sendResponse({ error: err.message });
    });
  return true; // keep the message channel open for async response
});

async function handleMessage(message, sender) {
  const { action, payload } = message;

  switch (action) {
    case ACTIONS.START_TIMER:
      return await startTimer(payload);

    case ACTIONS.STOP_TIMER:
      return await stopTimer(payload.ticketKey);

    case ACTIONS.PAUSE_TIMER:
      return await pauseTimer(payload.ticketKey);

    case ACTIONS.RESUME_TIMER:
      return await resumeTimer(payload.ticketKey);

    case ACTIONS.GET_TIMER:
      return await getTimer(payload.ticketKey);

    case ACTIONS.GET_ALL_TIMERS:
      return await getAllTimers();

    case ACTIONS.GET_HISTORY:
      return await getHistory();

    case ACTIONS.CLEAR_HISTORY:
      return await clearHistory();

    case ACTIONS.DELETE_HISTORY_ENTRY:
      return await deleteHistoryEntry(payload.id);

    case ACTIONS.STATUS_CHANGED:
      return await handleStatusChange(payload);

    case ACTIONS.GET_SETTINGS:
      return await getSettings();

    case ACTIONS.SAVE_SETTINGS:
      return await saveSettings(payload);

    default:
      return { error: 'Unknown action: ' + action };
  }
}

// ── Timer Operations ────────────────────────────────────────────────────

async function startTimer({ ticketKey, ticketTitle }) {
  const timers = await loadTimers();

  // If timer already exists and is running, do nothing
  if (timers[ticketKey] && timers[ticketKey].status === C.TIMER_STATE.RUNNING) {
    return { timer: timers[ticketKey], alreadyRunning: true };
  }

  const now = Date.now();
  timers[ticketKey] = {
    ticketKey,
    ticketTitle: ticketTitle || ticketKey,
    status: C.TIMER_STATE.RUNNING,
    startedAt: timers[ticketKey]?.startedAt || now,
    lastResumedAt: now,
    elapsed: timers[ticketKey]?.elapsed || 0,
    createdAt: timers[ticketKey]?.createdAt || now,
  };

  await saveTimers(timers);
  await updateBadge();
  await notify(`Timer started for ${ticketKey}`, ticketTitle || ticketKey);
  broadcastTimerUpdate(ticketKey, timers[ticketKey]);

  return { timer: timers[ticketKey] };
}

async function stopTimer(ticketKey) {
  const timers = await loadTimers();
  const timer = timers[ticketKey];

  if (!timer) {
    return { error: 'No timer found for ' + ticketKey };
  }

  // Calculate final elapsed time
  let totalElapsed = timer.elapsed || 0;
  if (timer.status === C.TIMER_STATE.RUNNING && timer.lastResumedAt) {
    totalElapsed += Date.now() - timer.lastResumedAt;
  }

  // Minimum 60 seconds to log (Jira requires at least 1m)
  const timeToLog = Math.max(totalElapsed, 60000);

  // Auto-log work to Jira
  const logResult = await logWorkToJira(ticketKey, timeToLog, timer.startedAt);

  // Save to history
  const historyEntry = {
    id: U.generateId(),
    ticketKey: timer.ticketKey,
    ticketTitle: timer.ticketTitle,
    totalTime: totalElapsed,
    startedAt: timer.startedAt,
    stoppedAt: Date.now(),
    logged: logResult.success,
    logError: logResult.error || null,
  };

  await addToHistory(historyEntry);

  // Remove active timer
  delete timers[ticketKey];
  await saveTimers(timers);
  await updateBadge();

  const timeStr = U.formatTime(totalElapsed, true);
  if (logResult.success) {
    await notify(
      `${ticketKey} — ${timeStr} logged ✓`,
      `Work logged automatically to Jira.`
    );
  } else {
    await notify(
      `${ticketKey} — ${timeStr} tracked`,
      `Auto-log failed: ${logResult.error}. Time saved to history.`
    );
  }

  broadcastTimerUpdate(ticketKey, null);
  return { historyEntry };
}

/**
 * Log work to Jira via REST API using the browser's active session.
 * Executes a fetch in the Jira tab so we get same-origin cookies.
 */
async function logWorkToJira(ticketKey, timeMs, startedAt) {
  const timeSpentSeconds = Math.round(timeMs / 1000);

  console.log(`[JTT] Logging ${timeSpentSeconds}s (${U.formatTime(timeMs, true)}) to ${ticketKey}...`);

  try {
    // Find an active Jira tab to execute the API call from
    const tabs = await chrome.tabs.query({ url: '*://*.atlassian.net/*' });
    if (tabs.length === 0) {
      return { success: false, error: 'No Jira tab open' };
    }

    const jiraTab = tabs[0];

    // Execute fetch in the context of the Jira tab (same-origin cookies)
    const results = await chrome.scripting.executeScript({
      target: { tabId: jiraTab.id },
      func: async (ticketKey, timeSpentSeconds) => {
        // Try API v2 first (more widely supported), then v3
        const apis = ['/rest/api/2', '/rest/api/3'];

        for (const api of apis) {
          try {
            // Use simple "timeSpent" string format (e.g., "1h 30m") — most compatible
            const hours = Math.floor(timeSpentSeconds / 3600);
            const minutes = Math.floor((timeSpentSeconds % 3600) / 60);
            let timeSpent = '';
            if (hours > 0) timeSpent += `${hours}h `;
            if (minutes > 0) timeSpent += `${minutes}m`;
            if (!timeSpent) timeSpent = '1m'; // minimum

            const body = {
              timeSpent: timeSpent.trim(),
              comment: 'Time automatically logged by Jira Time Tracker extension.',
            };

            console.log(`[JTT-tab] Trying ${api}/issue/${ticketKey}/worklog with timeSpent="${body.timeSpent}"`);

            const response = await fetch(`${api}/issue/${ticketKey}/worklog`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-Atlassian-Token': 'no-check',
              },
              body: JSON.stringify(body),
            });

            if (response.ok) {
              const data = await response.json();
              console.log(`[JTT-tab] Worklog created successfully (id: ${data.id})`);
              return { success: true, id: data.id, api };
            } else {
              const errorText = await response.text();
              console.warn(`[JTT-tab] ${api} failed (${response.status}):`, errorText.substring(0, 300));

              // If it's a 404 or 405, try next API version
              if (response.status === 404 || response.status === 405) continue;

              // For other errors, return the error
              return { success: false, error: `HTTP ${response.status}: ${errorText.substring(0, 200)}` };
            }
          } catch (e) {
            console.warn(`[JTT-tab] ${api} error:`, e.message);
            continue;
          }
        }

        return { success: false, error: 'All API versions failed' };
      },
      args: [ticketKey, timeSpentSeconds],
    });

    const result = results?.[0]?.result;
    if (result?.success) {
      console.log(`[JTT] ✓ Work logged for ${ticketKey} via ${result.api}`);
      return { success: true };
    } else {
      console.log(`[JTT] ✗ Work log failed for ${ticketKey}:`, result?.error);
      return { success: false, error: result?.error || 'Unknown error' };
    }
  } catch (e) {
    console.error('[JTT] logWorkToJira error:', e);
    return { success: false, error: e.message };
  }
}

async function pauseTimer(ticketKey) {
  const timers = await loadTimers();
  const timer = timers[ticketKey];

  if (!timer || timer.status !== C.TIMER_STATE.RUNNING) {
    return { error: 'Timer not running for ' + ticketKey };
  }

  // Accumulate elapsed time
  if (timer.lastResumedAt) {
    timer.elapsed = (timer.elapsed || 0) + (Date.now() - timer.lastResumedAt);
  }

  timer.status = C.TIMER_STATE.PAUSED;
  timer.lastResumedAt = null;

  await saveTimers(timers);
  await updateBadge();
  broadcastTimerUpdate(ticketKey, timer);

  return { timer };
}

async function resumeTimer(ticketKey) {
  const timers = await loadTimers();
  const timer = timers[ticketKey];

  if (!timer || timer.status !== C.TIMER_STATE.PAUSED) {
    return { error: 'Timer not paused for ' + ticketKey };
  }

  timer.status = C.TIMER_STATE.RUNNING;
  timer.lastResumedAt = Date.now();

  await saveTimers(timers);
  await updateBadge();
  broadcastTimerUpdate(ticketKey, timer);

  return { timer };
}

async function getTimer(ticketKey) {
  const timers = await loadTimers();
  const timer = timers[ticketKey] || null;
  return { timer };
}

async function getAllTimers() {
  const timers = await loadTimers();
  return { timers };
}

// ── Status Change Handler ───────────────────────────────────────────────

async function handleStatusChange({ ticketKey, ticketTitle, newStatus, oldStatus }) {
  const settings = await getSettings();
  const startStatuses = settings.startStatuses || C.START_STATUSES;
  const stopStatuses = settings.stopStatuses || C.STOP_STATUSES;

  const isStart = U.matchesStatus(newStatus, startStatuses);
  const isStop = U.matchesStatus(newStatus, stopStatuses);

  console.log(`[JTT] Status change: ${ticketKey} → "${newStatus}" (start=${isStart}, stop=${isStop})`);

  if (isStart && settings.autoStart !== false) {
    return await startTimer({ ticketKey, ticketTitle });
  }

  if (isStop && settings.autoStop !== false) {
    return await stopTimer(ticketKey);
  }

  return { ignored: true, reason: `Status "${newStatus}" did not match start or stop keywords.` };
}

// ── History Operations ──────────────────────────────────────────────────

async function getHistory() {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.HISTORY);
  return { history: data[C.STORAGE_KEYS.HISTORY] || [] };
}

async function addToHistory(entry) {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.HISTORY);
  const history = data[C.STORAGE_KEYS.HISTORY] || [];

  history.unshift(entry);

  // Trim to max
  if (history.length > C.MAX_HISTORY_ENTRIES) {
    history.length = C.MAX_HISTORY_ENTRIES;
  }

  await chrome.storage.local.set({ [C.STORAGE_KEYS.HISTORY]: history });
}

async function clearHistory() {
  await chrome.storage.local.set({ [C.STORAGE_KEYS.HISTORY]: [] });
  return { success: true };
}

async function deleteHistoryEntry(id) {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.HISTORY);
  let history = data[C.STORAGE_KEYS.HISTORY] || [];
  history = history.filter(e => e.id !== id);
  await chrome.storage.local.set({ [C.STORAGE_KEYS.HISTORY]: history });
  return { success: true };
}

// ── Settings ────────────────────────────────────────────────────────────

async function getSettings() {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.SETTINGS);
  return data[C.STORAGE_KEYS.SETTINGS] || { ...C.DEFAULT_SETTINGS };
}

async function saveSettings(newSettings) {
  const current = await getSettings();
  const merged = { ...current, ...newSettings };
  await chrome.storage.local.set({ [C.STORAGE_KEYS.SETTINGS]: merged });
  return { settings: merged };
}

// ── Storage Helpers ─────────────────────────────────────────────────────

async function loadTimers() {
  const data = await chrome.storage.local.get(C.STORAGE_KEYS.ACTIVE_TIMERS);
  return data[C.STORAGE_KEYS.ACTIVE_TIMERS] || {};
}

async function saveTimers(timers) {
  await chrome.storage.local.set({ [C.STORAGE_KEYS.ACTIVE_TIMERS]: timers });
}

// ── Badge ───────────────────────────────────────────────────────────────

async function updateBadge() {
  const timers = await loadTimers();
  const runningCount = Object.values(timers).filter(
    (t) => t.status === C.TIMER_STATE.RUNNING
  ).length;

  if (runningCount > 0) {
    chrome.action.setBadgeText({ text: String(runningCount) });
    chrome.action.setBadgeBackgroundColor({ color: '#00e676' });
  } else {
    const pausedCount = Object.values(timers).filter(
      (t) => t.status === C.TIMER_STATE.PAUSED
    ).length;
    if (pausedCount > 0) {
      chrome.action.setBadgeText({ text: String(pausedCount) });
      chrome.action.setBadgeBackgroundColor({ color: '#ffab40' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }
}

// ── Notifications ───────────────────────────────────────────────────────

async function notify(title, message) {
  const settings = await getSettings();
  if (settings.notifications === false) return;

  // Just log to console — no desktop popup
  console.log(`[JTT] ${title}: ${message}`);
}

// ── Broadcast to all tabs ───────────────────────────────────────────────

function broadcastTimerUpdate(ticketKey, timer) {
  chrome.tabs.query({ url: '*://*.atlassian.net/*' }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, {
        action: ACTIONS.TIMER_UPDATE,
        payload: { ticketKey, timer },
      }).catch(() => { /* tab might not have content script */ });
    }
  });
}

console.log('[JTT] Service worker loaded.');
