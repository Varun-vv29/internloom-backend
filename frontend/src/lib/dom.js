// ─── Safe templating ─────────────────────────────────────────────────────────
// html`...` escapes every interpolated value unless it is itself the result of
// html`` or raw(). Arrays are joined. null/undefined/false render as nothing.

const SAFE = Symbol('safe-html');

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const render = (value) => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  if (value && value[SAFE]) return value.html;
  return escapeHtml(value);
};

export const raw = (html) => ({ [SAFE]: true, html: String(html), toString() { return this.html; } });

export const html = (strings, ...values) => raw(
  strings.reduce((out, str, i) => out + str + (i < values.length ? render(values[i]) : ''), ''),
);

/** Replace an element's content with a template result. */
export const mount = (el, tpl) => {
  el.innerHTML = render(tpl);
  return el;
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Delegated event listener: on(root, 'click', '[data-action=x]', (e, el) => ...). */
export const on = (root, type, selector, handler) => {
  const listener = (e) => {
    const el = e.target.closest(selector);
    if (el && root.contains(el)) handler(e, el);
  };
  root.addEventListener(type, listener);
  return () => root.removeEventListener(type, listener);
};

/** Collect a form's named fields into a plain object (trimmed strings). */
export const formData = (form) => Object.fromEntries(
  [...new FormData(form).entries()].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
);

/** Only http(s) links ever reach an href; anything else becomes null. */
export const safeUrl = (url) => {
  try {
    const u = new URL(url);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

// ─── Formatting ──────────────────────────────────────────────────────────────
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const money = (n) => (n || n === 0 ? `${inr.format(n)}/mo` : 'Unpaid or not listed');

export const date = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export const ago = (d) => {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  return days < 30 ? `${days} d ago` : date(d);
};

export const daysLeft = (d) => {
  if (!d) return null;
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
};

/** "UNDER_REVIEW" → "Under review" */
export const humanize = (s) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ') : '');

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
