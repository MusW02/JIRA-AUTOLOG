/**
 * Jira Time Tracker — Options Page Script
 * Manages settings, export, and reset functionality.
 */

const C = JTT_CONSTANTS;
const U = JTT_UTILS;
const ACTIONS = C.ACTIONS;

// ── DOM Elements ────────────────────────────────────────────────────────

const els = {
  autoStart: document.getElementById('auto-start'),
  autoStop: document.getElementById('auto-stop'),
  showWidget: document.getElementById('show-widget'),
  notifications: document.getElementById('notifications'),
  startStatuses: document.getElementById('start-statuses'),
  stopStatuses: document.getElementById('stop-statuses'),
  exportBtn: document.getElementById('export-btn'),
  resetBtn: document.getElementById('reset-btn'),
  saveStatus: document.getElementById('save-status'),
};

// ── Load Settings ───────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', loadSettings);

async function loadSettings() {
  try {
    const response = await chrome.runtime.sendMessage({ action: ACTIONS.GET_SETTINGS });
    const settings = response || C.DEFAULT_SETTINGS;

    els.autoStart.checked = settings.autoStart !== false;
    els.autoStop.checked = settings.autoStop !== false;
    els.showWidget.checked = settings.showWidget !== false;
    els.notifications.checked = settings.notifications !== false;

    if (settings.startStatuses) {
      els.startStatuses.value = settings.startStatuses.join(', ');
    } else {
      els.startStatuses.value = '';
      els.startStatuses.placeholder = C.START_STATUSES.join(', ');
    }

    if (settings.stopStatuses) {
      els.stopStatuses.value = settings.stopStatuses.join(', ');
    } else {
      els.stopStatuses.value = '';
      els.stopStatuses.placeholder = C.STOP_STATUSES.join(', ');
    }
  } catch (e) {
    console.error('[JTT Options] Failed to load settings:', e);
  }
}

// ── Auto-save on change ─────────────────────────────────────────────────

const saveDebounced = U.debounce(saveSettings, 500);

// Toggles
[els.autoStart, els.autoStop, els.showWidget, els.notifications].forEach((el) => {
  el.addEventListener('change', saveDebounced);
});

// Text inputs
[els.startStatuses, els.stopStatuses].forEach((el) => {
  el.addEventListener('input', saveDebounced);
});

async function saveSettings() {
  const startStatusVal = els.startStatuses.value.trim();
  const stopStatusVal = els.stopStatuses.value.trim();

  const settings = {
    autoStart: els.autoStart.checked,
    autoStop: els.autoStop.checked,
    showWidget: els.showWidget.checked,
    notifications: els.notifications.checked,
    startStatuses: startStatusVal
      ? startStatusVal.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
      : null,
    stopStatuses: stopStatusVal
      ? stopStatusVal.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
      : null,
  };

  try {
    await chrome.runtime.sendMessage({
      action: ACTIONS.SAVE_SETTINGS,
      payload: settings,
    });
    showSaveStatus();
  } catch (e) {
    console.error('[JTT Options] Failed to save settings:', e);
  }
}

function showSaveStatus() {
  els.saveStatus.classList.add('visible');
  setTimeout(() => els.saveStatus.classList.remove('visible'), 2000);
}

// ── Export CSV ───────────────────────────────────────────────────────────

els.exportBtn.addEventListener('click', async () => {
  try {
    const response = await chrome.runtime.sendMessage({ action: ACTIONS.GET_HISTORY });
    const history = response?.history || [];

    if (history.length === 0) {
      alert('No history to export.');
      return;
    }

    const csvHeader = 'Ticket Key,Title,Time (formatted),Time (minutes),Started,Stopped\n';
    const csvRows = history.map((entry) => {
      const mins = Math.round(entry.totalTime / 60000);
      const started = new Date(entry.startedAt).toISOString();
      const stopped = new Date(entry.stoppedAt).toISOString();
      const title = `"${(entry.ticketTitle || '').replace(/"/g, '""')}"`;
      return `${entry.ticketKey},${title},${U.formatTime(entry.totalTime, true)},${mins},${started},${stopped}`;
    });

    const csv = csvHeader + csvRows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `jira-time-tracker-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error('[JTT Options] Export failed:', e);
    alert('Failed to export history.');
  }
});

// ── Reset All Data ──────────────────────────────────────────────────────

els.resetBtn.addEventListener('click', async () => {
  if (!confirm('This will delete ALL timers, history, and reset settings. Are you sure?')) {
    return;
  }

  try {
    await chrome.storage.local.set({
      [C.STORAGE_KEYS.SETTINGS]: { ...C.DEFAULT_SETTINGS },
      [C.STORAGE_KEYS.ACTIVE_TIMERS]: {},
      [C.STORAGE_KEYS.HISTORY]: [],
    });
    loadSettings();
    showSaveStatus();
  } catch (e) {
    console.error('[JTT Options] Reset failed:', e);
    alert('Failed to reset data.');
  }
});
