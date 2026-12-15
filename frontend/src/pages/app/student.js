import { html, raw, mount, on, formData, date, humanize, plural } from '../../lib/dom.js';
import { navigate } from '../../lib/router.js';
import { dashboard, matching, jobs, applications, students, session, ApiError } from '../../api.js';
import {
  icon, statusPill, scoreMeter, skillChips, empty, pager, toast, confirmDialog, alertBox, showFieldErrors, tagInput, button, navTabs,
} from '../../ui/components.js';
import { pageHead, jobMeta, jobDialog, applyDialog, asArray } from './shared.js';

const OPEN = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'];

/** Map of jobId → application, so lists can show "Applied" instead of "Apply". */
const appliedIndex = async () => {
  const res = await applications.mine({ limit: 100 });
  return new Map(res.data.map((a) => [a.jobId, a]));
};

const matchRow = (m, applied) => {
  const { job } = m;
  const sk = m.scoreBreakdown.skills;
  const app = applied.get(job.id);
  return html`
    <li class="row-card">
      ${scoreMeter(m.matchScore)}
      <div class="row-main">
        <h3 class="h3"><button class="title-btn" data-open="${job.id}">${job.title}</button></h3>
        <p class="row-company">${job.company?.name}</p>
        ${jobMeta(job)}
        ${skillChips(asArray(job.skillsRequired), { matched: sk.matchedSkills, missing: sk.missingSkills })}
      </div>
      <div class="row-actions">
        ${app ? statusPill(app.status) : button('Apply', { size: 'sm', attrs: `data-apply="${job.id}"` })}
        <button class="link-btn" data-open="${job.id}">See why</button>
      </div>
    </li>`;
};

// ─── Overview ────────────────────────────────────────────────────────────────
export const studentOverview = async (el, ctx) => {
  ctx.setTitle('Overview');
  const [stats, top, applied] = await Promise.all([dashboard.stats(), matching.jobs({ limit: 3 }), appliedIndex()]);
  const me = stats.data.me;
  const by = me.applications.byStatus;
  const name = session.user?.name?.split(' ')[0];

  mount(el, html`
    ${pageHead(name ? `Hi, ${name}` : 'Overview', me.strongMatches
      ? `${plural(me.strongMatches, 'open role')} match you at 60 or above.`
      : 'No strong matches yet. Adding skills to your profile is the fastest way to change that.')}

    <div class="stat-grid">
      <a class="stat" href="#/app/profile">
        <span class="stat-label">Profile</span>
        <span class="stat-value">${me.profileCompleteness}<small>%</small></span>
        <span class="progress"><i style="width:${me.profileCompleteness}%"></i></span>
        <span class="stat-note">${me.profileCompleteness < 80 ? 'Fill in the rest for sharper matches' : 'Complete enough for accurate matches'}</span>
      </a>
      <a class="stat" href="#/app/matches">
        <span class="stat-label">Strong matches</span>
        <span class="stat-value">${me.strongMatches}</span>
        <span class="stat-note">Open roles scoring 60+</span>
      </a>
      <a class="stat" href="#/app/applications">
        <span class="stat-label">In progress</span>
        <span class="stat-value">${OPEN.reduce((n, s) => n + (by[s] || 0), 0)}</span>
        <span class="stat-note">${by.SHORTLISTED ? `${by.SHORTLISTED} shortlisted` : `${plural(me.applications.total, 'application')} in total`}</span>
      </a>
      <a class="stat" href="#/app/notifications">
        <span class="stat-label">Unread</span>
        <span class="stat-value">${me.unreadNotifications}</span>
        <span class="stat-note">Notifications</span>
      </a>
    </div>

    <section class="panel">
      <div class="panel-head">
        <h2 class="h2-sm">Your best matches right now</h2>
        <a class="link" href="#/app/matches">All matches ${icon('arrow', 14)}</a>
      </div>
      ${top.data.length
        ? html`<ul class="rows">${top.data.map((m) => matchRow(m, applied))}</ul>`
        : empty('No open roles yet', 'When companies publish roles, the ones that fit you best appear here.')}
    </section>

    ${me.applications.total ? html`
      <section class="panel">
        <div class="panel-head"><h2 class="h2-sm">Where your applications stand</h2></div>
        <div class="pipeline-bar">
          ${['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'].map((s) => html`
            <a class="pb-step" href="#/app/applications?status=${s}">
              ${statusPill(s)}<strong>${by[s] || 0}</strong>
            </a>`)}
        </div>
      </section>` : ''}`);

  wireMatchActions(el, ctx, top.data);
};

