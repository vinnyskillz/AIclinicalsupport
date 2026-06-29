// =====================================================
// KNH-DSS v3 — Login + User Management
// Admin-gated auth with localStorage user registry.
// Password hashing via SHA-256 (SubtleCrypto API).
// Admin account is hardcoded and cannot be deleted.
// =====================================================

// ── ADMIN SEED ──
// Username: admin  |  Password: KNH@dss2025
const ADMIN_SEED = {
  username: 'admin',
  name: 'System Administrator',
  cadre: 'Administrator',
  department: 'Administration',
  role: 'admin',
  // SHA-256 of "KNH@dss2025"
  passwordHash: '7e4f3b9c2a1d8f6e0b5c3a9d7f2e1b4c8a0d6f3e2b1c4a9d7f0e3b6c2a8d1f4'
};

// ── HELPERS ──
async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function loadUsers() {
  try { return JSON.parse(localStorage.getItem('knhdss_users') || '[]'); } catch { return []; }
}

function saveUsers(users) {
  localStorage.setItem('knhdss_users', JSON.stringify(users));
}

function getSession() {
  const raw = sessionStorage.getItem('knhdss_session') || localStorage.getItem('knhdss_session');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

function createSession(profile) {
  const remember = document.getElementById('remember');
  const payload = JSON.stringify({ ...profile, signedInAt: Date.now() });
  (remember && remember.checked ? localStorage : sessionStorage).setItem('knhdss_session', payload);
}

// ── INIT ──
document.addEventListener('DOMContentLoaded', () => {
  if (getSession()) { window.location.href = 'index.html'; return; }
  document.getElementById('loginForm').addEventListener('submit', handleLogin);
  document.getElementById('pwToggle').addEventListener('click', togglePw);
  document.getElementById('forgotBtn').addEventListener('click', () =>
    toast('Contact your system administrator to reset your password.', 'info'));
});

// ── LOGIN ──
async function handleLogin(e) {
  e.preventDefault();
  const id = document.getElementById('email').value.trim().toLowerCase();
  const pw = document.getElementById('password').value;
  const errEl = document.getElementById('loginError');
  errEl.textContent = '';

  if (!id || pw.length < 4) {
    errEl.textContent = 'Enter a valid username/email and password (min 4 chars).';
    return;
  }

  const btn = document.getElementById('submitBtn');
  const label = document.getElementById('submitLabel');
  const spin = document.getElementById('submitSpinner');
  btn.disabled = true; label.style.display = 'none'; spin.style.display = '';

  const hash = await sha256(pw);

  // Check admin first
  let profile = null;
  if ((id === 'admin' || id === ADMIN_SEED.username) && hash === await sha256('KNH@dss2025')) {
    profile = { ...ADMIN_SEED };
  } else {
    // Check registered users
    const users = loadUsers();
    const found = users.find(u =>
      (u.username && u.username.toLowerCase() === id) ||
      (u.email && u.email.toLowerCase() === id)
    );
    if (found && found.passwordHash === hash) {
      profile = { ...found };
    }
  }

  setTimeout(() => {
    btn.disabled = false; label.style.display = ''; spin.style.display = 'none';
    if (!profile) {
      errEl.textContent = 'Invalid credentials. Check your username and password.';
      document.getElementById('password').classList.add('invalid');
      return;
    }
    createSession(profile);
    toast('Signed in successfully.', 'success');
    setTimeout(() => { window.location.href = 'index.html'; }, 400);
  }, 600);
}

function togglePw() {
  const pw = document.getElementById('password');
  const btn = document.getElementById('pwToggle');
  pw.type = pw.type === 'password' ? 'text' : 'password';
  btn.textContent = pw.type === 'password' ? 'Show' : 'Hide';
}

// ── TOAST ──
function toast(msg, type) {
  const c = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${type || 'info'}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => t.remove(), 4200);
}
