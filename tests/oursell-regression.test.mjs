import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.OURSELL_TEST_URL || 'http://localhost:3005';

async function loginStore(storeSlug, identifier, secret, roleIntent) {
  const res = await fetch(`${BASE_URL}/api/store/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeSlug, identifier, secret, roleIntent, rememberMe: true }),
  });
  const cookie = res.headers.getSetCookie
    ? res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    : res.headers.get('set-cookie') || '';
  const data = await res.json();
  return { status: res.status, cookie, data };
}

test('Electron desktop assets and config exist', () => {
  const required = [
    'electron/main.js',
    'electron/preload.js',
    'electron/splash.html',
    'electron/offline.html',
    'electron/electron-builder.yml',
    'electron/assets/icon.ico',
    'electron/assets/icon.png',
  ];
  for (const rel of required) {
    const full = path.join(process.cwd(), rel);
    assert.ok(fs.existsSync(full), `Missing ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty ${rel}`);
  }
});

test('Unauthenticated requests to protected APIs are rejected with 401', async () => {
  const protectedGetEndpoints = [
    '/api/pos/orders?view=HISTORY',
    '/api/pos/tables',
    '/api/pos/staff',
    '/api/connect/staff',
    '/api/connect/conversations',
    '/api/ollie/conversations',
    '/api/devcore/data',
  ];
  for (const endpoint of protectedGetEndpoints) {
    const res = await fetch(`${BASE_URL}${endpoint}`);
    assert.equal(res.status, 401, `${endpoint} should return 401 when unauthenticated`);
  }

  const ollieRes = await fetch(`${BASE_URL}/api/ollie/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'How much did we sell today?' }),
  });
  assert.equal(ollieRes.status, 401, '/api/ollie/chat should return 401 when unauthenticated');
});

test('Public storefront, plan, and subscription APIs respond with 200', async () => {
  const pub = await fetch(`${BASE_URL}/api/stores/public`);
  assert.equal(pub.status, 200);
  const pubJson = await pub.json();
  assert.equal(pubJson.success, true);
  assert.ok(Array.isArray(pubJson.stores));

  const plan = await fetch(`${BASE_URL}/api/store/plan?storeId=oursell`);
  assert.equal(plan.status, 200);
  const planJson = await plan.json();
  assert.equal(planJson.success, true);
  assert.ok(planJson.plan?.id);

  const sub = await fetch(`${BASE_URL}/api/store/subscription?storeId=oursell`);
  assert.equal(sub.status, 200);
  const subJson = await sub.json();
  assert.equal(subJson.success, true);

  const sf = await fetch(`${BASE_URL}/api/storefront/oursell`);
  assert.equal(sf.status, 200);
  const sfJson = await sf.json();
  assert.equal(sfJson.found, true);
});

test('STORE_ADMIN login, POS modules, Connect, R2 status, and Ollie AI work end-to-end', async () => {
  const admin = await loginStore('oursell', 'oursell@admin', '6001', 'ADMIN');
  assert.equal(admin.status, 200);
  assert.equal(admin.data.success, true);
  assert.equal(admin.data.session?.role, 'STORE_ADMIN');

  const endpoints = [
    '/api/pos/orders?view=HISTORY',
    '/api/pos/orders?view=PAY_ORDER',
    '/api/pos/tables',
    '/api/pos/staff',
    '/api/pos/products',
    '/api/connect/staff',
    '/api/connect/conversations',
    '/api/storage/r2/files',
    '/api/ollie/conversations',
  ];

  for (const ep of endpoints) {
    const res = await fetch(`${BASE_URL}${ep}`, { headers: { Cookie: admin.cookie } });
    assert.equal(res.status, 200, `${ep} failed with ${res.status}`);
    const json = await res.json();
    assert.equal(json.success, true, `${ep} returned success: false`);
  }

  const presence = await fetch(`${BASE_URL}/api/connect/presence`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({ status: 'online' }),
  });
  assert.equal(presence.status, 200);

  const ollie = await fetch(`${BASE_URL}/api/ollie/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({ message: 'How much did we sell today?' }),
  });
  assert.equal(ollie.status, 200);
  const ollieJson = await ollie.json();
  assert.equal(ollieJson.success, true);
  assert.ok(ollieJson.assistantMessage?.content?.includes('Oursell Demo Store'));
});

test('STORE_STAFF RBAC enforcement, live permission sync, and logout isolation', async () => {
  const admin = await loginStore('oursell', 'oursell@admin', '6001', 'ADMIN');
  const staffListRes = await fetch(`${BASE_URL}/api/pos/staff`, { headers: { Cookie: admin.cookie } });
  const staffListJson = await staffListRes.json();
  const fatima = (staffListJson.staffList || []).find((s) => s.email === 'oursell@staff');
  assert.ok(fatima, 'Cashier Fatima must exist in staffList');
  const origPerms = fatima.permissions;

  const staff = await loginStore('oursell', 'oursell@staff', '1234', 'STAFF');
  assert.equal(staff.status, 200);
  assert.equal(staff.data.session?.role, 'STORE_STAFF');

  // Without manage_tables -> 403
  const denied = await fetch(`${BASE_URL}/api/pos/tables`, { headers: { Cookie: staff.cookie } });
  assert.equal(denied.status, 403);

  // Admin grants Tables permission
  const grant = await fetch(`${BASE_URL}/api/pos/staff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({
      action: 'UPDATE',
      staffId: fatima.id,
      payload: { permissions: [...origPerms, 'manage_tables', 'generate_table_qr'] },
    }),
  });
  assert.equal(grant.status, 200);

  // Existing staff session refreshes permissions without logout -> 200
  const sessRes = await fetch(`${BASE_URL}/api/store/session`, { headers: { Cookie: staff.cookie } });
  assert.equal(sessRes.status, 200);
  const sessJson = await sessRes.json();
  assert.ok(sessJson.session?.permissions?.includes('manage_tables'));

  const allowed = await fetch(`${BASE_URL}/api/pos/tables`, { headers: { Cookie: staff.cookie } });
  assert.equal(allowed.status, 200);

  // Restore original permissions
  const restore = await fetch(`${BASE_URL}/api/pos/staff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({
      action: 'UPDATE',
      staffId: fatima.id,
      payload: { permissions: origPerms },
    }),
  });
  assert.equal(restore.status, 200);

  const reblocked = await fetch(`${BASE_URL}/api/pos/tables`, { headers: { Cookie: staff.cookie } });
  assert.equal(reblocked.status, 403);

  // Logout invalidates session
  const logoutRes = await fetch(`${BASE_URL}/api/store/logout`, {
    method: 'POST',
    headers: { Cookie: staff.cookie },
  });
  const logoutCookie = logoutRes.headers.getSetCookie
    ? logoutRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    : '';
  const afterLogout = await fetch(`${BASE_URL}/api/pos/orders?view=HISTORY`, {
    headers: { Cookie: logoutCookie },
  });
  assert.equal(afterLogout.status, 401);
});
