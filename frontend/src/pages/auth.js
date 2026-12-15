import { html, raw, mount, $, formData } from '../lib/dom.js';
import { navigate } from '../lib/router.js';
import { auth, ApiError } from '../api.js';
import { logo, alertBox, showFieldErrors, toast } from '../ui/components.js';

// Shared frame: form on the left, a quiet woven panel on the right.
const frame = (title, sub, body, aside) => html`
  <div class="auth">
    <div class="auth-main">
      ${logo()}
      <div class="auth-card">
        <h1 class="h1">${title}</h1>
        <p class="auth-sub">${sub}</p>
        ${body}
      </div>
    </div>
    <aside class="auth-aside" aria-hidden="true">
      <div class="auth-weave"></div>
      <p class="auth-quote">${aside}</p>
    </aside>
  </div>`;

const field = ({ label, name, type = 'text', value = '', hint = '', attrs = '' }) => html`
  <div class="field">
    <label for="f-${name}">${label}</label>
    <input id="f-${name}" name="${name}" type="${type}" value="${value}" ${raw(attrs)}>
    ${hint ? html`<p class="hint">${hint}</p>` : ''}
  </div>`;

const busy = (form, on) => {
  const btn = form.querySelector('[type=submit]');
  btn.disabled = on;
  btn.setAttribute('aria-busy', String(on));
};

const FRIENDLY = {
  'Invalid OTP': 'That code doesn’t match. Check the digits and try again.',
};

const handleError = (form, alertEl, err) => {
  const msg = FRIENDLY[err.message] || err.message.replace(/^Invalid OTP\. /, 'That code doesn’t match. ');
  mount(alertEl, alertBox(msg));
  if (err instanceof ApiError) showFieldErrors(form, err.fields);
};

// ─── Sign in ─────────────────────────────────────────────────────────────────
export const renderLogin = (root, { query }) => {
  mount(root, frame(
    'Sign in',
    'Welcome back. Your matches have been re-scored since you left.',
    html`
      <form id="login" novalidate>
        <div id="alert">${query.expired ? alertBox('Your session ended. Sign in again to continue.', 'info') : ''}</div>
        ${field({ label: 'Email', name: 'email', type: 'email', value: query.email || '', attrs: 'autocomplete="email" required' })}
        ${field({ label: 'Password', name: 'password', type: 'password', attrs: 'autocomplete="current-password" required' })}
        <button class="btn btn-mint btn-block" type="submit">Sign in</button>
      </form>
      <p class="auth-switch">New to InternLoom? <a href="#/register">Create an account</a></p>
      <details class="demo">
        <summary>Use a demo account</summary>
        <p>Every demo account uses the password <code>Password123</code>.</p>
        <div class="demo-list">
          <button type="button" data-demo="alice@student.com">Alice, student</button>
          <button type="button" data-demo="hr@techcorp.com">TechCorp, company</button>
        </div>
      </details>`,
    'Skills are the warp. Roles are the weft. Where they cross, you have a match.',
  ));

  const form = $('#login', root);
  const alertEl = $('#alert', root);

  root.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => {
    form.email.value = b.dataset.demo;
    form.password.value = 'Password123';
    form.requestSubmit();
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = formData(form);
    if (!data.email || !data.password) {
      mount(alertEl, alertBox('Enter your email and password.'));
      return;
    }
    busy(form, true);
    try {
      await auth.login(data);
      const next = query.next && query.next.startsWith('/app') ? query.next : '/app';
      navigate(next);
    } catch (err) {
      if (err.code === 'EMAIL_NOT_VERIFIED') {
        toast('Verify your email to finish signing in.', 'info');
        navigate(`/verify?email=${encodeURIComponent(data.email)}`);
        return;
      }
      handleError(form, alertEl, err);
    } finally {
      busy(form, false);
    }
  });
};

