import { html, raw, mount, on, $$, formData, date, ago, humanize, plural, safeUrl } from '../../lib/dom.js';
import { navigate } from '../../lib/router.js';
import { dashboard, jobs, applications, matching, companies, session, ApiError } from '../../api.js';
import {
  icon, statusPill, scoreMeter, skillChips, empty, pager, toast, confirmDialog, openDialog, alertBox,
  showFieldErrors, tagInput, button, navTabs,
} from '../../ui/components.js';
import { pageHead, jobMeta, breakdown, asArray } from './shared.js';

// Mirrors APPLICATION_TRANSITIONS in the API.
const NEXT = {
  SUBMITTED: ['UNDER_REVIEW', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'REJECTED'],
  SHORTLISTED: ['ACCEPTED', 'REJECTED'],
};
const ACTION_LABEL = { UNDER_REVIEW: 'Start review', SHORTLISTED: 'Shortlist', ACCEPTED: 'Accept', REJECTED: 'Reject' };
const CLOSED_WHY = { MANUAL: 'Closed by you', CAPACITY: 'Closed: all places filled', DEADLINE: 'Closed: deadline passed' };

// ─── Overview ────────────────────────────────────────────────────────────────
export const companyOverview = async (el, ctx) => {
  ctx.setTitle('Overview');
  const stats = await dashboard.stats();
  const me = stats.data.me;
  const by = me.applications.byStatus;
  const waiting = by.SUBMITTED || 0;

  mount(el, html`
    ${pageHead(session.user?.name || 'Overview',
      waiting ? `${plural(waiting, 'new application')} waiting for a first look.` : 'No applications waiting on you.',
      html`<a class="btn btn-mint btn-sm" href="#/app/jobs/new">${icon('plus', 16)}<span>Post a role</span></a>`)}

    <div class="stat-grid">
      <a class="stat" href="#/app/jobs?status=ACTIVE"><span class="stat-label">Live roles</span><span class="stat-value">${me.jobs.ACTIVE}</span><span class="stat-note">Taking applications</span></a>
      <a class="stat" href="#/app/jobs?status=DRAFT"><span class="stat-label">Drafts</span><span class="stat-value">${me.jobs.DRAFT}</span><span class="stat-note">Not visible to students</span></a>
      <div class="stat"><span class="stat-label">Applications</span><span class="stat-value">${me.applications.total}</span><span class="stat-note">${by.SHORTLISTED ? `${by.SHORTLISTED} shortlisted` : 'Across all roles'}</span></div>
      <a class="stat" href="#/app/notifications"><span class="stat-label">Unread</span><span class="stat-value">${me.unreadNotifications}</span><span class="stat-note">Notifications</span></a>
    </div>

    <section class="panel">
      <div class="panel-head"><h2 class="h2-sm">Latest applications</h2><a class="link" href="#/app/jobs">All roles ${icon('arrow', 14)}</a></div>
      ${me.recentApplications.length ? html`
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th scope="col">Student</th><th scope="col">Role</th><th scope="col">Applied</th><th scope="col">Status</th></tr></thead>
            <tbody>
              ${me.recentApplications.map((a) => html`
                <tr>
                  <td><strong>${a.student.name}</strong></td>
                  <td><a class="link" href="#/app/jobs/${a.job.id}">${a.job.title}</a></td>
                  <td class="mono">${ago(a.appliedAt)}</td>
                  <td>${statusPill(a.status)}</td>
                </tr>`)}
            </tbody>
          </table>
        </div>`
      : empty('No applications yet', me.jobs.ACTIVE ? 'Students who apply to your live roles show up here.' : 'Publish a role and students can start applying.',
        me.jobs.ACTIVE ? '' : html`<a class="btn btn-mint btn-sm" href="#/app/jobs/new">Post a role</a>`)}
    </section>`);
};