const wireMatchActions = (el, ctx, matches) => {
  const find = (id) => matches.find((m) => m.job.id === id);
  on(el, 'click', '[data-open]', async (e, b) => {
    const m = find(b.dataset.open);
    if (await jobDialog(m.job, { match: m })) ctx.rerender();
  });
  on(el, 'click', '[data-apply]', async (e, b) => {
    const m = find(b.dataset.apply);
    if (await applyDialog(m.job)) ctx.rerender();
  });
};

// ─── Matches ─────────────────────────────────────────────────────────────────
export const studentMatches = async (el, ctx) => {
  ctx.setTitle('Matches');
  const page = Number(ctx.query.page) || 1;
  const [res, applied] = await Promise.all([matching.jobs({ page, limit: 10 }), appliedIndex()]);

  mount(el, html`
    ${pageHead('Matches', 'Every open role, ranked by how well it fits your profile. Open one to see the full breakdown.')}
    ${res.meta?.warning ? alertBox(`Your profile is ${res.meta.warning.match(/\d+%/)?.[0] || 'not yet'} complete. Fill it in to make these scores more accurate.`, 'info') : ''}
    ${res.data.length
      ? html`<ul class="rows">${res.data.map((m) => matchRow(m, applied))}</ul>${pager(res.meta)}`
      : empty('No open roles to match yet', 'Check back soon: new roles are scored against your profile as soon as they’re published.')}`);

  wireMatchActions(el, ctx, res.data);
  on(el, 'click', '[data-page]', (e, b) => navigate(`/app/matches?page=${b.dataset.page}`));
};

// ─── Browse ──────────────────────────────────────────────────────────────────
export const studentBrowse = async (el, ctx) => {
  ctx.setTitle('Browse roles');
  const q = { search: ctx.query.search || '', isRemote: ctx.query.isRemote || '', experienceLevel: ctx.query.experienceLevel || '' };
  const page = Number(ctx.query.page) || 1;
  const [res, applied] = await Promise.all([jobs.list({ ...q, page, limit: 12 }), appliedIndex()]);
  const params = (extra) => `/app/jobs?${new URLSearchParams(Object.entries({ ...q, ...extra }).filter(([, v]) => v))}`;

  mount(el, html`
    ${pageHead('Browse roles', `${plural(res.meta?.total || 0, 'open role')}`)}
    <form class="filters" id="filters" role="search">
      <div class="field field-grow">
        <label for="search" class="sr-only">Search roles</label>
        <input id="search" name="search" type="search" placeholder="Search by title or description" value="${q.search}">
      </div>
      <div class="field">
        <label for="isRemote" class="sr-only">Work mode</label>
        <select id="isRemote" name="isRemote">
          <option value="">Any work mode</option>
          <option value="true" ${q.isRemote === 'true' ? raw('selected') : ''}>Remote</option>
          <option value="false" ${q.isRemote === 'false' ? raw('selected') : ''}>On site</option>
        </select>
      </div>
      <div class="field">
        <label for="experienceLevel" class="sr-only">Level</label>
        <select id="experienceLevel" name="experienceLevel">
          <option value="">Any level</option>
          ${['INTERN', 'JUNIOR', 'MID', 'SENIOR'].map((l) => html`<option value="${l}" ${q.experienceLevel === l ? raw('selected') : ''}>${humanize(l)}</option>`)}
        </select>
      </div>
      ${button('Search', { type: 'submit', variant: 'slate', iconName: 'search' })}
    </form>
    ${res.data.length ? html`
      <ul class="cards">
        ${res.data.map((job) => html`
          <li class="card">
            <p class="card-company">${job.company?.name}</p>
            <h3 class="h3"><button class="title-btn" data-open="${job.id}">${job.title}</button></h3>
            ${jobMeta(job)}
            ${skillChips(asArray(job.skillsRequired).slice(0, 5))}
            <div class="card-foot">
              ${applied.get(job.id) ? statusPill(applied.get(job.id).status) : button('Apply', { size: 'sm', attrs: `data-apply="${job.id}"` })}
              <button class="link-btn" data-open="${job.id}">Details</button>
            </div>
          </li>`)}
      </ul>
      ${pager(res.meta)}`
    : empty('No roles match those filters', 'Try a shorter search or clear a filter.', html`<a class="btn btn-ghost btn-sm" href="#/app/jobs">Clear filters</a>`)}`);

  el.querySelector('#filters').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = formData(e.target);
    navigate(params({ ...f, page: '' }));
  });
  el.querySelectorAll('#filters select').forEach((s) => s.addEventListener('change', () => el.querySelector('#filters').requestSubmit()));
  const find = (id) => res.data.find((j) => j.id === id);
  on(el, 'click', '[data-open]', async (e, b) => {
    const job = find(b.dataset.open);
    if (await jobDialog(job, { canApply: !applied.get(job.id) })) ctx.rerender();
  });
  on(el, 'click', '[data-apply]', async (e, b) => { if (await applyDialog(find(b.dataset.apply))) ctx.rerender(); });
  on(el, 'click', '[data-page]', (e, b) => navigate(params({ page: b.dataset.page })));
};

