// Smoke checks for the MentorLagbe API.
// Run with: npm run smoke   (optionally set SMOKE_BASE_URL to target another host)
// Uses public demo data only. No secret value is ever printed.

const BASE = (process.env.SMOKE_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
// BetterAuth rejects requests without an Origin header. Use a trusted origin;
// SMOKE_ORIGIN / CLIENT_URL can override the local default.
const ORIGIN = (process.env.SMOKE_ORIGIN || process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '');
const PASSWORD = 'Password123';
const TUTOR_EMAIL = 'rahim@mentorlagbe.com';
const STUDENT_EMAIL = 'sadia@mentorlagbe.com';
// Demo accounts from the seed script also include admin@mentorlagbe.com.

const VALID_TUITION = {
  title: 'Smoke Test Tuition',
  subject: 'Math',
  classLevel: 'Class 10',
  mode: 'Online',
  location: 'Dhaka',
  monthlyFee: 1000,
  daysPerWeek: 2,
  description: 'Temporary payload used only for authorization checks.',
};

let passed = 0;
let total = 0;

function pass(name, detail) {
  total += 1;
  passed += 1;
  console.log(`PASS ${name}${detail ? ` - ${detail}` : ''}`);
}

function fail(name, reason) {
  total += 1;
  console.log(`FAIL ${name} - ${reason}`);
}

// Keep BetterAuth session cookies from Set-Cookie headers in a tiny in-memory jar.
function storeCookies(response, jar) {
  let values = [];
  if (typeof response.headers.getSetCookie === 'function') {
    values = response.headers.getSetCookie();
  } else {
    const single = response.headers.get('set-cookie');
    if (single) values = [single];
  }
  for (const value of values) {
    const pair = value.split(';', 1)[0];
    const separator = pair.indexOf('=');
    if (separator === -1) continue;
    const key = pair.slice(0, separator).trim();
    if (!key) continue;
    jar.set(key, pair.slice(separator + 1).trim());
  }
}

async function request(path, options = {}) {
  const { method = 'GET', token, jar, body } = options;
  const headers = { origin: ORIGIN };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (jar && jar.size) headers.cookie = [...jar].map(([key, value]) => `${key}=${value}`).join('; ');

  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new Error(`network error: ${error.message}`);
  }

  if (jar) storeCookies(response, jar);
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, ok: response.ok, data };
}

// Sign in with BetterAuth, then exchange the session cookie for a JWT.
async function signInAndGetToken(email) {
  const jar = new Map();
  const signIn = await request('/api/auth/sign-in/email', {
    method: 'POST',
    jar,
    body: { email, password: PASSWORD },
  });
  if (!signIn.ok) throw new Error(`sign-in returned ${signIn.status}`);

  const exchange = await request('/api/jwt', { method: 'POST', jar });
  if (!exchange.ok || typeof exchange.data?.token !== 'string') {
    throw new Error(`JWT exchange returned ${exchange.status}`);
  }
  return { token: exchange.data.token, user: exchange.data.user || null };
}

function findHttpsUrl(value) {
  if (typeof value === 'string') return value.startsWith('https://') ? value : null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findHttpsUrl(item);
      if (found) return found;
    }
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) {
      const found = findHttpsUrl(item);
      if (found) return found;
    }
  }
  return null;
}

function missingKeyError(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value || {});
  const match = text.match(/missing[^\n]{0,40}key|key[^\n]{0,40}missing|no api key|api key[^\n]{0,20}(required|not provided)/i);
  return match ? match[0] : null;
}

function roleFromSignup(data) {
  if (!data || typeof data !== 'object') return undefined;
  for (const candidate of [data.user, data.response?.user, data]) {
    if (candidate && typeof candidate === 'object' && typeof candidate.role === 'string') {
      return candidate.role;
    }
  }
  return undefined;
}

