import { html, raw, mount, $, humanize } from '../lib/dom.js';

// ─── Icons (inline, stroke = currentColor) ───────────────────────────────────
const ICONS = {
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  spark: '<path d="M12 3v5m0 8v5M3 12h5m8 0h5M6 6l3 3m6 6 3 3M18 6l-3 3m-6 6-3 3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  briefcase: '<path d="M3 8h18v12H3z"/><path d="M8 8V5h8v3M3 13h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c2.5 0 4.5 1.5 5.5 4.5"/>',
  logout: '<path d="M14 4h6v16h-6M3 12h12m-4-4 4 4-4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12.5 5 5 11-11"/>',
  menu: '<path d="M3 7h18M3 12h18M3 17h18"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  building: '<path d="M4 21V4h10v17M14 9h6v12M7.5 8h3M7.5 12h3M7.5 16h3M17 13h0M17 17h0"/>',
};

export const icon = (name, size = 18) => raw(
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true">${ICONS[name] || ''}</svg>`,
);

/** The wordmark: a tiny 3×3 weave plus the name. */
export const logo = (href = '#/') => html`
  <a class="logo" href="${href}" aria-label="InternLoom home">
    <svg class="logo-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 6h20M2 12h20M2 18h20" stroke="currentColor" stroke-width="2"/>
      <path d="M6 2v20M12 2v20M18 2v20" stroke="var(--mint)" stroke-width="2" stroke-dasharray="4 2"/>
    </svg>
    <span>InternLoom</span>
  </a>`;

// ─── Buttons ─────────────────────────────────────────────────────────────────
/** Notched button. variant: mint | slate | ghost | danger. */
export const button = (label, { variant = 'mint', type = 'button', attrs = '', size = '', iconName } = {}) => html`
  <button type="${type}" class="btn btn-${variant} ${size ? `btn-${size}` : ''}" ${raw(attrs)}>
    ${iconName ? icon(iconName, 16) : ''}<span>${label}</span>
  </button>`;

// ─── Status ──────────────────────────────────────────────────────────────────
const STATUS_TONE = {
  DRAFT: 'muted', ACTIVE: 'mint', CLOSED: 'slate',
  SUBMITTED: 'muted', UNDER_REVIEW: 'blue', SHORTLISTED: 'pink', ACCEPTED: 'mint', REJECTED: 'coral', WITHDRAWN: 'slate',
};
export const statusPill = (status) => html`<span class="pill pill-${STATUS_TONE[status] || 'muted'}">${humanize(status)}</span>`;

/** Score 0–100 as a woven bar: 20 threads, lit up to the score. */
export const scoreMeter = (score, { label = 'Match' } = {}) => {
  const lit = Math.round(score / 5);
  const tone = score >= 75 ? 'high' : score >= 55 ? 'mid' : 'low';
  return html`
    <div class="score score-${tone}" role="img" aria-label="${label} score ${score} out of 100">
      <span class="score-num">${score}</span>
      <span class="score-threads" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => raw(`<i class="${i < lit ? 'on' : ''}"></i>`))}</span>
    </div>`;
};

export const skillChips = (skills = [], { matched = [], missing = [] } = {}) => {
  const m = new Set(matched.map((s) => s.toLowerCase()));
  const x = new Set(missing.map((s) => s.toLowerCase()));
  return html`<ul class="chips">${skills.map((s) => {
    const k = s.toLowerCase();
    const cls = m.has(k) ? 'chip chip-have' : x.has(k) ? 'chip chip-missing' : 'chip';
    const hint = m.has(k) ? 'You have this skill' : x.has(k) ? 'You don’t list this skill yet' : '';
    return html`<li class="${cls}" ${hint ? raw(`title="${hint}"`) : ''}>${s}</li>`;
  })}</ul>`;
};

// ─── Empty, loading, error ───────────────────────────────────────────────────
export const empty = (title, body, action = '') => html`
  <div class="empty">
    <div class="empty-weave" aria-hidden="true"></div>
    <h3>${title}</h3>
    <p>${body}</p>
    ${action}
  </div>`;

export const skeleton = (rows = 3) => html`
  <div class="skeleton" aria-busy="true" aria-label="Loading">
    ${Array.from({ length: rows }, () => raw('<div class="skeleton-row"></div>'))}
  </div>`;

export const errorBox = (message, retryAttr = 'data-action="retry"') => html`
  <div class="error-box" role="alert">
    <p>${message}</p>
    <button class="link-btn" ${raw(retryAttr)}>Try again</button>
  </div>`;

/** Inline form alert. */
export const alertBox = (message, tone = 'error') => (message
  ? html`<div class="alert alert-${tone}" role="${tone === 'error' ? 'alert' : 'status'}">${message === 'Validation failed' ? 'Fix the highlighted fields, then try again.' : message}</div>`
  : '');

/** Field-level errors from the API: [{ field, message }] → shown under the field. */
export const showFieldErrors = (form, fields = []) => {
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  form.querySelectorAll('[aria-describedby^="err-"]').forEach((el) => el.removeAttribute('aria-describedby'));
  let first = null;
  fields.forEach(({ field, message }) => {
    const input = form.querySelector(`[name="${field.split('.')[0]}"]`);
    if (!input) return;
    // A tag editor's real input is hidden: mark and focus its visible box instead.
    const tags = input.closest('.tag-input');
    const target = tags || input;
    const focusable = tags ? tags.querySelector('input[type=text]') : input;
    target.setAttribute('aria-invalid', 'true');
    const note = document.createElement('p');
    note.className = 'field-error';
    note.id = `err-${field.replace(/\W/g, '-')}`;
    note.textContent = message.charAt(0).toUpperCase() + message.slice(1);
    focusable.setAttribute('aria-describedby', note.id);
    input.closest('.field')?.append(note);
    first ||= focusable;
  });
  first?.focus();
};

