import '@fontsource/anybody/700.css';
import '@fontsource/anybody/800.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/site.css';
import './styles/app.css';

import { route, fallback, guard, start, navigate, current } from './lib/router.js';
import { session } from './api.js';
import { renderLanding } from './pages/landing.js';
import { renderLogin, renderRegister, renderVerify } from './pages/auth.js';
import { renderApp, resetShell } from './pages/app/shell.js';
import { notificationsPage } from './pages/app/shared.js';
import {
  studentOverview, studentMatches, studentBrowse, studentApplications, studentProfile,
} from './pages/app/student.js';
import {
  companyOverview, companyJobs, companyJobForm, companyJobDetail, companyProfile,
} from './pages/app/company.js';

const root = document.getElementById('root');

const publicPage = (render, title) => (ctx) => {
  resetShell();
  document.title = title;
  render(root, ctx);
  window.scrollTo(0, 0);
};

/** One app route, resolved per role: { STUDENT: page, COMPANY: page }. */
const appPage = (section, pages) => (ctx) => {
  const page = pages[session.user.role];
  if (!page) { navigate('/app', { replace: true }); return; }
  renderApp(root, ctx, section, page);
};

route('/', publicPage(renderLanding, 'InternLoom: internships, woven to fit'));
route('/login', publicPage(renderLogin, 'Sign in · InternLoom'), { guest: true });
route('/register', publicPage(renderRegister, 'Create account · InternLoom'), { guest: true });
route('/verify', publicPage(renderVerify, 'Verify email · InternLoom'), { guest: true });

route('/app', () => navigate('/app/overview', { replace: true }), { auth: true });
route('/app/overview', appPage('overview', { STUDENT: studentOverview, COMPANY: companyOverview }), { auth: true });
route('/app/matches', appPage('matches', { STUDENT: studentMatches }), { auth: true });
route('/app/applications', appPage('applications', { STUDENT: studentApplications }), { auth: true });
route('/app/jobs', appPage('jobs', { STUDENT: studentBrowse, COMPANY: companyJobs }), { auth: true });
route('/app/jobs/new', appPage('jobs/new', { COMPANY: companyJobForm }), { auth: true });
route('/app/jobs/:id/edit', appPage('jobs', { COMPANY: companyJobForm }), { auth: true });
route('/app/jobs/:id', appPage('jobs', { COMPANY: companyJobDetail }), { auth: true });
route('/app/notifications', appPage('notifications', { STUDENT: notificationsPage, COMPANY: notificationsPage }), { auth: true });
route('/app/profile', appPage('profile', { STUDENT: studentProfile, COMPANY: companyProfile }), { auth: true });

/** The full current location (path + query), for returning after sign-in. */
const here = () => window.location.hash.replace(/^#/, '') || '/';

guard(({ meta }) => {
  if (meta.auth && !session.signedIn) {
    session.clear(); // drop any half-valid leftovers (e.g. an il.user without a role)
    navigate(`/login?next=${encodeURIComponent(here())}`, { replace: true });
    return false;
  }
  if (meta.guest && session.signedIn) {
    navigate('/app', { replace: true });
    return false;
  }
  return true;
});

fallback(({ path }) => navigate(path.startsWith('/app') && session.signedIn ? '/app' : '/', { replace: true }));

window.addEventListener('auth:expired', () => {
  resetShell();
  const back = current().path.startsWith('/app') ? `&next=${encodeURIComponent(here())}` : '';
  navigate(`/login?expired=1${back}`, { replace: true });
});

start();
