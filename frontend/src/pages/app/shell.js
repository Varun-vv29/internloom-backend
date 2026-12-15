import { html, raw, mount, $, on, initials } from '../../lib/dom.js';
import { navigate } from '../../lib/router.js';
import { auth, session, notifications } from '../../api.js';
import { icon, logo, skeleton, errorBox } from '../../ui/components.js';

const NAV = {
  STUDENT: [
    ['overview', 'Overview', 'grid'],
    ['matches', 'Matches', 'spark'],
    ['jobs', 'Browse roles', 'search'],
    ['applications', 'Applications', 'doc'],
    ['notifications', 'Notifications', 'bell'],
    ['profile', 'Profile', 'user'],
  ],
  COMPANY: [
    ['overview', 'Overview', 'grid'],
    ['jobs', 'Roles', 'briefcase'],
    ['jobs/new', 'Post a role', 'plus'],
    ['notifications', 'Notifications', 'bell'],
    ['profile', 'Company profile', 'building'],
  ],
};

let shellRoot = null;

/** Refresh the unread badge in the sidebar and top bar. */
export const refreshUnread = async () => {
  try {
    const res = await notifications.list({ limit: 1 });
    const n = res.data.unreadCount || 0;
    document.querySelectorAll('[data-unread]').forEach((el) => {
      el.textContent = n > 99 ? '99+' : String(n);
      el.hidden = n === 0;
    });
  } catch { /* badge is decorative; ignore */ }
};

const sidebar = (role, active) => html`
  <aside class="sidebar" id="sidebar">
    <div class="sidebar-top">${logo('#/app')}</div>
    <nav aria-label="Main">
      <ul>
        ${NAV[role].map(([key, label, ic]) => html`
          <li>
            <a href="#/app/${key}" class="side-link ${active === key ? 'is-active' : ''}" ${active === key ? raw('aria-current="page"') : ''}>
              ${icon(ic)}<span>${label}</span>
              ${key === 'notifications' ? html`<b class="badge" data-unread hidden></b>` : ''}
            </a>
          </li>`)}
      </ul>
    </nav>
    <div class="sidebar-foot">
      <div class="who">
        <span class="avatar" aria-hidden="true">${initials(session.user?.name || session.user?.email || '?')}</span>
        <span class="who-text">
          <strong>${session.user?.name || session.user?.email}</strong>
          <span class="mono">${role === 'COMPANY' ? 'Company' : 'Student'}</span>
        </span>
      </div>
      <button class="side-link" data-action="logout">${icon('logout')}<span>Sign out</span></button>
    </div>
  </aside>`;

/**
 * Render the app frame once per visit, then swap only the content area.
 * `page` is an async function (contentEl, ctx) that renders the section.
 */
export const renderApp = async (root, ctx, section, page) => {
  const user = session.user;
  if (!user) { navigate('/login', { replace: true }); return; }

  if (!shellRoot || !root.contains(shellRoot)) {
    mount(root, html`
      <div class="app" id="app-shell">
        <div class="app-side-wrap"></div>
        <div class="scrim" aria-hidden="true"></div>
        <div class="app-main">
          <a class="skip" href="#content">Skip to content</a>
          <header class="topbar">
            <button class="icon-btn menu-btn" data-action="menu" aria-label="Open menu" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button>
            <div class="topbar-title" id="page-title"></div>
            <a class="icon-btn bell" href="#/app/notifications" aria-label="Notifications">${icon('bell')}<b class="badge" data-unread hidden></b></a>
          </header>
          <main id="content" class="content" tabindex="-1"></main>
        </div>
      </div>`);
    shellRoot = $('#app-shell', root);

    on(shellRoot, 'click', '[data-action=logout]', async () => {
      await auth.logout();
      shellRoot = null;
      navigate('/login');
    });
    // Small screens: the sidebar is a drawer. Closed, it's inert (no Tab stops
    // off-screen); open, the page behind it is inert and focus moves inside.
    const drawerMode = matchMedia('(max-width: 900px)');
    const sideWrap = $('.app-side-wrap', shellRoot);
    const mainEl = $('.app-main', shellRoot);
    const menuBtn = $('.menu-btn', shellRoot);
    const syncInert = () => {
      const open = shellRoot.classList.contains('menu-open');
      sideWrap.inert = drawerMode.matches && !open;
      mainEl.inert = drawerMode.matches && open;
    };
    const closeMenu = ({ restoreFocus = true } = {}) => {
      if (!shellRoot.classList.contains('menu-open')) return;
      shellRoot.classList.remove('menu-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      syncInert();
      if (restoreFocus) menuBtn.focus();
    };
    on(shellRoot, 'click', '[data-action=menu]', () => {
      shellRoot.classList.add('menu-open');
      menuBtn.setAttribute('aria-expanded', 'true');
      syncInert();
      sideWrap.querySelector('.side-link')?.focus();
    });
    drawerMode.addEventListener('change', () => { shellRoot.classList.remove('menu-open'); syncInert(); });
    syncInert();
    on(shellRoot, 'click', '.side-link', () => closeMenu({ restoreFocus: false }));
    on(shellRoot, 'click', '.scrim', () => closeMenu());
    shellRoot.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && shellRoot.classList.contains('menu-open')) closeMenu();
    });

    // Fill in the display name once (login only returns id/email/role).
    if (!user.name) {
      auth.me().then((res) => {
        const profile = res.data.student || res.data.company;
        session.user = { ...user, name: profile?.name, isVerified: res.data.isVerified };
        mount($('.app-side-wrap', shellRoot), sidebar(user.role, section));
        refreshUnread();
      }).catch(() => {});
    }
  }

  mount($('.app-side-wrap', shellRoot), sidebar(user.role, section));
  refreshUnread();

  const content = $('#content', shellRoot);
  const titleEl = $('#page-title', shellRoot);
  const setTitle = (t) => { titleEl.textContent = t; document.title = `${t} · InternLoom`; };

  // Each render gets a fresh element, so delegated listeners never pile up.
  const run = async () => {
    const pageEl = document.createElement('div');
    pageEl.className = 'page';
    content.replaceChildren(pageEl);
    mount(pageEl, skeleton(4));
    try {
      await page(pageEl, { ...ctx, setTitle, rerender: run });
    } catch (err) {
      mount(pageEl, errorBox(err.message));
      pageEl.querySelector('[data-action=retry]')?.addEventListener('click', run);
    }
  };
  await run();
  content.focus({ preventScroll: true });
  window.scrollTo(0, 0);
};

export const resetShell = () => { shellRoot = null; };