/**
 * Section navigation rendered as links (each filter is its own URL).
 * items: [[href, label, isCurrent]]
 */
export const navTabs = (label, items, { sub = false } = {}) => html`
  <nav class="tabs ${sub ? 'tabs-sub' : ''}" aria-label="${label}">
    ${items.map(([href, text, current]) => html`<a href="${href}" ${current ? raw('aria-current="page"') : ''}>${text}</a>`)}
  </nav>`;

// ─── Pagination ──────────────────────────────────────────────────────────────
export const pager = (meta) => {
  if (!meta || meta.totalPages <= 1) return '';
  return html`
    <nav class="pager" aria-label="Pagination">
      <button class="btn btn-ghost btn-sm" data-page="${meta.page - 1}" ${meta.page <= 1 ? raw('disabled') : ''}>Previous</button>
      <span class="mono">Page ${meta.page} of ${meta.totalPages}</span>
      <button class="btn btn-ghost btn-sm" data-page="${meta.page + 1}" ${meta.page >= meta.totalPages ? raw('disabled') : ''}>Next</button>
    </nav>`;
};

// ─── Toasts ──────────────────────────────────────────────────────────────────
export const toast = (message, tone = 'ok') => {
  let region = $('#toasts');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toasts';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.textContent = message;
  region.append(el);
  setTimeout(() => el.classList.add('leaving'), 3600);
  setTimeout(() => el.remove(), 4000);
};

// ─── Dialogs ─────────────────────────────────────────────────────────────────
/**
 * Open a modal <dialog>. `content` is a template; `onMount(dialog, close)` wires it.
 * Resolves with whatever is passed to close(value).
 */
export const openDialog = ({ title, content, wide = false, onMount }) => new Promise((resolveDialog) => {
  const dialog = document.createElement('dialog');
  dialog.className = `dialog ${wide ? 'dialog-wide' : ''}`;
  mount(dialog, html`
    <div class="dialog-head">
      <h2>${title}</h2>
      <button class="icon-btn" data-close aria-label="Close">${icon('close')}</button>
    </div>
    <div class="dialog-body">${content}</div>`);
  document.body.append(dialog);

  let result;
  const close = (value) => { result = value; if (dialog.open) dialog.close(); };
  // Navigating away (Back, a link) closes the dialog instead of leaving it over a new page.
  const onNav = () => close();
  window.addEventListener('hashchange', onNav, { once: true });
  dialog.addEventListener('close', () => window.removeEventListener('hashchange', onNav));
  dialog.addEventListener('close', () => { dialog.remove(); resolveDialog(result); });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-close]')) close();
  });
  dialog.showModal();
  onMount?.(dialog, close);
});

/** Confirmation dialog. Resolves true only when the action button is pressed. */
export const confirmDialog = ({ title, body, action, tone = 'slate' }) => openDialog({
  title,
  content: html`
    <p class="dialog-text">${body}</p>
    <div class="dialog-actions">
      ${button('Cancel', { variant: 'ghost', attrs: tone === 'danger' ? 'data-close autofocus' : 'data-close' })}
      ${button(action, { variant: tone, attrs: tone === 'danger' ? 'data-confirm' : 'data-confirm autofocus' })}
    </div>`,
  onMount: (dialog, close) => {
    dialog.querySelector('[data-confirm]').addEventListener('click', () => close(true));
  },
}).then(Boolean);

// ─── Tag input (skills, locations) ───────────────────────────────────────────
/**
 * Enhances <div data-tags name="skills"> into a chip editor. Read values with
 * tagValues(el). Enter or comma adds; Backspace on empty removes the last chip.
 */
export const tagInput = (el, initial = [], { placeholder = 'Type and press Enter' } = {}) => {
  let values = [...initial];
  const name = el.dataset.name;
  const draw = () => {
    mount(el, html`
      <ul class="chips chips-edit">
        ${values.map((v, i) => html`<li class="chip">${v}<button type="button" data-remove="${i}" aria-label="Remove ${v}">×</button></li>`)}
        <li class="chip-input"><input type="text" aria-label="${el.dataset.label || 'Add item'}" placeholder="${values.length ? '' : placeholder}"></li>
      </ul>
      <input type="hidden" name="${name}" value="${JSON.stringify(values)}">`);
  };
  const add = (text) => {
    text.split(',').map((t) => t.trim()).filter(Boolean).forEach((t) => {
      if (!values.some((v) => v.toLowerCase() === t.toLowerCase())) values.push(t);
    });
  };
  el.addEventListener('keydown', (e) => {
    const input = e.target.closest('input[type=text]');
    if (!input) return;
    if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) {
      e.preventDefault();
      add(input.value);
      draw();
      el.querySelector('input[type=text]').focus();
    } else if (e.key === 'Backspace' && !input.value && values.length) {
      values.pop();
      draw();
      el.querySelector('input[type=text]').focus();
    }
  });
  el.addEventListener('focusout', (e) => {
    const input = e.target.closest('input[type=text]');
    if (input?.value.trim()) { add(input.value); draw(); }
  });
  el.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      values.splice(Number(rm.dataset.remove), 1);
      draw();
    } else {
      el.querySelector('input[type=text]')?.focus();
    }
  });
  draw();
  return { get values() { return [...values]; } };
};
