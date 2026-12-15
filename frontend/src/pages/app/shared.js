import { html, raw, mount, on, money, date, ago, daysLeft, humanize } from '../../lib/dom.js';
import { jobs, applications, notifications } from '../../api.js';
import {
  icon, statusPill, scoreMeter, skillChips, empty, pager, toast, openDialog, alertBox, button, navTabs,
} from '../../ui/components.js';
import { session } from '../../api.js';
import { refreshUnread } from './shell.js';

/** JSON columns sometimes arrive as strings from nested includes. */
export const asArray = (v) => {
  if (Array.isArray(v)) return v;
  try { const parsed = JSON.parse(v || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
};

export const pageHead = (title, sub, actions = '') => html`
  <div class="page-head">
    <div>
      <h1 class="h1">${title}</h1>
      ${sub ? html`<p class="page-sub">${sub}</p>` : ''}
    </div>
    ${actions ? html`<div class="page-actions">${actions}</div>` : ''}
  </div>`;

export const jobMeta = (job) => {
  const left = daysLeft(job.deadline);
  return html`
    <ul class="meta">
      <li>${icon('pin', 15)}${job.isRemote ? 'Remote' : job.location || 'Location not set'}</li>
      <li>${money(job.stipend)}</li>
      ${job.experienceLevel ? html`<li>${humanize(job.experienceLevel)}</li>` : ''}
      ${left !== null ? html`<li class="${left <= 3 && left >= 0 ? 'urgent' : ''}">${icon('clock', 15)}${left < 0 ? 'Deadline passed' : left === 0 ? 'Closes today' : `${left} days left`}</li>` : ''}
    </ul>`;
};

const FACTORS = [
  ['skills', 'Skills'], ['location', 'Location'], ['experience', 'Experience fit'], ['preferences', 'Preferences'], ['cgpa', 'CGPA'],
];

/** The five-factor breakdown returned by the matching engine. */
export const breakdown = (b) => html`
  <dl class="breakdown">
    ${FACTORS.map(([k, label]) => html`
      <div class="bd-row">
        <dt>${label} <span class="mono">${Math.round((b[k]?.weight || 0) * 100)}%</span></dt>
        <dd>
          <span class="bd-bar"><i style="width:${Number(b[k]?.score) || 0}%"></i></span>
          <span class="mono">${b[k]?.score ?? 0}</span>
        </dd>
      </div>`)}
  </dl>`;

// ─── Apply ───────────────────────────────────────────────────────────────────
export const applyDialog = (job) => openDialog({
  title: `Apply: ${job.title}`,
  content: html`
    <form id="apply-form" novalidate>
      <div id="apply-alert"></div>
      <div class="field">
        <label for="cover">Why you, in a few lines <span class="optional">optional</span></label>
        <textarea id="cover" name="coverLetter" rows="6" maxlength="2000" placeholder="What have you built that’s close to this role?"></textarea>
        <p class="hint"><span id="cover-count">0</span> of 2,000 characters</p>
      </div>
      <p class="dialog-text">You can withdraw until the company makes a decision. A withdrawal can’t be undone.</p>
      <div class="dialog-actions">
        ${button('Cancel', { variant: 'ghost', attrs: 'data-close' })}
        ${button('Send application', { type: 'submit' })}
      </div>
    </form>`,
  onMount: (dialog, close) => {
    const form = dialog.querySelector('#apply-form');
    const count = dialog.querySelector('#cover-count');
    form.coverLetter.addEventListener('input', () => { count.textContent = form.coverLetter.value.length.toLocaleString(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        await applications.apply(job.id, form.coverLetter.value.trim() || null);
        toast(`Application sent to ${job.company?.name || 'the company'}.`);
        close(true);
      } catch (err) {
        mount(dialog.querySelector('#apply-alert'), alertBox(err.message));
        btn.disabled = false;
      }
    });
  },
});

// ─── Job detail ──────────────────────────────────────────────────────────────
/** Opens a role. `match` (optional) is { matchScore, scoreBreakdown }. Resolves true if applied. */
export const jobDialog = async (jobOrId, { match, canApply = true } = {}) => {
  const job = typeof jobOrId === 'string' ? (await jobs.get(jobOrId)).data : jobOrId;
  const skills = asArray(job.skillsRequired);
  const sk = match?.scoreBreakdown?.skills;
  const choice = await openDialog({
    title: job.title,
    wide: true,
    content: html`
      <div class="job-detail">
        <div class="jd-main">
          <p class="jd-company">${icon('building', 16)} <strong>${job.company?.name || 'Company'}</strong>${job.company?.industry ? html`<span class="muted">${job.company.industry}</span>` : ''}</p>
          ${jobMeta(job)}
          <h3 class="h3">What you’ll do</h3>
          <p class="prose">${job.description}</p>
          ${job.requirements ? html`<h3 class="h3">What they’re looking for</h3><p class="prose">${job.requirements}</p>` : ''}
          <h3 class="h3">Skills</h3>
          ${skillChips(skills, { matched: sk?.matchedSkills || [], missing: sk?.missingSkills || [] })}
        </div>
        ${match ? html`
          <aside class="jd-side">
            <p class="mono">Your match</p>
            ${scoreMeter(match.matchScore)}
            ${breakdown(match.scoreBreakdown)}
            ${sk?.missingSkills?.length ? html`<p class="hint">Add ${sk.missingSkills.join(', ')} to your profile if you have them.</p>` : ''}
          </aside>` : ''}
      </div>
      <div class="dialog-actions">
        <span class="mono muted">${job.maxApplicants ? `${job.currentApplicants} of ${job.maxApplicants} places taken` : `${job.currentApplicants} applied`}</span>
        ${canApply && job.status === 'ACTIVE' ? button('Apply to this role', { attrs: 'data-apply' }) : ''}
      </div>`,
    onMount: (dialog, close) => {
      dialog.querySelector('[data-apply]')?.addEventListener('click', () => close('apply'));
    },
  });
  // Resolve with the apply result so callers know to refresh their list.
  return choice === 'apply' ? Boolean(await applyDialog(job)) : false;
};

// ─── Notifications ───────────────────────────────────────────────────────────
/** Where a notification should take you, from its metadata. */
const noteLink = (n) => {
  const m = n.metadata || {};
  if (n.type === 'PROFILE_REMINDER') return '#/app/profile';
  if (session.user?.role === 'COMPANY' && m.jobId) return `#/app/jobs/${m.jobId}`;
  if (session.user?.role === 'STUDENT' && m.applicationId) return '#/app/applications';
  return null;
};

const NOTE_TONE = { APPLICATION_STATUS: 'blue', SHORTLISTED: 'pink', JOB_CLOSED: 'slate', PROFILE_REMINDER: 'lime', NEW_MATCH: 'mint' };

export const notificationsPage = async (el, ctx) => {
  ctx.setTitle('Notifications');
  const filter = ctx.query.filter === 'unread' ? 'unread' : 'all';
  const page = Number(ctx.query.page) || 1;
  const res = await notifications.list({ page, limit: 20, ...(filter === 'unread' ? { isRead: false } : {}) });
  const { notifications: items, unreadCount } = res.data;

  mount(el, html`
    ${pageHead('Notifications', unreadCount ? `${unreadCount} unread` : 'You’re all caught up.',
      unreadCount ? button('Mark all as read', { variant: 'ghost', attrs: 'data-action="read-all"', size: 'sm' }) : '')}
    ${navTabs('Filter notifications', [
      ['#/app/notifications', 'All', filter === 'all'],
      ['#/app/notifications?filter=unread', 'Unread', filter === 'unread'],
    ])}
    ${items.length ? html`
      <ul class="notes">
        ${items.map((n) => html`
          <li class="note ${n.isRead ? '' : 'is-unread'}">
            <span class="note-dot tone-${NOTE_TONE[n.type] || 'muted'}" aria-hidden="true"></span>
            <div class="note-body">
              <p class="note-title">${noteLink(n) ? html`<a class="title-link" href="${noteLink(n)}">${n.title}</a>` : n.title}</p>
              <p>${n.message}</p>
              <p class="mono muted">${ago(n.createdAt)}</p>
            </div>
            ${n.isRead ? '' : html`<button class="link-btn" data-read="${n.id}" aria-label="Mark as read: ${n.title}, ${ago(n.createdAt)}">Mark as read</button>`}
          </li>`)}
      </ul>
      ${pager(res.meta)}`
    : empty(filter === 'unread' ? 'Nothing unread' : 'No notifications yet', 'Status changes on your applications and roles will show up here.')}`);

  const afterChange = async () => {
    refreshUnread();
    await ctx.rerender();
    document.querySelector('#content .page-head h1')?.setAttribute('tabindex', '-1');
    document.querySelector('#content .page-head h1')?.focus();
  };
  on(el, 'click', '[data-read]', async (e, b) => {
    b.disabled = true;
    try {
      await notifications.read(b.dataset.read);
      await afterChange();
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false;
    }
  });
  el.querySelector('[data-action=read-all]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await notifications.readAll();
      toast('All notifications marked as read.');
      await afterChange();
    } catch (err) {
      toast(err.message, 'error');
      e.currentTarget.disabled = false;
    }
  });
  on(el, 'click', '[data-page]', (e, b) => {
    window.location.hash = `#/app/notifications?filter=${filter}&page=${b.dataset.page}`;
  });
};

export { raw, date };
