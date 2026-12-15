// ─── Hash router ─────────────────────────────────────────────────────────────
// Routes look like '/app/jobs/:id'. Hash URLs keep deep links working on any
// static host without server rewrites.

const routes = [];
let notFound = () => {};
let beforeEach = () => true;

export const route = (pattern, handler, meta = {}) => {
  const keys = [];
  const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
  routes.push({ regex, keys, handler, meta });
};

export const fallback = (handler) => { notFound = handler; };
export const guard = (fn) => { beforeEach = fn; };

export const current = () => {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  const [path, search = ''] = hash.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(search)) };
};

export const navigate = (to, { replace = false } = {}) => {
  const target = `#${to}`;
  if (window.location.hash === target) {
    resolve();
  } else if (replace) {
    window.location.replace(target);
  } else {
    window.location.hash = to;
  }
};

export const resolve = () => {
  const { path, query } = current();
  for (const r of routes) {
    const match = path.match(r.regex);
    if (!match) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
    const ctx = { path, params, query, meta: r.meta };
    if (beforeEach(ctx) === false) return;
    r.handler(ctx);
    return;
  }
  notFound({ path, query });
};

export const start = () => {
  window.addEventListener('hashchange', resolve);
  resolve();
};
