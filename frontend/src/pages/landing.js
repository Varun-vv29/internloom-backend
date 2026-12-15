import { html, raw, mount, on } from '../lib/dom.js';
import { icon, logo, scoreMeter } from '../ui/components.js';
import { session } from '../api.js';

// ─── The loom demo ───────────────────────────────────────────────────────────
// Same factor formulas and weights as src/modules/matching/matching.service.js,
// applied to a fixed sample profile so visitors can see how a score moves.
const WEIGHTS = { skills: 0.4, location: 0.15, experience: 0.15, preferences: 0.15, cgpa: 0.15 };
const SAMPLE = { city: 'Bengaluru', preferred: ['Bengaluru'], minStipend: 15000, cgpa: 8.2 };

const ROLES = [
  { id: 'fe', title: 'Frontend intern', place: 'Bengaluru', remote: false, stipend: 25000, skills: ['React', 'TypeScript', 'CSS', 'Figma'] },
  { id: 'data', title: 'Data analyst intern', place: 'Remote', remote: true, stipend: 18000, skills: ['Python', 'SQL', 'Tableau'] },
  { id: 'be', title: 'Backend intern', place: 'Pune', remote: false, stipend: 22000, skills: ['Node.js', 'SQL', 'Docker', 'Go'] },
  { id: 'ml', title: 'ML intern', place: 'Remote', remote: true, stipend: 12000, skills: ['Python', 'PyTorch', 'SQL'] },
];
const SKILLS = ['React', 'TypeScript', 'CSS', 'Figma', 'Python', 'SQL', 'Tableau', 'Node.js', 'Docker', 'Go', 'PyTorch'];

const scoreRole = (role, have) => {
  const skills = role.skills.filter((s) => have.has(s)).length / role.skills.length;
  const location = role.remote || role.place === SAMPLE.city ? 1 : (SAMPLE.preferred.includes(role.place) ? 0.8 : 0);
  const experience = 1; // sample student graduates next year: an exact fit for intern roles
  const preferences = 0.5 + (role.stipend >= SAMPLE.minStipend ? 0.25 : -0.1);
  const cgpa = SAMPLE.cgpa / 10;
  return Math.round(100 * (WEIGHTS.skills * skills + WEIGHTS.location * location
    + WEIGHTS.experience * experience + WEIGHTS.preferences * preferences + WEIGHTS.cgpa * cgpa));
};

const loom = (have) => html`
  <div class="loom" role="group" aria-label="Interactive match demo">
    <div class="loom-head">
      <span class="loom-corner mono">Tap the skills you have</span>
      ${ROLES.map((r) => html`
        <div class="loom-role">
          <strong>${r.title}</strong>
          <span class="mono">${r.place}</span>
          ${scoreMeter(scoreRole(r, have))}
        </div>`)}
    </div>
    ${SKILLS.map((s) => html`
      <div class="loom-row ${have.has(s) ? 'is-have' : ''}">
        <button class="loom-skill" data-skill="${s}" aria-pressed="${have.has(s)}">
          <span class="loom-check" aria-hidden="true"></span>${s}
        </button>
        ${ROLES.map((r) => {
          const needed = r.skills.includes(s);
          const state = needed ? (have.has(s) ? 'knot-on' : 'knot-off') : 'knot-none';
          const label = needed ? `${r.title} needs ${s}${have.has(s) ? ', and you have it' : ''}` : '';
          return html`<span class="loom-cell ${state}" ${label ? raw(`title="${label}"`) : ''}><i></i></span>`;
        })}
      </div>`)}
    <p class="loom-foot">
      Sample profile: lives in Bengaluru, graduates next year, CGPA 8.2, wants at least ₹15,000 a month.
      Skills carry 40% of the score; location, experience fit, preferences and CGPA carry 15% each.
    </p>
  </div>`;

// ─── Page ────────────────────────────────────────────────────────────────────
const FAQ = [
  ['How is a match score worked out?', 'Five parts, out of 100. Skills count for 40: the share of a role’s required skills you list. Location, experience fit, your stipend and remote preferences, and CGPA count for 15 each. Every match shows its breakdown, including the skills you’re missing.'],
  ['What happens when a role fills up?', 'A company can cap applications. When the last seat is taken the role closes itself. If someone withdraws before the deadline, it reopens. A role a company closes by hand stays closed.'],
  ['Can I withdraw an application?', 'Yes, any time before a decision. A withdrawal is final for that role, so you can’t apply to it again.'],
  ['Who can see my profile?', 'Companies hiring on InternLoom, and you. Other students can’t browse or open student profiles.'],
  ['Is there an API?', 'Every screen here runs on the public REST API. Its reference lives at /api/docs on your server.'],
];

