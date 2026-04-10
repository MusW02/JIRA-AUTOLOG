/**
 * Jira Time Tracker — Content Script
 * Detects status changes on the Jira board (drag-drop) and ticket views.
 * Uses TWO detection methods:
 *   1. Early-injected fetch interceptor (catches API transition calls)
 *   2. Periodic API polling (fallback, 100% reliable)
 * 
 * When timer stops, work is logged automatically via Jira REST API.
 * No floating widget — runs silently.
 */

(function () {
  'use strict';

  if (window.__jttContentLoaded) return;
  window.__jttContentLoaded = true;

  const C = JTT_CONSTANTS;
  const U = JTT_UTILS;
  const ACTIONS = C.ACTIONS;

  // Track which tickets we're watching and their last known status
  let watchedTickets = {};  // { ticketKey: lastStatus }
  let pollInterval = null;

  // ── Initialization ──────────────────────────────────────────────────

  function init() {
    console.log('[JTT] Content script loaded.');

    // Listen for transition events from the early interceptor
    window.addEventListener('jtt-transition', onTransitionEvent);

    // Hook SPA navigation
    hookNavigation();

    // Start watching the current page
    onPageChange();
  }

  // ── SPA Navigation ──────────────────────────────────────────────────

  function hookNavigation() {
    const origPush = history.pushState;
    const origReplace = history.replaceState;
    history.pushState = function (...a) { origPush.apply(this, a); setTimeout(onPageChange, 800); };
    history.replaceState = function (...a) { origReplace.apply(this, a); setTimeout(onPageChange, 800); };
    window.addEventListener('popstate', () => setTimeout(onPageChange, 800));
  }

  let lastUrl = '';
  function onPageChange() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;

    console.log('[JTT] Page changed:', location.href);

    // Stop previous polling
    if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }

    // Determine page type and start appropriate watching
    if (isBoardPage()) {
      console.log('[JTT] Board page detected — starting board watcher');
      startBoardWatcher();
    } else {
      const ticketKey = U.parseTicketKey(location.href);
      if (ticketKey) {
        console.log(`[JTT] Ticket page detected: ${ticketKey}`);
        startTicketWatcher(ticketKey);
      }
    }
  }

  function isBoardPage() {
    const url = location.href;
    return /\/boards?\//.test(url) ||    // /board/ or /boards/
           /\/boards?\b/.test(url) ||     // /board or /boards at end
           /rapidView/.test(url) ||       // Classic board
           /\/backlog\b/.test(url) ||     // Backlog view
           /\/software\//.test(url);      // Any Jira Software page (boards, sprints)
  }

  // ── Method 1: Listen for intercepted transition API calls ──────────

  function onTransitionEvent(e) {
    const { ticketKey } = e.detail;
    console.log(`[JTT] Transition API intercepted for ${ticketKey}`);

    // After Jira processes the transition, check the new status via API
    setTimeout(() => checkTicketStatusViaAPI(ticketKey), 2000);
  }

  // ── Method 2: Board Watcher — Periodic API polling ─────────────────
  // Extracts all ticket keys visible on the board, then polls their
  // statuses via the Jira API every 5 seconds.

  function startBoardWatcher() {
    // Initial scan after DOM settles
    setTimeout(scanBoardAndPoll, 3000);

    // Re-scan periodically (new tickets may appear, cards may move)
    pollInterval = setInterval(scanBoardAndPoll, 5000);
  }

  function scanBoardAndPoll() {
    // Extract all ticket keys visible on the page
    const keys = extractTicketKeysFromPage();

    if (keys.length === 0) {
      console.log('[JTT] No ticket keys found on page');
      return;
    }

    // Poll statuses for all visible tickets
    keys.forEach(key => {
      checkTicketStatusViaAPI(key);
    });
  }

  /**
   * Extract all Jira ticket keys from the current page DOM.
   */
  function extractTicketKeysFromPage() {
    const keys = new Set();

    // Method 1: Links to /browse/PROJ-123
    document.querySelectorAll('a[href*="/browse/"]').forEach(a => {
      const match = a.href.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/);
      if (match) keys.add(match[1]);
    });

    // Method 2: data-testid containing ticket keys
    document.querySelectorAll('[data-testid]').forEach(el => {
      const testId = el.getAttribute('data-testid');
      const match = testId.match(/([A-Z][A-Z0-9]+-\d+)/);
      if (match) keys.add(match[1]);
    });

    // Method 3: data-rbd-draggable-id (board cards)
    document.querySelectorAll('[data-rbd-draggable-id]').forEach(el => {
      const id = el.getAttribute('data-rbd-draggable-id');
      const match = id.match(/([A-Z][A-Z0-9]+-\d+)/);
      if (match) keys.add(match[1]);
    });

    // Method 4: Classic board
    document.querySelectorAll('[data-issue-key]').forEach(el => {
      const key = el.getAttribute('data-issue-key');
      if (key) keys.add(key);
    });

    // Method 5: Text content matching PROJ-123 pattern in card-like elements
    document.querySelectorAll('[class*="card"], [class*="Card"], .ghx-issue').forEach(el => {
      const text = el.textContent || '';
      const matches = text.match(/\b[A-Z][A-Z0-9]+-\d+\b/g);
      if (matches) matches.forEach(m => keys.add(m));
    });

    return Array.from(keys);
  }

  // ── Ticket View Watcher ─────────────────────────────────────────────

  function startTicketWatcher(ticketKey) {
    // Check immediately and then every 3 seconds
    checkTicketStatusViaAPI(ticketKey);
    pollInterval = setInterval(() => checkTicketStatusViaAPI(ticketKey), 3000);
  }

  // ── Core: Check ticket status via Jira REST API ─────────────────────
  // This is the MOST RELIABLE method — directly asks Jira what the status is.

  async function checkTicketStatusViaAPI(ticketKey) {
    try {
      const resp = await fetch(`/rest/api/2/issue/${ticketKey}?fields=status,summary`, {
        credentials: 'same-origin',
        headers: { 'Accept': 'application/json' },
      });

      if (!resp.ok) return;

      const data = await resp.json();
      const currentStatus = data.fields?.status?.name;
      const ticketTitle = data.fields?.summary || ticketKey;

      if (!currentStatus) return;

      const previousStatus = watchedTickets[ticketKey];

      if (previousStatus === undefined) {
        // First time seeing this ticket — just record it
        watchedTickets[ticketKey] = currentStatus;
        console.log(`[JTT] Tracking ${ticketKey}: "${currentStatus}"`);
        return;
      }

      if (currentStatus !== previousStatus) {
        console.log(`[JTT] ✦ STATUS CHANGED: ${ticketKey} "${previousStatus}" → "${currentStatus}"`);
        watchedTickets[ticketKey] = currentStatus;

        // Send to background for timer management
        chrome.runtime.sendMessage({
          action: ACTIONS.STATUS_CHANGED,
          payload: {
            ticketKey,
            ticketTitle,
            newStatus: currentStatus,
            oldStatus: previousStatus,
          },
        });
      }
    } catch (e) {
      // Silently fail — might be rate-limited or network issue
    }
  }

  // ── Start ───────────────────────────────────────────────────────────

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
