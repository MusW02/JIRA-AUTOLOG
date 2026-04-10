/**
 * Jira Time Tracker — Shared Utilities
 */

const JTT_UTILS = {
  /**
   * Format milliseconds into a human-readable time string.
   * @param {number} ms - Milliseconds
   * @param {boolean} [compact=false] - If true, use short format (1h 2m 3s)
   * @returns {string}
   */
  formatTime(ms, compact = false) {
    if (ms < 0) ms = 0;
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (compact) {
      if (hours > 0) return `${hours}h ${minutes}m`;
      if (minutes > 0) return `${minutes}m ${seconds}s`;
      return `${seconds}s`;
    }

    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  },

  /**
   * Format milliseconds into Jira worklog format (e.g., "2h 30m").
   * @param {number} ms
   * @returns {string}
   */
  formatJiraTime(ms) {
    const totalMinutes = Math.round(ms / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h`;
    if (minutes > 0) return `${minutes}m`;
    return '1m'; // minimum
  },

  /**
   * Parse a Jira ticket key from a URL.
   * @param {string} url
   * @returns {string|null}
   */
  parseTicketKey(url) {
    if (!url) return null;

    // Try /browse/PROJ-123
    let match = url.match(JTT_CONSTANTS.JIRA_TICKET_REGEX);
    if (match) return match[1];

    // Try ?selectedIssue=PROJ-123
    match = url.match(JTT_CONSTANTS.JIRA_BOARD_TICKET_REGEX);
    if (match) return match[1];

    // Try /jira/software/.../PROJ-123
    match = url.match(JTT_CONSTANTS.JIRA_SOFTWARE_REGEX);
    if (match) return match[1];

    return null;
  },

  /**
   * Check if a status matches any keyword in a list.
   * @param {string} status
   * @param {string[]} keywords
   * @returns {boolean}
   */
  matchesStatus(status, keywords) {
    if (!status) return false;
    const normalized = status.toLowerCase().trim();
    return keywords.some(keyword => normalized === keyword || normalized.includes(keyword));
  },

  /**
   * Calculate elapsed time for a timer object.
   * @param {object} timer
   * @returns {number} elapsed time in ms
   */
  getElapsedTime(timer) {
    if (!timer) return 0;
    let elapsed = timer.elapsed || 0;
    if (timer.status === JTT_CONSTANTS.TIMER_STATE.RUNNING && timer.lastResumedAt) {
      elapsed += Date.now() - timer.lastResumedAt;
    }
    return elapsed;
  },

  /**
   * Generate a unique ID.
   * @returns {string}
   */
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
  },

  /**
   * Format a date to a readable string.
   * @param {number|string} timestamp
   * @returns {string}
   */
  formatDate(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const isYesterday = date.toDateString() === yesterday.toDateString();

    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (isToday) return `Today at ${timeStr}`;
    if (isYesterday) return `Yesterday at ${timeStr}`;
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ` at ${timeStr}`;
  },

  /**
   * Debounce a function.
   */
  debounce(fn, delay) {
    let timeoutId;
    return function (...args) {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => fn.apply(this, args), delay);
    };
  },
};

if (typeof globalThis !== 'undefined') {
  globalThis.JTT_UTILS = JTT_UTILS;
}