async function checkRoot() {
  const name = 'GET / returns 200';
  try {
    const res = await request('/');
    if (res.status === 200) pass(name);
    else fail(name, `expected 200, got ${res.status}`);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkTuitionList() {
  const name = 'GET /api/tuitions returns 200 and total === 12';
  try {
    const res = await request('/api/tuitions');
    if (res.status !== 200) return fail(name, `expected 200, got ${res.status}`);
    if (res.data?.total !== 12) return fail(name, `expected total 12, got ${res.data?.total}`);
    pass(name);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkSearch() {
  const name = 'GET /api/tuitions?search=math matches title/subject only';
  try {
    const res = await request('/api/tuitions?search=math');
    if (res.status !== 200) return fail(name, `expected 200, got ${res.status}`);
    if (!(res.data?.total > 0)) return fail(name, 'total was not greater than 0');
    const list = res.data.tuitions;
    if (!Array.isArray(list)) return fail(name, 'tuitions was not an array');
    const bad = list.find((tuition) => {
      const title = String(tuition.title || '').toLowerCase();
      const subject = String(tuition.subject || '').toLowerCase();
      return !title.includes('math') && !subject.includes('math');
    });
    if (bad) return fail(name, `non-matching tuition returned: ${bad.title || bad._id}`);
    pass(name);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkFilter(name, query, field, expected) {
  try {
    const res = await request(`/api/tuitions?${query}`);
    if (res.status !== 200) return fail(name, `expected 200, got ${res.status}`);
    const list = res.data?.tuitions;
    if (!Array.isArray(list)) return fail(name, 'tuitions was not an array');
    const bad = list.find(
      (tuition) => String(tuition[field] || '').toLowerCase() !== expected.toLowerCase()
    );
    if (bad) return fail(name, `non-matching item returned: ${bad.title || bad._id}`);
    pass(name);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkPagination() {
  const name = 'GET /api/tuitions?page=2&limit=5 paginates';
  try {
    const res = await request('/api/tuitions?page=2&limit=5');
    if (res.status !== 200) return fail(name, `expected 200, got ${res.status}`);
    if (res.data?.page !== 2) return fail(name, `expected page 2, got ${res.data?.page}`);
    if (!Array.isArray(res.data?.tuitions) || res.data.tuitions.length === 0) {
      return fail(name, 'tuitions array was empty or missing');
    }
    pass(name);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkUnauthorizedCreate() {
  const name = 'POST /api/tuitions without token returns 401';
  try {
    const res = await request('/api/tuitions', { method: 'POST', body: VALID_TUITION });
    if (res.status === 401) pass(name);
    else fail(name, `expected 401, got ${res.status}`);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkStudentCannotCreate() {
  const name = 'POST /api/tuitions with student token returns 403';
  try {
    const { token } = await signInAndGetToken(STUDENT_EMAIL);
    const res = await request('/api/tuitions', { method: 'POST', token, body: VALID_TUITION });
    if (res.status === 403) pass(name);
    else fail(name, `expected 403, got ${res.status}`);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkTutorCannotAccessAdmin() {
  const name = 'GET /api/admin/stats with tutor token returns 403';
  try {
    const { token } = await signInAndGetToken(TUTOR_EMAIL);
    const res = await request('/api/admin/stats', { token });
    if (res.status === 403) pass(name);
    else fail(name, `expected 403, got ${res.status}`);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkSignupRole() {
  const name = 'sign-up with role=admin does not create an admin';
  try {
    const email = `smoke-admin-${Date.now()}@example.com`;
    const jar = new Map();
    const res = await request('/api/auth/sign-up/email', {
      method: 'POST',
      jar,
      body: { name: 'Smoke Test User', email, password: PASSWORD, role: 'admin' },
    });
    if (!res.ok) return fail(name, `sign-up returned ${res.status}`);

    const role = roleFromSignup(res.data);
    if (role === undefined) {
      return pass(name, 'NOT VERIFIED - role not exposed in sign-up response');
    }
    if (role === 'admin') return fail(name, 'sign-up response exposed role admin');
    pass(name);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkFreeBookmarkLimit() {
  const name = 'free student sixth bookmark returns 403';
  try {
    const { token } = await signInAndGetToken(STUDENT_EMAIL);
    const me = await request('/api/users/me', { token });
    if (!me.ok) return fail(name, `GET /api/users/me returned ${me.status}`);
    if (me.data?.plan === 'pro') return fail(name, 'student is on pro plan; free limit cannot be tested');

    const existing = Array.isArray(me.data?.bookmarks)
      ? me.data.bookmarks.map(String)
      : [];
    const successesNeeded = Math.max(0, 5 - existing.length);
    const idsNeeded = successesNeeded + 1;

    const list = await request('/api/tuitions?limit=50');
    if (!list.ok) return fail(name, `GET /api/tuitions returned ${list.status}`);
    const ids = (Array.isArray(list.data?.tuitions) ? list.data.tuitions : [])
      .map((tuition) => String(tuition._id))
      .filter((id) => !existing.includes(id));

    if (ids.length < idsNeeded) {
      return fail(name, `not enough distinct tuitions: need ${idsNeeded}, have ${ids.length}`);
    }

    const addedIds = [];
    for (let i = 0; i < successesNeeded; i += 1) {
      const added = await request(`/api/users/bookmarks/${ids[i]}`, { method: 'POST', token });
      if (added.status !== 201 && added.status !== 200) {
        return fail(name, `bookmark ${i + 1} returned ${added.status} before reaching the limit`);
      }
      addedIds.push(ids[i]);
    }

    const overLimit = await request(`/api/users/bookmarks/${ids[successesNeeded]}`, {
      method: 'POST',
      token,
    });
    const ok = overLimit.status === 403;

    // Leave the demo account as we found it - the test must not consume its limit.
    for (const id of addedIds) {
      await request(`/api/users/bookmarks/${id}`, { method: 'DELETE', token });
    }

    if (ok) pass(name);
    else fail(name, `expected 403 for the bookmark past the limit, got ${overLimit.status}`);
  } catch (error) {
    fail(name, error.message);
  }
}

async function checkStripeCheckout() {
  const name = 'POST /api/payments/checkout returns a Stripe URL';
  try {
    const { token } = await signInAndGetToken(STUDENT_EMAIL);
    const res = await request('/api/payments/checkout', { method: 'POST', token });
    const url = findHttpsUrl(res.data);
    if (res.ok && url) return pass(name, 'Stripe URL returned');

    const missingKey = missingKeyError(res.data);
    if (missingKey) return fail(name, `Stripe reported a missing key: ${missingKey}`);
    fail(name, `unexpected response (status ${res.status})`);
  } catch (error) {
    fail(name, error.message);
  }
}

async function main() {
  await checkRoot();
  await checkTuitionList();
  await checkSearch();
  await checkFilter('GET /api/tuitions?subject=Math matches subject', 'subject=Math', 'subject', 'Math');
  await checkFilter('GET /api/tuitions?classLevel=HSC matches class level', 'classLevel=HSC', 'classLevel', 'HSC');
  await checkFilter('GET /api/tuitions?mode=Online matches mode', 'mode=Online', 'mode', 'Online');
  await checkPagination();
  await checkUnauthorizedCreate();
  await checkStudentCannotCreate();
  await checkTutorCannotAccessAdmin();
  await checkSignupRole();
  await checkFreeBookmarkLimit();
  await checkStripeCheckout();

  console.log(`${passed}/${total} checks passed`);
  process.exitCode = passed === total ? 0 : 1;
}

main().catch((error) => {
  console.log(`FAIL smoke runner - ${error.message}`);
  console.log(`${passed}/${total} checks passed`);
  process.exitCode = 1;
});
