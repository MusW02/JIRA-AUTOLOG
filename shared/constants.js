/**
 * Jira Time Tracker — Constants
 * Shared configuration and default values.
 */

const JTT_CONSTANTS = {
  // --- Status Keywords ---
  // Statuses that trigger timer START
  START_STATUSES: [
    'in progress',
    'in development',
    'in review',
    'code review',
    'review',
    'in testing',
    'in qa'
  ],

  // Statuses that trigger timer STOP
  STOP_STATUSES: [
    'done',
    'tested',
    'closed',
    'resolved',
    'released',
    'completed',
    'verified'
  ],

  // --- Storage Keys ---
  STORAGE_KEYS: {
    ACTIVE_TIMERS: 'jtt_active_timers',
    HISTORY: 'jtt_history',
    SETTINGS: 'jtt_settings',
  },

  // --- Alarm Names ---
  ALARM_TICK: 'jtt_timer_tick',

  // --- Message Actions ---
  ACTIONS: {
    START_TIMER: 'START_TIMER',
    STOP_TIMER: 'STOP_TIMER',
    PAUSE_TIMER: 'PAUSE_TIMER',
    RESUME_TIMER: 'RESUME_TIMER',
    GET_TIMER: 'GET_TIMER',
    GET_ALL_TIMERS: 'GET_ALL_TIMERS',
    GET_HISTORY: 'GET_HISTORY',
    CLEAR_HISTORY: 'CLEAR_HISTORY',
    DELETE_HISTORY_ENTRY: 'DELETE_HISTORY_ENTRY',
    TIMER_UPDATE: 'TIMER_UPDATE',
    STATUS_CHANGED: 'STATUS_CHANGED',
    GET_SETTINGS: 'GET_SETTINGS',
    SAVE_SETTINGS: 'SAVE_SETTINGS',
  },

  // --- Timer States ---
  TIMER_STATE: {
    RUNNING: 'running',
    PAUSED: 'paused',
    STOPPED: 'stopped',
  },

  // --- UI Colors ---
  COLORS: {
    RUNNING: '#00e676',
    PAUSED: '#ffab40',
    STOPPED: '#78909c',
    PRIMARY: '#6c5ce7',
    PRIMARY_LIGHT: '#a29bfe',
    SURFACE: 'rgba(30, 30, 46, 0.85)',
    SURFACE_LIGHT: 'rgba(50, 50, 70, 0.6)',
    TEXT: '#e0e0e0',
    TEXT_MUTED: '#90909a',
  },

  // --- Default Settings ---
  DEFAULT_SETTINGS: {
    autoStart: true,
    autoStop: true,
    showWidget: true,
    notifications: true,
    startStatuses: null,   // null = use defaults above
    stopStatuses: null,
    jiraBaseUrl: '',
  },

  // --- Jira URL Patterns ---
  JIRA_TICKET_REGEX: /\/browse\/([A-Z][A-Z0-9]+-\d+)/,
  JIRA_BOARD_TICKET_REGEX: /selectedIssue=([A-Z][A-Z0-9]+-\d+)/,
  JIRA_SOFTWARE_REGEX: /\/jira\/software\/.*?\/([A-Z][A-Z0-9]+-\d+)/,

  // --- API Patterns ---
  JIRA_TRANSITION_API_REGEX: /\/rest\/api\/\d+\/issue\/([A-Z][A-Z0-9]+-\d+)\/transitions/,
  JIRA_ISSUE_API_REGEX: /\/rest\/api\/\d+\/issue\/([A-Z][A-Z0-9]+-\d+)/,

  // --- History Limits ---
  MAX_HISTORY_ENTRIES: 200,
};

// Make it available in both content script and module contexts
if (typeof globalThis !== 'undefined') {
  globalThis.JTT_CONSTANTS = JTT_CONSTANTS;
}