// ─── Applications ────────────────────────────────────────────────────────────
export const studentApplications = async (el, ctx) => {
  ctx.setTitle('Applications');
  const status = ctx.query.status || '';
  const page = Number(ctx.query.page) || 1;
  const res = await applications.mine({ status, page, limit: 20 });

  const tabs = ['', 'SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'];
  mount(el, html`
    ${pageHead('Applications', 'Withdraw any application before the company decides on it.')}
    ${navTabs('Filter applications by status', tabs.map((s) => [`#/app/applications${s ? `?status=${s}` : ''}`, s ? humanize(s) : 'All', status === s]))}
    ${res.data.length ? html`
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th scope="col">Role</th><th scope="col">Company</th><th scope="col">Applied</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>
            ${res.data.map((a) => html`
              <tr>
                <td><button class="title-btn" data-open="${a.job.id}">${a.job.title}</button></td>
                <td>${a.job.company?.name}</td>
                <td class="mono">${date(a.appliedAt)}</td>
                <td>${statusPill(a.status)}</td>
                <td class="td-actions">${OPEN.includes(a.status) ? html`<button class="link-btn danger" data-withdraw="${a.id}" data-title="${a.job.title}">Withdraw</button>` : ''}</td>
              </tr>`)}
          </tbody>
        </table>
      </div>
      ${pager(res.meta)}`
    : empty(status ? `No ${humanize(status).toLowerCase()} applications` : 'You haven’t applied anywhere yet', 'Your matches are the best place to start.', html`<a class="btn btn-mint btn-sm" href="#/app/matches">See your matches</a>`)}`);

  on(el, 'click', '[data-open]', (e, b) => jobDialog(b.dataset.open, { canApply: false }));
  on(el, 'click', '[data-withdraw]', async (e, b) => {
    const ok = await confirmDialog({
      title: 'Withdraw this application?',
      body: `You won’t be able to apply to “${b.dataset.title}” again.`,
      action: 'Withdraw application',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await applications.withdraw(b.dataset.withdraw);
      toast('Application withdrawn.');
      ctx.rerender();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  on(el, 'click', '[data-page]', (e, b) => navigate(`/app/applications?${new URLSearchParams({ ...(status && { status }), page: b.dataset.page })}`));
};

// ─── Profile ─────────────────────────────────────────────────────────────────
const input = (label, name, value, { type = 'text', attrs = '', hint = '' } = {}) => html`
  <div class="field">
    <label for="p-${name}">${label}</label>
    <input id="p-${name}" name="${name}" type="${type}" value="${value ?? ''}" ${raw(attrs)}>
    ${hint ? html`<p class="hint">${hint}</p>` : ''}
  </div>`;

export const studentProfile = async (el, ctx) => {
  ctx.setTitle('Profile');
  const p = (await students.me()).data;
  const prefs = p.preferences || {};

  mount(el, html`
    ${pageHead('Profile', 'Everything here feeds your match scores. Companies see it when you apply.')}
    <div class="profile-layout">
      <form id="profile" class="panel form-grid" novalidate>
        <div id="alert" class="span-2"></div>
        <h2 class="h2-sm span-2">About you</h2>
        ${input('Full name', 'name', p.name, { attrs: 'required minlength="2" autocomplete="name"' })}
        ${input('City', 'location', p.location, { attrs: 'autocomplete="address-level2"', hint: 'Roles in this city score full marks for location.' })}
        ${input('College', 'college', p.college)}
        ${input('Branch', 'branch', p.branch)}
        ${input('Graduation year', 'graduationYear', p.graduationYear, { type: 'number', attrs: 'min="2000" max="2035"' })}
        ${input('CGPA (out of 10)', 'cgpa', p.cgpa, { type: 'number', attrs: 'min="0" max="10" step="0.01"' })}
        <div class="field span-2">
          <label for="p-bio">Short bio</label>
          <textarea id="p-bio" name="bio" rows="3" maxlength="1000">${p.bio || ''}</textarea>
        </div>
        ${input('Resume link', 'resumeUrl', p.resumeUrl, { type: 'url', attrs: 'placeholder="https://"', hint: 'A public link to a PDF or portfolio.' })}

        <h2 class="h2-sm span-2">Skills</h2>
        <div class="field span-2">
          <label id="skills-label">Skills you can show work for</label>
          <div class="tag-input" data-tags data-name="skills" data-label="Add a skill" aria-labelledby="skills-label"></div>
          <p class="hint">Press Enter after each one. Skills carry 40% of every match score.</p>
        </div>

        <h2 class="h2-sm span-2">What you’re looking for</h2>
        <div class="field span-2">
          <label id="loc-label">Other cities you’d move to</label>
          <div class="tag-input" data-tags data-name="preferredLocations" data-label="Add a city" aria-labelledby="loc-label"></div>
        </div>
        ${input('Minimum monthly stipend (₹)', 'minStipend', prefs.minStipend, { type: 'number', attrs: 'min="0" step="500"' })}
        <div class="field field-check">
          <label><input type="checkbox" name="remoteOnly" ${prefs.remoteOnly ? raw('checked') : ''}> Remote roles only</label>
        </div>
        <div class="span-2 form-actions">
          ${button('Save profile', { type: 'submit' })}
        </div>
      </form>

      <aside class="panel profile-side">
        <p class="mono">Profile strength</p>
        <p class="stat-value">${p.profileCompleteness}<small>%</small></p>
        <span class="progress"><i style="width:${p.profileCompleteness}%"></i></span>
        <ul class="checklist">
          ${[
            ['Name', p.name], ['College', p.college], ['Branch', p.branch], ['Graduation year', p.graduationYear],
            ['CGPA', p.cgpa !== null && p.cgpa !== undefined], ['Skills', asArray(p.skills).length], ['Resume link', p.resumeUrl],
            ['Bio', p.bio], ['City', p.location],
          ].map(([label, done]) => html`<li class="${done ? 'done' : ''}">${done ? icon('check', 14) : raw('<span class="todo-dot"></span>')}${label}</li>`)}
        </ul>
      </aside>
    </div>`);

  const form = el.querySelector('#profile');
  const skills = tagInput(form.querySelector('[data-name=skills]'), asArray(p.skills), { placeholder: 'e.g. React' });
  const places = tagInput(form.querySelector('[data-name=preferredLocations]'), prefs.preferredLocations || [], { placeholder: 'e.g. Pune' });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form);
    const num = (v) => (v === '' || v === undefined ? null : Number(v));
    const body = {
      name: f.name,
      location: f.location || null,
      college: f.college || null,
      branch: f.branch || null,
      graduationYear: num(f.graduationYear),
      cgpa: num(f.cgpa),
      bio: f.bio || null,
      resumeUrl: f.resumeUrl || null,
      skills: skills.values,
      preferences: {
        ...prefs,
        preferredLocations: places.values,
        minStipend: num(f.minStipend) ?? 0,
        remoteOnly: Boolean(f.remoteOnly),
      },
    };
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await students.update(body);
      session.user = { ...session.user, name: body.name };
      toast('Profile saved. Your matches have been re-scored.');
      ctx.rerender();
    } catch (err) {
      mount(form.querySelector('#alert'), alertBox(err.message));
      if (err instanceof ApiError) showFieldErrors(form, err.fields);
      btn.disabled = false;
    }
  });
};