// ─── Create account ──────────────────────────────────────────────────────────
export const renderRegister = (root, { query }) => {
  const role = query.role === 'COMPANY' ? 'COMPANY' : 'STUDENT';

  mount(root, frame(
    'Create your account',
    'One account per email. Pick how you’ll use InternLoom; you can’t switch later.',
    html`
      <form id="register" novalidate>
        <div id="alert"></div>
        <fieldset class="role-pick">
          <legend>I’m joining as</legend>
          <label><input type="radio" name="role" value="STUDENT" ${role === 'STUDENT' ? raw('checked') : ''}><span><strong>A student</strong>Find and apply to internships</span></label>
          <label><input type="radio" name="role" value="COMPANY" ${role === 'COMPANY' ? raw('checked') : ''}><span><strong>A company</strong>Post roles and review applicants</span></label>
        </fieldset>
        ${field({ label: role === 'COMPANY' ? 'Company name' : 'Full name', name: 'name', attrs: 'autocomplete="name" required minlength="2"' })}
        ${field({ label: 'Email', name: 'email', type: 'email', attrs: 'autocomplete="email" required' })}
        ${field({ label: 'Password', name: 'password', type: 'password', hint: 'At least 8 characters, with an uppercase letter, a lowercase letter and a number.', attrs: 'autocomplete="new-password" required minlength="8"' })}
        <button class="btn btn-mint btn-block" type="submit">Create account</button>
      </form>
      <p class="auth-switch">Already have an account? <a href="#/login">Sign in</a></p>`,
    'Companies on InternLoom see a ranked, explained shortlist for every role they post.',
  ));

  const form = $('#register', root);
  const alertEl = $('#alert', root);

  form.addEventListener('change', (e) => {
    if (e.target.name === 'role') {
      form.querySelector('label[for=f-name]').textContent = e.target.value === 'COMPANY' ? 'Company name' : 'Full name';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = formData(form);
    const problems = [];
    if (!data.name || data.name.length < 2) problems.push({ field: 'name', message: 'Enter at least 2 characters' });
    if (!/^\S+@\S+\.\S+$/.test(data.email || '')) problems.push({ field: 'email', message: 'Enter a valid email address' });
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(data.password || '')) problems.push({ field: 'password', message: 'Use 8+ characters with an uppercase letter, a lowercase letter and a number' });
    showFieldErrors(form, problems);
    if (problems.length) return;

    busy(form, true);
    try {
      const res = await auth.register(data);
      if (res.data.otp) sessionStorage.setItem('il.devOtp', res.data.otp);
      navigate(`/verify?email=${encodeURIComponent(data.email)}`);
    } catch (err) {
      handleError(form, alertEl, err);
    } finally {
      busy(form, false);
    }
  });
};

// ─── Verify email ────────────────────────────────────────────────────────────
export const renderVerify = (root, { query }) => {
  const email = query.email || '';
  const devOtp = sessionStorage.getItem('il.devOtp');

  // Without a mail server (development), the API hands the code back instead of
  // emailing it. Say so plainly rather than pretending an email went out.
  const devCode = (code) => html`
    <div class="dev-code" role="status">
      <p>This server can’t send email yet, so your code is shown here instead.</p>
      <p class="dev-code-row"><span class="dev-code-num">${code}</span><button type="button" class="btn btn-slate btn-sm" data-fill="${code}">Use this code</button></p>
    </div>`;

  mount(root, frame(
    devOtp ? 'Verify your email' : 'Check your email',
    devOtp
      ? `Enter the 6-digit code for ${email || 'your account'} to finish creating it.`
      : (email ? `Enter the 6-digit code we sent to ${email}.` : 'Enter the 6-digit code from your email.'),
    html`
      <form id="verify" novalidate>
        <div id="dev-slot">${devOtp ? devCode(devOtp) : ''}</div>
        <div id="alert"></div>
        ${email ? '' : field({ label: 'Email', name: 'email', type: 'email', attrs: 'autocomplete="email" required' })}
        <div class="field">
          <label for="f-otp">Verification code</label>
          <input id="f-otp" name="otp" class="otp-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="\\d{6}" required>
        </div>
        <button class="btn btn-mint btn-block" type="submit">Verify email</button>
      </form>
      <p class="auth-switch">No code? <button class="link-btn" id="resend" type="button">Send a new one</button></p>`,
    'Five wrong codes clear the current one, so nobody can guess their way in.',
  ));

  const form = $('#verify', root);
  const alertEl = $('#alert', root);
  const emailOf = () => email || form.email?.value.trim();

  form.otp.addEventListener('input', () => { form.otp.value = form.otp.value.replace(/\D/g, '').slice(0, 6); });
  $('#dev-slot', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-fill]');
    if (!b) return;
    form.otp.value = b.dataset.fill;
    form.otp.focus();
  });

  $('#resend', root).addEventListener('click', async () => {
    if (!emailOf()) { mount(alertEl, alertBox('Enter your email first.')); return; }
    try {
      const res = await auth.resendOtp(emailOf());
      if (res.data.otp) sessionStorage.setItem('il.devOtp', res.data.otp);
      mount(alertEl, '');
      if (res.data.otp) mount($('#dev-slot', root), devCode(res.data.otp));
      else mount(alertEl, alertBox('If that email is waiting for verification, a new code is on its way.', 'info'));
    } catch (err) {
      mount(alertEl, alertBox(err.message));
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(form.otp.value)) {
      showFieldErrors(form, [{ field: 'otp', message: 'Enter all 6 digits' }]);
      return;
    }
    busy(form, true);
    try {
      await auth.verifyOtp({ email: emailOf(), otp: form.otp.value });
      sessionStorage.removeItem('il.devOtp');
      toast('Email verified. Sign in to continue.');
      navigate(`/login?email=${encodeURIComponent(emailOf())}`);
    } catch (err) {
      handleError(form, alertEl, err);
    } finally {
      busy(form, false);
    }
  });
};
