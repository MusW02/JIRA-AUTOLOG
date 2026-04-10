/**
 * Jira Time Tracker — Early Injector
 * This script runs at document_start (before Jira loads)
 * to intercept fetch/XHR calls for transition detection.
 */

(function () {
  'use strict';

  // ── Intercept fetch BEFORE Jira caches it ───────────────────────────
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      const method = args[1]?.method?.toUpperCase() || 'GET';

      // Detect transition API calls (status changes via drag-drop or button)
      if (url.includes('/transitions') && method === 'POST') {
        const match = url.match(/\/issue\/([A-Z][A-Z0-9]+-\d+)\/transitions/);
        if (match) {
          // Fire a custom event that the main content script will listen for
          window.dispatchEvent(new CustomEvent('jtt-transition', {
            detail: { ticketKey: match[1], url, method }
          }));
        }
      }
    } catch (e) { /* never break Jira */ }
    return response;
  };

  // ── Intercept XHR ───────────────────────────────────────────────────
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._jttUrl = url;
    this._jttMethod = method;
    return origOpen.call(this, method, url, ...rest);
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    this.addEventListener('load', function () {
      try {
        const url = this._jttUrl || '';
        if (url.includes('/transitions') && this._jttMethod?.toUpperCase() === 'POST' && this.status >= 200 && this.status < 300) {
          const match = url.match(/\/issue\/([A-Z][A-Z0-9]+-\d+)\/transitions/);
          if (match) {
            window.dispatchEvent(new CustomEvent('jtt-transition', {
              detail: { ticketKey: match[1], url, method: 'POST' }
            }));
          }
        }
      } catch (e) { /* silent */ }
    });
    return origSend.call(this, body);
  };

  console.log('[JTT] Early interceptor loaded (before Jira)');
})();