// ─── Roles list ──────────────────────────────────────────────────────────────
export const companyJobs = async (el, ctx) => {
  ctx.setTitle('Roles');
  const status = ctx.query.status || '';
  const page = Number(ctx.query.page) || 1;
  const res = await jobs.mine({ status, page, limit: 20 });

  mount(el, html`
    ${pageHead('Roles', 'Drafts stay private until you publish them. Students see live roles only.',
      html`<a class="btn btn-mint btn-sm" href="#/app/jobs/new">${icon('plus', 16)}<span>Post a role</span></a>`)}
    ${navTabs('Filter roles by status', ['', 'ACTIVE', 'DRAFT', 'CLOSED'].map((s) => [`#/app/jobs${s ? `?status=${s}` : ''}`, s ? (s === 'ACTIVE' ? 'Live' : humanize(s)) : 'All', status === s]))}
    ${res.data.length ? html`
      <ul class="rows">
        ${res.data.map((j) => html`
          <li class="row-card row-card-plain">
            <div class="row-main">
              <h3 class="h3"><a class="title-link" href="#/app/jobs/${j.id}">${j.title}</a></h3>
              ${jobMeta(j)}
              <p class="mono muted">${j.status === 'CLOSED' ? CLOSED_WHY[j.closedReason] || 'Closed' : `Created ${date(j.createdAt)}`}</p>
            </div>
            <div class="row-stats">
              <strong>${j.currentApplicants}</strong><span class="mono">${j.maxApplicants ? `of ${j.maxApplicants} places` : 'applied'}</span>
            </div>
            <div class="row-actions">
              ${statusPill(j.status)}
              ${jobActions(j)}
            </div>
          </li>`)}
      </ul>
      ${pager(res.meta)}`
    : empty(status ? `No ${status === 'ACTIVE' ? 'live' : status.toLowerCase()} roles` : 'You haven’t posted a role yet', 'A role starts as a draft. Publish it when the details are right.',
      html`<a class="btn btn-mint btn-sm" href="#/app/jobs/new">Post a role</a>`)}`);

  wireJobActions(el, ctx, res.data);
  on(el, 'click', '[data-page]', (e, b) => navigate(`/app/jobs?${new URLSearchParams({ ...(status && { status }), page: b.dataset.page })}`));
};

const jobActions = (j) => html`
  ${j.status === 'DRAFT' ? html`
    <button class="link-btn" data-publish="${j.id}">Publish</button>
    <a class="link-btn" href="#/app/jobs/${j.id}/edit">Edit</a>
    <button class="link-btn danger" data-delete="${j.id}">Delete</button>` : ''}
  ${j.status === 'ACTIVE' ? html`
    <a class="link-btn" href="#/app/jobs/${j.id}/edit">Edit</a>
    <button class="link-btn danger" data-close-job="${j.id}">Close</button>` : ''}`;

const wireJobActions = (el, ctx, list) => {
  const title = (id) => list.find((j) => j.id === id)?.title || 'this role';
  const act = async (fn, okMsg) => {
    try { await fn(); toast(okMsg); ctx.rerender(); } catch (err) { toast(err.message, 'error'); }
  };
  on(el, 'click', '[data-publish]', async (e, b) => {
    const ok = await confirmDialog({ title: 'Publish this role?', body: `“${title(b.dataset.publish)}” becomes visible to every student and starts taking applications.`, action: 'Publish role', tone: 'mint' });
    if (ok) act(() => jobs.setStatus(b.dataset.publish, 'ACTIVE'), 'Role published.');
  });
  on(el, 'click', '[data-close-job]', async (e, b) => {
    const ok = await confirmDialog({ title: 'Close this role?', body: 'It stops taking applications and every applicant still in the running is notified. A closed role can’t be reopened.', action: 'Close role', tone: 'danger' });
    if (ok) act(() => jobs.setStatus(b.dataset.closeJob, 'CLOSED'), 'Role closed. Applicants have been notified.');
  });
  on(el, 'click', '[data-delete]', async (e, b) => {
    const ok = await confirmDialog({ title: 'Delete this draft?', body: `“${title(b.dataset.delete)}” will be removed. This can’t be undone.`, action: 'Delete draft', tone: 'danger' });
    if (ok) act(() => jobs.remove(b.dataset.delete), 'Draft deleted.');
  });
};

// ─── Role form (new + edit) ──────────────────────────────────────────────────
const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export const companyJobForm = async (el, ctx) => {
  const editing = Boolean(ctx.params.id);
  const job = editing ? (await jobs.get(ctx.params.id)).data : {};
  ctx.setTitle(editing ? 'Edit role' : 'Post a role');
  if (job.status === 'CLOSED') {
    mount(el, html`
      ${pageHead(job.title, 'This role is closed.')}
      ${empty('Closed roles can’t be edited', 'This role has stopped taking applications, so its details are locked. Post a new role if you’re hiring again.',
        html`<a class="btn btn-ghost btn-sm" href="#/app/jobs/${job.id}">Back to the role</a>`)}`);
    return;
  }
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const field = (label, name, value, { type = 'text', attrs = '', hint = '', span = false } = {}) => html`
    <div class="field ${span ? 'span-2' : ''}">
      <label for="j-${name}">${label}</label>
      <input id="j-${name}" name="${name}" type="${type}" value="${value ?? ''}" ${raw(attrs)}>
      ${hint ? html`<p class="hint">${hint}</p>` : ''}
    </div>`;

  mount(el, html`
    ${pageHead(editing ? `Edit: ${job.title}` : 'Post a role', editing
      ? 'Changes apply immediately. You can’t edit a closed role.'
      : 'Save it as a draft to finish later, or publish it now.')}
    <form id="job-form" class="panel form-grid" novalidate>
      <div id="alert" class="span-2"></div>
      ${field('Role title', 'title', job.title, { attrs: 'required minlength="3" maxlength="200" placeholder="e.g. Frontend engineering intern"', span: true })}
      <div class="field span-2">
        <label for="j-description">What the intern will do</label>
        <textarea id="j-description" name="description" rows="6" required minlength="10" maxlength="5000">${job.description || ''}</textarea>
      </div>
      <div class="field span-2">
        <label for="j-requirements">What you’re looking for <span class="optional">optional</span></label>
        <textarea id="j-requirements" name="requirements" rows="3" maxlength="3000">${job.requirements || ''}</textarea>
      </div>
      <div class="field span-2">
        <label id="sk-label">Required skills</label>
        <div class="tag-input" data-tags data-name="skillsRequired" data-label="Add a skill" aria-labelledby="sk-label"></div>
        <p class="hint">Students are scored on how many of these they have. List up to 20.</p>
      </div>
      <div class="field">
        <label for="j-experienceLevel">Level</label>
        <select id="j-experienceLevel" name="experienceLevel">
          <option value="">Not specified</option>
          ${['INTERN', 'JUNIOR', 'MID', 'SENIOR'].map((l) => html`<option value="${l}" ${job.experienceLevel === l ? raw('selected') : ''}>${humanize(l)}</option>`)}
        </select>
      </div>
      ${field('Monthly stipend (₹)', 'stipend', job.stipend, { type: 'number', attrs: 'min="0" step="500"' })}
      ${field('City', 'location', job.location, { attrs: 'autocomplete="address-level2"' })}
      <div class="field field-check">
        <label><input type="checkbox" name="isRemote" ${job.isRemote ? raw('checked') : ''}> Remote role</label>
      </div>
      ${field('Application deadline', 'deadline', toDateInput(job.deadline), { type: 'date', attrs: `min="${tomorrow}"`, hint: 'The role closes itself at the end of this day.' })}
      ${field('Maximum applications', 'maxApplicants', job.maxApplicants, { type: 'number', attrs: `min="${Math.max(1, job.currentApplicants || 0)}"`, hint: 'Leave empty for no limit. The role closes when it’s reached.' })}
      <div class="span-2 form-actions">
        ${editing
          ? button('Save changes', { type: 'submit', attrs: 'data-mode="save"' })
          : html`${button('Save as draft', { type: 'submit', variant: 'ghost', attrs: 'data-mode="DRAFT"' })}${button('Publish role', { type: 'submit', attrs: 'data-mode="ACTIVE"' })}`}
        <a class="link-btn" href="#/app/jobs">Cancel</a>
      </div>
    </form>`);

  const form = el.querySelector('#job-form');
  const skills = tagInput(form.querySelector('[data-name=skillsRequired]'), asArray(job.skillsRequired), { placeholder: 'e.g. React' });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mode = e.submitter?.dataset.mode || 'save';
    const f = formData(form);
    const num = (v) => (v === '' || v === undefined ? null : Number(v));
    const body = {
      title: f.title,
      description: f.description,
      requirements: f.requirements || null,
      skillsRequired: skills.values,
      experienceLevel: f.experienceLevel || null,
      location: f.location || null,
      isRemote: Boolean(f.isRemote),
      stipend: num(f.stipend),
      deadline: f.deadline ? new Date(`${f.deadline}T23:59:59`).toISOString() : null,
      maxApplicants: num(f.maxApplicants),
    };

    const problems = [];
    if (!body.title || body.title.length < 3) problems.push({ field: 'title', message: 'Give the role a title of at least 3 characters' });
    if (!body.description || body.description.length < 10) problems.push({ field: 'description', message: 'Describe the work in at least 10 characters' });
    if (!body.skillsRequired.length) problems.push({ field: 'skillsRequired', message: 'Add at least one skill' });
    showFieldErrors(form, problems);
    if (problems.length) {
      mount(form.querySelector('#alert'), alertBox('Fix the highlighted fields, then save again.'));
      return;
    }

    $$('[type=submit]', form).forEach((b) => { b.disabled = true; });
    try {
      if (editing) {
        await jobs.update(job.id, body);
        toast('Role updated.');
        navigate(`/app/jobs/${job.id}`);
      } else {
        const res = await jobs.create({ ...body, status: mode });
        toast(mode === 'ACTIVE' ? 'Role published. Students can apply now.' : 'Draft saved.');
        navigate(`/app/jobs/${res.data.id}`);
      }
    } catch (err) {
      mount(form.querySelector('#alert'), alertBox(err.message));
      if (err instanceof ApiError) showFieldErrors(form, err.fields);
      $$('[type=submit]', form).forEach((b) => { b.disabled = false; });
    }
  });
};

// ─── Role detail: applicants + ranked candidates ─────────────────────────────
export const companyJobDetail = async (el, ctx) => {
  const { id } = ctx.params;
  const tab = ctx.query.tab === 'candidates' ? 'candidates' : 'applicants';
  const status = ctx.query.status || '';
  const job = (await jobs.get(id)).data;
  ctx.setTitle(job.title);

  // One unfiltered fetch serves both the "applied" markers and the status filter.
  const [allApps, cands] = await Promise.all([
    applications.forJob(id, { limit: 100 }),
    tab === 'candidates' ? matching.candidates(id, { limit: 25 }) : null,
  ]);
  const apps = { data: status ? allApps.data.filter((a) => a.status === status) : allApps.data };
  const appliedStudentIds = new Set(allApps.data.map((a) => a.studentId));

  mount(el, html`
    ${pageHead(job.title, '', html`${statusPill(job.status)}${jobActions(job)}`)}
    <div class="panel job-summary">
      ${jobMeta(job)}
      ${skillChips(asArray(job.skillsRequired))}
      <p class="mono muted">${job.status === 'CLOSED' ? CLOSED_WHY[job.closedReason] || 'Closed' : ''} ${job.maxApplicants ? `${job.currentApplicants} of ${job.maxApplicants} places taken` : `${plural(job.currentApplicants, 'application')}`}</p>
    </div>

    ${navTabs('Role sections', [
      [`#/app/jobs/${id}`, 'Applicants', tab === 'applicants'],
      [`#/app/jobs/${id}?tab=candidates`, 'Best-fit students', tab === 'candidates'],
    ])}

    ${tab === 'applicants' ? applicantsView(apps.data, id, status) : candidatesView(cands.data, appliedStudentIds)}`);

  wireJobActions(el, ctx, [job]);
  if (tab === 'applicants') wireApplicants(el, ctx, apps.data);
  on(el, 'click', '[data-breakdown]', (e, b) => {
    const c = cands.data.find((x) => x.student.id === b.dataset.breakdown);
    openDialog({
      title: c.student.name,
      content: html`
        <div class="cand-detail">
          ${scoreMeter(c.matchScore)}
          ${breakdown(c.scoreBreakdown)}
          <h3 class="h3">Skills</h3>
          ${skillChips(asArray(job.skillsRequired), { matched: c.scoreBreakdown.skills.matchedSkills, missing: c.scoreBreakdown.skills.missingSkills })}
          <p class="dialog-text">${[c.student.college, c.student.branch, c.student.graduationYear && `Class of ${c.student.graduationYear}`, c.student.location].filter(Boolean).join(', ') || 'No education details yet.'}</p>
          ${c.student.bio ? html`<p class="prose">${c.student.bio}</p>` : ''}
          ${safeUrl(c.student.resumeUrl) ? html`<p><a class="link" href="${safeUrl(c.student.resumeUrl)}" target="_blank" rel="noopener noreferrer">Open resume</a></p>` : ''}
        </div>`,
    });
  });
};

const applicantsView = (list, jobId, status) => html`
  ${navTabs('Filter applicants by status', ['', 'SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN']
    .map((s) => [`#/app/jobs/${jobId}${s ? `?status=${s}` : ''}`, s ? humanize(s) : 'All', status === s]), { sub: true })}
  ${list.length ? html`
    <form id="bulk" class="bulk-bar" hidden>
      <span class="mono"><span id="bulk-count">0</span> selected</span>
      <label class="sr-only" for="bulk-status">Move selected to</label>
      <select id="bulk-status" name="status">
        ${Object.entries(ACTION_LABEL).map(([s, label]) => html`<option value="${s}">${label}</option>`)}
      </select>
      ${button('Apply to selected', { type: 'submit', variant: 'slate', size: 'sm' })}
    </form>
    <div class="table-wrap">
      <table class="table">
        <thead><tr>
          <th scope="col" class="td-check"><input type="checkbox" id="check-all" aria-label="Select all open applications"></th>
          <th scope="col">Student</th><th scope="col">Skills</th><th scope="col">CGPA</th><th scope="col">Applied</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>
          ${list.map((a) => html`
            <tr>
              <td class="td-check">${NEXT[a.status] ? html`<input type="checkbox" data-select="${a.id}" aria-label="Select ${a.student?.name}">` : ''}</td>
              <td>
                <strong>${a.student?.name}</strong>
                <span class="sub">${[a.student?.college, a.student?.location].filter(Boolean).join(', ')}</span>
                ${a.coverLetter ? html`<details class="cover"><summary>Cover note</summary><p>${a.coverLetter}</p></details>` : ''}
              </td>
              <td>${skillChips(asArray(a.student?.skills).slice(0, 4))}</td>
              <td class="mono">${a.student?.cgpa ?? '—'}</td>
              <td class="mono">${date(a.appliedAt)}</td>
              <td>${statusPill(a.status)}</td>
              <td class="td-actions">${(NEXT[a.status] || []).map((s) => html`<button class="link-btn ${s === 'REJECTED' ? 'danger' : ''}" data-move="${a.id}" data-to="${s}">${ACTION_LABEL[s]}</button>`)}</td>
            </tr>`)}
        </tbody>
      </table>
    </div>`
  : empty(status ? `No ${humanize(status).toLowerCase()} applicants` : 'No applications yet', 'Check the best-fit students tab to see who this role suits.')}`;

const wireApplicants = (el, ctx, list) => {
  const bulk = el.querySelector('#bulk');
  const selected = () => $$('[data-select]:checked', el).map((c) => c.dataset.select);
  const sync = () => {
    if (!bulk) return;
    const n = selected().length;
    bulk.hidden = n === 0;
    el.querySelector('#bulk-count').textContent = n;
  };
  on(el, 'change', '[data-select]', sync);
  el.querySelector('#check-all')?.addEventListener('change', (e) => {
    $$('[data-select]', el).forEach((c) => { c.checked = e.target.checked; });
    sync();
  });

  on(el, 'click', '[data-move]', async (e, b) => {
    const a = list.find((x) => x.id === b.dataset.move);
    const to = b.dataset.to;
    if (['ACCEPTED', 'REJECTED'].includes(to)) {
      const ok = await confirmDialog({
        title: `${ACTION_LABEL[to]} ${a.student?.name}?`,
        body: `This decision is final. ${a.student?.name} will be notified.`,
        action: ACTION_LABEL[to],
        tone: to === 'REJECTED' ? 'danger' : 'mint',
      });
      if (!ok) return;
    }
    b.disabled = true;
    try {
      await applications.setStatus(a.id, to);
      toast(`${a.student?.name}: ${humanize(to).toLowerCase()}.`);
      ctx.rerender();
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false;
    }
  });

  bulk?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = selected();
    const to = bulk.status.value;
    if (['ACCEPTED', 'REJECTED'].includes(to)) {
      const ok = await confirmDialog({ title: `${ACTION_LABEL[to]} ${plural(ids.length, 'applicant')}?`, body: 'This decision is final and each student is notified.', action: ACTION_LABEL[to], tone: to === 'REJECTED' ? 'danger' : 'mint' });
      if (!ok) return;
    }
    try {
      const res = await applications.bulkSetStatus(ids, to);
      const { success, failed } = res.data;
      toast(failed.length
        ? `${success.length} updated. ${failed.length} couldn’t move to ${humanize(to).toLowerCase()} from their current stage.`
        : `${plural(success.length, 'applicant')} updated.`, failed.length ? 'info' : 'ok');
      ctx.rerender();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
};

const candidatesView = (list, applied) => (list.length ? html`
  <p class="page-sub">Every student on InternLoom, ranked against this role. Open a row for the full breakdown.</p>
  <ul class="rows">
    ${list.map((c) => html`
      <li class="row-card">
        ${scoreMeter(c.matchScore)}
        <div class="row-main">
          <h3 class="h3"><button class="title-btn" data-breakdown="${c.student.id}">${c.student.name}</button></h3>
          <p class="row-company">${[c.student.college, c.student.location].filter(Boolean).join(', ') || 'Profile in progress'}</p>
          ${skillChips(c.scoreBreakdown.skills.matchedSkills.concat(c.scoreBreakdown.skills.missingSkills), {
            matched: c.scoreBreakdown.skills.matchedSkills, missing: c.scoreBreakdown.skills.missingSkills,
          })}
        </div>
        <div class="row-actions">
          ${applied.has(c.student.id) ? html`<span class="pill pill-mint">Applied</span>` : html`<span class="pill pill-muted">Not applied</span>`}
          <button class="link-btn" data-breakdown="${c.student.id}">Breakdown</button>
        </div>
      </li>`)}
  </ul>`
  : empty('No students yet', 'As students join, they’re ranked against this role here.'));

// ─── Company profile ─────────────────────────────────────────────────────────
export const companyProfile = async (el, ctx) => {
  ctx.setTitle('Company profile');
  const c = (await companies.me()).data;
  const field = (label, name, value, { type = 'text', attrs = '', span = false } = {}) => html`
    <div class="field ${span ? 'span-2' : ''}">
      <label for="c-${name}">${label}</label>
      <input id="c-${name}" name="${name}" type="${type}" value="${value ?? ''}" ${raw(attrs)}>
    </div>`;

  mount(el, html`
    ${pageHead('Company profile', 'Students see this next to every role you post.')}
    <form id="company" class="panel form-grid" novalidate>
      <div id="alert" class="span-2"></div>
      ${field('Company name', 'name', c.name, { attrs: 'required minlength="2"' })}
      ${field('Industry', 'industry', c.industry, { attrs: 'placeholder="e.g. Fintech"' })}
      ${field('City', 'location', c.location)}
      <div class="field">
        <label for="c-size">Size</label>
        <select id="c-size" name="size">
          <option value="">Not specified</option>
          ${[['STARTUP', 'Startup'], ['SMALL', 'Small (under 50)'], ['MEDIUM', 'Medium (50–500)'], ['LARGE', 'Large (500–5,000)'], ['ENTERPRISE', 'Enterprise (5,000+)']]
            .map(([v, l]) => html`<option value="${v}" ${c.size === v ? raw('selected') : ''}>${l}</option>`)}
        </select>
      </div>
      ${field('Website', 'website', c.website, { type: 'url', attrs: 'placeholder="https://"' })}
      ${field('Founded', 'foundedYear', c.foundedYear, { type: 'number', attrs: `min="1800" max="${new Date().getFullYear()}"` })}
      <div class="field span-2">
        <label for="c-description">About the company</label>
        <textarea id="c-description" name="description" rows="5" maxlength="2000">${c.description || ''}</textarea>
      </div>
      <div class="span-2 form-actions">${button('Save profile', { type: 'submit' })}</div>
    </form>`);

  const form = el.querySelector('#company');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form);
    const body = {
      name: f.name,
      industry: f.industry || null,
      location: f.location || null,
      size: f.size || null,
      website: f.website || null,
      foundedYear: f.foundedYear ? Number(f.foundedYear) : null,
      description: f.description || null,
    };
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await companies.update(body);
      session.user = { ...session.user, name: body.name };
      toast('Company profile saved.');
      ctx.rerender();
    } catch (err) {
      mount(form.querySelector('#alert'), alertBox(err.message));
      if (err instanceof ApiError) showFieldErrors(form, err.fields);
      btn.disabled = false;
    }
  });
};
