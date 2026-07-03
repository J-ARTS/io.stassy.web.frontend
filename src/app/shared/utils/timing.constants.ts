/**
 * Centralized timing constants for UI animations and transitions.
 * These values ensure consistency across the application and make it easy to
 * adjust timing globally.
 *
 * Naming convention:
 * - DURATION_* = animation/transition duration
 * - DELAY_* = intentional delay before an action
 * - TIMEOUT_* = max wait time before fallback/timeout
 */

// ============================================================================
// Animation Durations (match CSS variables where possible)
// ============================================================================

/** Very fast micro-interactions (50ms) */
export const DURATION_INSTANT = 50;

/** Fast transitions - hovers, small state changes (150ms) */
export const DURATION_FAST = 150;

/** Standard transitions - modals, drawers, menus (250ms) */
export const DURATION_NORMAL = 250;

/** Modal close animation duration — matches CSS backdrop overlay fade (600ms) */
export const DURATION_MODAL_CLOSE = 600;

/** Sidebar initialization delay (300ms) */
export const DURATION_SIDEBAR_INIT = 300;

/** Slow transitions - complex animations (400ms) */
export const DURATION_SLOW = 400;

// ============================================================================
// Toast Durations
// ============================================================================

/** Default toast duration (4 seconds) */
export const TOAST_DURATION_DEFAULT = 4000;

/** Success toast duration (3 seconds) */
export const TOAST_DURATION_SUCCESS = 3000;

/** Error toast duration - longer for users to read (6 seconds) */
export const TOAST_DURATION_ERROR = 6000;

/** Warning toast duration (5 seconds) */
export const TOAST_DURATION_WARNING = 5000;

// ============================================================================
// API Simulation Delays (for mock data)
// ============================================================================

/** Simulated API call delay (500ms) */
export const API_DELAY_SHORT = 500;

/** Simulated longer API call (1000ms) */
export const API_DELAY_MEDIUM = 1000;

/** Simulated long-running operation (2000ms) */
export const API_DELAY_LONG = 2000;

// ============================================================================
// UI Feedback Delays
// ============================================================================

/** Time to show "Saved" success state before reset (1500ms) */
export const FEEDBACK_SUCCESS_DURATION = 1500;

/** Time to show action completion before closing (2000ms) */
export const FEEDBACK_CLOSE_DELAY = 2000;

/** Debounce delay for scroll syncing (50ms) */
export const DEBOUNCE_SCROLL_SYNC = 50;

/** Debounce delay for search inputs (300ms) */
export const DEBOUNCE_SEARCH = 300;

// ============================================================================
// Step-based Delays
// ============================================================================

/** Delay before auto-advancing to next step (800ms) */
export const STEP_ADVANCE_DELAY = 800;

/** Delay before success state shows (500ms) */
export const SUCCESS_STATE_DELAY = 500;

/** Delay for sequential animations in forms (300ms each) */
export const FORM_ANIMATION_STAGGER = 300;
