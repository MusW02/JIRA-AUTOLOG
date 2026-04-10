/**
 * Jira Time Tracker — Popup Script
 * Manages the extension popup UI: active timers, history, settings.
 */

const C = JTT_CONSTANTS;
const U = JTT_UTILS;
const ACTIONS = C.ACTIONS;

let tickIntervals = {};

// ── Initialization ──────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  setupTabs();
  setupSettings();
  setupClearHistory();
  loadTimers();
  loadHistory();
  startLiveTick();
});

// ── Tab Navigation ──────────────────────────────────────────────────────

function setupTabs() {
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      // Deactivate all
      tabs.forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));

      // Activate selected
      tab.classList.add('active');
      const tabId = tab.dataset.tab;
      document.getElementById(`tab-${tabId}`).classList.add('active');

      if (tabId === 'history') loadHistory();
    });
  });
}

// ── Settings Link ───────────────────────────────────────────────────────

function setupSettings() {
  document.getElementById('settings-btn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

// ── Load Active Timers ──────────────────────────────────────────────────

async function loadTimers() {
  try {
    const response = await chrome.runtime.sendMessage({
      action: ACTIONS.GET_ALL_TIMERS,
    });

    const timers = response?.timers || {};
    renderTimers(timers);
  } catch (e) {
    console.error('[JTT Popup] Failed to load timers:', e);
  }
}

function renderTimers(timers) {
  const list = document.getElementById('timer-list');
  const emptyState = document.getElementById('no-timers');
  const entries = Object.values(timers);

  if (entries.length === 0) {
    list.innerHTML = '';
    emptyState.style.display = '';
    return;
  }

  emptyState.style.display = 'none';
  list.innerHTML = entries.map((timer) => createTimerCard(timer)).join('');
  attachTimerEvents(list);
}

function createTimerCard(timer) {
  const elapsed = U.getElapsedTime(timer);
  const isRunning = timer.status === C.TIMER_STATE.RUNNING;
  const isPaused = timer.status === C.TIMER_STATE.PAUSED;
  const statusClass = isRunning ? 'running' : 'paused';

  return `
    <div class="timer-card" data-ticket="${timer.ticketKey}">
      <div class="timer-card-header">
        <div class="timer-indicator ${statusClass}"></div>
        <span class="timer-ticket-key">${timer.ticketKey}</span>
        <span class="timer-status-badge ${statusClass}">${isRunning ? 'Running' : 'Paused'}</span>
      </div>
      <div class="timer-ticket-title" title="${escapeHtml(timer.ticketTitle)}">${escapeHtml(timer.ticketTitle)}</div>
      <div class="timer-time" data-started="${timer.lastResumedAt || ''}" data-elapsed="${timer.elapsed || 0}" data-status="${timer.status}">
        ${U.formatTime(elapsed)}
      </div>
      <div class="timer-controls">
        ${isPaused ? `
          <button class="timer-btn play" data-action="resume" data-ticket="${timer.ticketKey}" title="Resume">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
          </button>
        ` : `
          <button class="timer-btn pause" data-action="pause" data-ticket="${timer.ticketKey}" title="Pause">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
          </button>
        `}
        <button class="timer-btn stop" data-action="stop" data-ticket="${timer.ticketKey}" title="Stop & Save">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>
        </button>
      </div>
    </div>
  `;
}

function attachTimerEvents(list) {
  list.querySelectorAll('.timer-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const ticketKey = btn.dataset.ticket;

      const actionMap = {
        resume: ACTIONS.RESUME_TIMER,
        pause: ACTIONS.PAUSE_TIMER,
        stop: ACTIONS.STOP_TIMER,
      };

      await chrome.runtime.sendMessage({
        action: actionMap[action],
        payload: { ticketKey },
      });

      // Refresh
      setTimeout(loadTimers, 200);
      if (action === 'stop') {
        setTimeout(loadHistory, 300);
      }
    });
  });
}

// ── Live Timer Tick ─────────────────────────────────────────────────────

function startLiveTick() {
  setInterval(() => {
    document.querySelectorAll('.timer-time').forEach((el) => {
      const status = el.dataset.status;
      if (status !== C.TIMER_STATE.RUNNING) return;

      const baseElapsed = parseInt(el.dataset.elapsed) || 0;
      const lastResumed = parseInt(el.dataset.started) || 0;
      const now = Date.now();
      const elapsed = baseElapsed + (lastResumed ? now - lastResumed : 0);
      el.textContent = U.formatTime(elapsed);
    });
  }, 1000);
}

// ── Load History ────────────────────────────────────────────────────────

async function loadHistory() {
  try {
    const response = await chrome.runtime.sendMessage({
      action: ACTIONS.GET_HISTORY,
    });

    const history = response?.history || [];
    renderHistory(history);
  } catch (e) {
    console.error('[JTT Popup] Failed to load history:', e);
  }
}

function renderHistory(history) {
  const list = document.getElementById('history-list');
  const emptyState = document.getElementById('no-history');
  const header = document.getElementById('history-header');
  const count = document.getElementById('history-count');

  if (history.length === 0) {
    list.innerHTML = '';
    emptyState.style.display = '';
    header.style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  header.style.display = '';
  count.textContent = `${history.length} entries`;

  list.innerHTML = history.map((entry) => createHistoryCard(entry)).join('');
  attachHistoryEvents(list);
}

function createHistoryCard(entry) {
  const timeFormatted = U.formatTime(entry.totalTime, true);
  const jiraTime = U.formatJiraTime(entry.totalTime);
  const dateFormatted = U.formatDate(entry.stoppedAt);

  return `
    <div class="history-card" data-id="${entry.id}">
      <div class="history-info">
        <div class="history-ticket">${entry.ticketKey}</div>
        <div class="history-title" title="${escapeHtml(entry.ticketTitle)}">${escapeHtml(entry.ticketTitle)}</div>
        <div class="history-date">${dateFormatted}</div>
      </div>
      <div class="history-time" title="Copy: ${jiraTime}">${timeFormatted}</div>
      <button class="history-copy-btn" data-jira-time="${jiraTime}" title="Copy Jira time format">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
        </svg>
      </button>
      <button class="history-delete-btn" data-id="${entry.id}" title="Delete">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  `;
}

function attachHistoryEvents(list) {
  // Copy buttons
  list.querySelectorAll('.history-copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.dataset.jiraTime;
      try {
        await navigator.clipboard.writeText(text);
        btn.classList.add('copied');
        setTimeout(() => btn.classList.remove('copied'), 1500);
      } catch (e) {
        // Fallback
        const input = document.createElement('input');
        input.value = text;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
        btn.classList.add('copied');
        setTimeout(() => btn.classList.remove('copied'), 1500);
      }
    });
  });

  // Delete buttons
  list.querySelectorAll('.history-delete-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      await chrome.runtime.sendMessage({
        action: ACTIONS.DELETE_HISTORY_ENTRY,
        payload: { id },
      });
      loadHistory();
    });
  });
}

// ── Clear History ───────────────────────────────────────────────────────

function setupClearHistory() {
  document.getElementById('clear-history-btn').addEventListener('click', async () => {
    if (confirm('Clear all history? This cannot be undone.')) {
      await chrome.runtime.sendMessage({ action: ACTIONS.CLEAR_HISTORY });
      loadHistory();
    }
  });
}

// ── Helpers ─────────────────────────────────────────────────────────────

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
