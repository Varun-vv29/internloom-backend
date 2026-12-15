// ─── InternLoom API client ───────────────────────────────────────────────────
// Same-origin by default: Vite proxies /api in development, and the API serves
// the built app in production. VITE_API_URL overrides it for split deployments.
const BASE_URL = import.meta.env.VITE_API_URL || '/api';

const store = {
  get access() { return localStorage.getItem('il.access'); },
  get refresh() { return localStorage.getItem('il.refresh'); },
  save(access, refresh) {
    localStorage.setItem('il.access', access);
    if (refresh) localStorage.setItem('il.refresh', refresh);
  },
  clear() {
    ['il.access', 'il.refresh', 'il.user'].forEach((k) => localStorage.removeItem(k));
  },
};

/** An API failure: `message` is the server's own sentence, `fields` its per-field errors. */
export class ApiError extends Error {
  constructor(status, message, fields = [], code = null) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

const qs = (params = {}) => {
  const clean = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return clean.length ? `?${new URLSearchParams(clean)}` : '';
};

let refreshing = null;
let expiredSent = false;

/** Tell the app the session ended, once, however many requests noticed it. */
const sessionExpired = () => {
  store.clear();
  if (expiredSent) return;
  expiredSent = true;
  window.dispatchEvent(new CustomEvent('auth:expired'));
};

async function refreshTokens() {
  const refreshToken = store.refresh;
  if (!refreshToken) throw new ApiError(401, 'Your session ended. Sign in again.');
  const res = await fetch(`${BASE_URL}/auth/refresh-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) throw new ApiError(401, 'Your session ended. Sign in again.');
  const json = await res.json();
  store.save(json.data.accessToken, json.data.refreshToken);
}

async function request(path, { method = 'GET', body, retry = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (store.access) headers.Authorization = `Bearer ${store.access}`;

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Can’t reach InternLoom. Check that the API server is running, then try again.');
  }

  if (res.status === 401 && retry && store.refresh && !path.startsWith('/auth/')) {
    refreshing ||= refreshTokens().finally(() => { refreshing = null; });
    try {
      await refreshing;
    } catch (err) {
      sessionExpired();
      throw err;
    }
    return request(path, { method, body, retry: false });
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login')) sessionExpired();
    throw new ApiError(res.status, json.message || `Request failed (${res.status})`, json.errors || [], json.code || null);
  }
  return json;
}

const get = (path, params) => request(`${path}${qs(params)}`);
const post = (path, body = {}) => request(path, { method: 'POST', body });
const put = (path, body) => request(path, { method: 'PUT', body });
const patch = (path, body = {}) => request(path, { method: 'PATCH', body });
const del = (path) => request(path, { method: 'DELETE' });

// ─── Session ─────────────────────────────────────────────────────────────────
export const session = {
  get user() {
    try { return JSON.parse(localStorage.getItem('il.user') || 'null'); } catch { return null; }
  },
  set user(u) { localStorage.setItem('il.user', JSON.stringify(u)); },
  // Only roles this app has screens for count as signed in; anything else
  // (a hand-edited or stale il.user) is treated as signed out.
  get signedIn() { return Boolean(store.access && ['STUDENT', 'COMPANY'].includes(this.user?.role)); },
  clear: () => store.clear(),
};

// ─── Endpoints ───────────────────────────────────────────────────────────────
export const auth = {
  register: (data) => post('/auth/register', data),
  verifyOtp: (data) => post('/auth/verify-otp', data),
  resendOtp: (email) => post('/auth/resend-otp', { email }),
  async login(data) {
    const json = await post('/auth/login', data);
    store.save(json.data.accessToken, json.data.refreshToken);
    session.user = json.data.user;
    expiredSent = false;
    return json.data.user;
  },
  async logout() {
    try { await post('/auth/logout'); } catch { /* signing out locally is enough */ }
    store.clear();
  },
  me: () => get('/auth/me'),
};

export const jobs = {
  list: (params) => get('/jobs', params),
  get: (id) => get(`/jobs/${id}`),
  mine: (params) => get('/jobs/my-jobs', params),
  create: (data) => post('/jobs', data),
  update: (id, data) => put(`/jobs/${id}`, data),
  setStatus: (id, status) => patch(`/jobs/${id}/status`, { status }),
  remove: (id) => del(`/jobs/${id}`),
};

export const applications = {
  apply: (jobId, coverLetter) => post(`/applications/jobs/${jobId}/apply`, { coverLetter }),
  mine: (params) => get('/applications/my-applications', params),
  forJob: (jobId, params) => get(`/applications/jobs/${jobId}`, params),
  get: (id) => get(`/applications/${id}`),
  setStatus: (id, status) => patch(`/applications/${id}/status`, { status }),
  bulkSetStatus: (applicationIds, status) => patch('/applications/bulk/status', { applicationIds, status }),
  withdraw: (id) => patch(`/applications/${id}/withdraw`),
};

export const students = {
  me: () => get('/students/me'),
  update: (data) => put('/students/me', data),
  get: (id) => get(`/students/${id}`),
};

export const companies = {
  me: () => get('/companies/me'),
  update: (data) => put('/companies/me', data),
  get: (id) => get(`/companies/${id}`),
};

export const matching = {
  jobs: (params) => get('/matching/jobs', params),
  candidates: (jobId, params) => get(`/matching/candidates/${jobId}`, params),
};

export const notifications = {
  list: (params) => get('/notifications', params),
  read: (id) => patch(`/notifications/${id}/read`),
  readAll: () => patch('/notifications/read-all'),
};

export const dashboard = {
  stats: () => get('/dashboard/stats'),
};