export const renderLanding = (root) => {
  let have = new Set(['React', 'CSS', 'Python', 'SQL']);
  const signedIn = session.signedIn;

  mount(root, html`
    <div class="site">
      <header class="site-nav">
        <div class="shell nav-row">
          ${logo()}
          <nav class="nav-links" aria-label="Sections">
            <a href="#how" data-scroll>How it works</a>
            <a href="#companies" data-scroll>For companies</a>
            <a href="#faq" data-scroll>Questions</a>
            <a href="/api/docs" target="_blank" rel="noopener">API</a>
          </nav>
          <div class="nav-cta">
            ${signedIn
              ? html`<a class="btn btn-mint btn-sm" href="#/app">Open dashboard</a>`
              : html`<a class="btn btn-ghost btn-sm" href="#/login">Sign in</a><a class="btn btn-mint btn-sm nav-signup" href="#/register">Create account</a>`}
          </div>
        </div>
      </header>

      <main id="main">
        <section class="hero shell">
          <div class="hero-copy">
            <h1 class="display">Internships, woven to fit.</h1>
            <p class="lede">InternLoom scores every open role against your skills, city and goals, then shows you exactly why. Companies see the same score from the other side.</p>
            <div class="hero-actions">
              <a class="btn btn-mint" href="#/register?role=STUDENT">Find internships ${icon('arrow', 16)}</a>
              <a class="btn btn-slate" href="#/register?role=COMPANY">Hire interns</a>
            </div>
          </div>
          <div class="hero-loom-wrap">
            <p class="loom-hint mono" aria-hidden="true">Swipe to see all four roles</p>
            <div class="hero-loom" id="loom">${loom(have)}</div>
            <p class="sr-only" aria-live="polite" id="loom-live"></p>
          </div>
        </section>

        <div class="hatch" aria-hidden="true"></div>

        <section class="section shell" id="how">
          <p class="section-tag mono">[ For students ]</p>
          <h2 class="h2">From profile to offer in three moves</h2>
          <ol class="steps">
            <li>
              <span class="step-n mono">01</span>
              <h3>Describe what you bring</h3>
              <p>Skills, college, graduation year, CGPA, where you want to work and the stipend you need. Your profile score tells you what’s still missing.</p>
            </li>
            <li>
              <span class="step-n mono">02</span>
              <h3>Read your ranked matches</h3>
              <p>Every open role, ordered by fit. Open a match to see the skills you have, the ones you don’t, and how each factor scored.</p>
            </li>
            <li>
              <span class="step-n mono">03</span>
              <h3>Apply and follow along</h3>
              <p>Each application moves from submitted to under review, shortlisted, then accepted or rejected. You get a notification at every step.</p>
            </li>
          </ol>
        </section>

        <div class="hatch" aria-hidden="true"></div>

        <section class="section shell split" id="companies">
          <div>
            <p class="section-tag mono">[ For companies ]</p>
            <h2 class="h2">A shortlist that explains itself</h2>
            <p class="body-lg">Post a role as a draft, publish when it’s ready, and get every student ranked against it. Move applicants through review in bulk. Cap applications, set a deadline, and the role closes on its own.</p>
            <a class="btn btn-slate" href="#/register?role=COMPANY">Post your first role</a>
          </div>
          <div class="pipeline" aria-label="Application stages">
            ${[['Submitted', 'muted'], ['Under review', 'blue'], ['Shortlisted', 'pink'], ['Accepted', 'mint']].map(([s, tone], i) => html`
              <div class="pipe-step">
                <span class="pill pill-${tone}">${s}</span>
                ${i < 3 ? html`<span class="pipe-thread" aria-hidden="true"></span>` : ''}
              </div>`)}
            <p class="pipe-note">Rejected is available from any open stage. Accepted and rejected are final, and a student can withdraw until then.</p>
          </div>
        </section>

        <div class="hatch" aria-hidden="true"></div>

        <section class="section shell faq-section" id="faq">
          <div class="faq-intro">
            <p class="section-tag mono">[ Questions ]</p>
            <h2 class="h2">Before you sign up</h2>
            <p class="body-lg">Straight answers about scoring, applications and privacy.</p>
          </div>
          <div class="faq">
            ${FAQ.map(([q, a]) => html`<details><summary>${q}</summary><p>${a}</p></details>`)}
          </div>
        </section>

        <section class="closer">
          <div class="shell closer-inner">
            <h2 class="display display-sm">Start with your skills. We’ll do the weaving.</h2>
            <div class="hero-actions">
              <a class="btn btn-mint" href="#/register?role=STUDENT">Create a student account</a>
              <a class="btn btn-ghost-light" href="#/register?role=COMPANY">I’m hiring</a>
            </div>
          </div>
        </section>
      </main>

      <footer class="site-foot shell">
        ${logo()}
        <p class="mono">Internships matched on skills, with the reasons shown.</p>
      </footer>
    </div>`);

  const loomEl = root.querySelector('#loom');
  on(loomEl, 'click', '[data-skill]', (e, btn) => {
    const s = btn.dataset.skill;
    root.querySelector('.hero')?.classList.add('woven'); // the tie-on plays once
    have = new Set(have);
    if (have.has(s)) have.delete(s); else have.add(s);
    mount(loomEl, loom(have));
    loomEl.querySelector(`[data-skill="${CSS.escape(s)}"]`)?.focus();
    root.querySelector('#loom-live').textContent = `${s} ${have.has(s) ? 'added' : 'removed'}. Scores: ${ROLES.map((r) => `${r.title} ${scoreRole(r, have)}`).join(', ')}.`;
  });

  on(root, 'click', '[data-scroll]', (e, a) => {
    e.preventDefault();
    root.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
};
