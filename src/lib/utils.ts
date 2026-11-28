const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function escapeHtml(str: string | number | null | undefined): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Validates that a URL uses an explicit http: or https: scheme.
 */
export function sanitizeHttpUrl(url: unknown, fallback = ""): string {
  if (typeof url !== "string") return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Reject malformed or relative pseudo-protocol URLs
  }
  return fallback;
}

/**
 * Validates a plain email address without control characters or header delimiters.
 */
export function sanitizeEmail(email: unknown, fallback = ""): string {
  if (typeof email !== "string") return fallback;
  const trimmed = email.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return fallback;
  return EMAIL_PATTERN.test(trimmed) ? trimmed : fallback;
}

/**
 * Recursively detects prototype-pollution property names on parsed JSON payloads.
 */
export function hasDangerousKeys(value: unknown, seen = new Set<object>()): boolean {
  if (!value || typeof value !== "object") return false;
  if (seen.has(value)) return false;
  seen.add(value);

  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeys(item, seen));
  }

  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key)) return true;
    const child = (value as Record<string, unknown>)[key];
    if (hasDangerousKeys(child, seen)) return true;
  }
  return false;
}

/**
 * Deep-clones JSON-compatible configuration and portfolio data structures.
 */
export function deepClone<T>(value: T): T {
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : (JSON.parse(JSON.stringify(value)) as T);
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Traps Tab/Shift+Tab keyboard focus within an active modal/dialog container.
 */
export function trapFocusInContainer(
  container: HTMLElement,
  e: KeyboardEvent,
  extraElements: HTMLElement[] = []
) {
  if (e.key !== "Tab") return;

  const inside = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  const focusables = [...extraElements, ...inside].filter(
    (el) => !el.hasAttribute("disabled") && el.offsetParent !== null
  );

  if (focusables.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;

  if (e.shiftKey) {
    if (!active || active === first || !focusables.includes(active)) {
      e.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !focusables.includes(active)) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Sets or clears HTML `inert` on background chrome while an overlay dialog is open.
 */
export function setBackgroundInert(isInert: boolean, includeHeader = true) {
  const main = document.querySelector<HTMLElement>("[data-main-flow]");
  const header = document.querySelector<HTMLElement>("[data-intro-header]");
  if (main) main.inert = isInert;
  if (includeHeader && header) header.inert = isInert;
}
