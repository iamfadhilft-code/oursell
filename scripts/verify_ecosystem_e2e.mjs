// End-to-End Integration Verification for Oursell Multi-Store Ecosystem
const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3099';

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, json, setCookie };
}

async function run() {
  const suffix = Date.now().toString().slice(-6);
  const foodSlug = `e2e-bistro-${suffix}`;
  const retailSlug = `e2e-mart-${suffix}`;

  console.log('1. Testing Category Validation & Store Registration...');
  const badCat = await req('/api/stores/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Invalid Bakery',
      slug: `bad-${suffix}`,
      category: 'Bakery',
      adminEmail: 'bad@test.com',
      adminPassword: 'Password123!',
    }),
  });
  assert(badCat.status === 400, `Expected 400 for invalid category Bakery, got ${badCat.status}`);

  const regFood = await req('/api/stores/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'E2E Spice Bistro',
      slug: foodSlug,
      category: 'Restaurant',
      adminEmail: `admin@${foodSlug}.com`,
      adminPassword: 'Password123!',
      adminName: 'Chef Admin',
      planId: 'enterprise',
      shortDescription: 'Authentic wood-fired dishes.',
    }),
  });
  assert(regFood.status === 200 && regFood.json.success, `Failed creating Enterprise Restaurant: ${JSON.stringify(regFood.json)}`);

  const regRetail = await req('/api/stores/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'E2E Fresh Mart',
      slug: retailSlug,
      category: 'Supermarket',
      adminEmail: `admin@${retailSlug}.com`,
      adminPassword: 'Password123!',
      adminName: 'Mart Admin',
      planId: 'starter',
      shortDescription: 'Daily fresh groceries.',
    }),
  });
  assert(regRetail.status === 200 && regRetail.json.success, `Failed creating Starter Supermarket: ${JSON.stringify(regRetail.json)}`);

  console.log('2. Testing Public Store Discovery (excludes DevCore, returns created stores)...');
  const pubList = await req(`/api/stores/public?q=${suffix}`);
  assert(pubList.status === 200 && pubList.json.success, 'Public store list failed');
  const slugs = pubList.json.stores.map((s) => s.slug);
  assert(slugs.includes(foodSlug) && slugs.includes(retailSlug), 'Newly created stores missing from /api/stores/public');
  assert(!slugs.includes('devcore'), 'DevCore must not appear in public stores');

  console.log('3. Testing Store Auth, Invalid Password Rejection, and Session Cookie...');
  const badLogin = await req('/api/store/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storeSlug: foodSlug,
      identifier: `admin@${foodSlug}.com`,
      secret: 'WRONGPASS',
      roleIntent: 'ADMIN',
    }),
  });
  assert(badLogin.status === 401, `Expected 401 for bad password, got ${badLogin.status}`);

  const foodLogin = await req('/api/store/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storeSlug: foodSlug,
      identifier: `admin@${foodSlug}.com`,
      secret: 'Password123!',
      roleIntent: 'ADMIN',
    }),
  });
  assert(foodLogin.status === 200 && foodLogin.json.success && foodLogin.setCookie, 'Food store login failed');
  const foodCookie = foodLogin.setCookie.split(';')[0];
  console.log('   foodLogin.session:', JSON.stringify(foodLogin.json.session));
  console.log('   foodCookie:', foodCookie.slice(0, 120));
  const sessCheck = await req('/api/store/session', { headers: { Cookie: foodCookie } });
  console.log('   Session check:', sessCheck.status, JSON.stringify(sessCheck.json));

  const retailLogin = await req('/api/store/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storeSlug: retailSlug,
      identifier: `admin@${retailSlug}.com`,
      secret: 'Password123!',
      roleIntent: 'ADMIN',
    }),
  });
  assert(retailLogin.status === 200 && retailLogin.json.success && retailLogin.setCookie, 'Retail store login failed');
  const retailCookie = retailLogin.setCookie.split(';')[0];

  console.log('4. Testing Barcode One-Time Registration & Duplicate Lookup...');
  const testBarcode = `8901234${suffix}`;
  const lookup1 = await req(`/api/pos/barcode?barcode=${testBarcode}`, {
    headers: { Cookie: foodCookie },
  });
  assert(lookup1.status === 200 && lookup1.json.found === false, `Expected unknown barcode first, got ${lookup1.status}: ${JSON.stringify(lookup1.json)}`);

  const regProd = await req('/api/pos/barcode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({
      barcode: testBarcode,
      product: {
        title: 'Signature Paneer Tikka',
        category: 'Dishes',
        sellingPrice: 240,
        stock: 20,
        taxRate: 5,
      },
    }),
  });
  assert(regProd.status === 200 && regProd.json.created === true, `Barcode registration failed: ${JSON.stringify(regProd.json)}`);
  const foodProductId = regProd.json.product.id;

  const lookup2 = await req(`/api/pos/barcode?barcode=${testBarcode}`, {
    headers: { Cookie: foodCookie },
  });
  assert(lookup2.status === 200 && lookup2.json.found === true && lookup2.json.product.id === foodProductId, 'Second barcode scan did not resolve existing product');

  // Register product for retail store too
  const regRetailProd = await req('/api/pos/barcode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: retailCookie },
    body: JSON.stringify({
      barcode: `8909999${suffix}`,
      product: {
        title: 'Organic Almond Milk',
        category: 'Dairy',
        sellingPrice: 180,
        stock: 15,
        taxRate: 5,
      },
    }),
  });
  assert(regRetailProd.status === 200 && regRetailProd.json.success, 'Retail product registration failed');
  const retailProductId = regRetailProd.json.product.id;

  console.log('5. Testing Table Creation, Table QR Token Resolution & Cross-Store Rejection...');
  const tblCreate = await req('/api/pos/tables', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({ action: 'CREATE', tableNumber: '7', tableName: 'Garden Booth', capacity: 4 }),
  });
  assert(tblCreate.status === 200 && tblCreate.json.success, 'Table creation failed');
  const tableToken = tblCreate.json.table.public_token;

  const tblResolve = await req(`/api/storefront/${foodSlug}/table/${tableToken}`);
  assert(tblResolve.status === 200 && tblResolve.json.valid === true && tblResolve.json.table.tableNumber === '7', 'Table QR resolution failed');

  const crossTbl = await req(`/api/storefront/${retailSlug}/table/${tableToken}`);
  assert(crossTbl.status === 404, 'Cross-store table token must be rejected');

  console.log('6. Testing Customization Publish & Store Isolation...');
  const pubCust = await req('/api/pos/customization', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({
      action: 'PUBLISH',
      config: {
        storeName: 'E2E Spice Bistro Royal',
        tagline: 'Custom published tagline',
        theme: {
          paletteName: 'Royal Berry',
          primaryColor: '#E11D48',
          secondaryColor: '#FFE4E6',
          accentColor: '#F43F5E',
          backgroundColor: '#FFFFFF',
          heroBackgroundColor: '#FFF1F2',
          buttonColor: '#E11D48',
          textColor: '#1F1215',
          navColor: '#1F1215',
          cardAccentColor: '#E11D48',
          surfaceColor: '#FFF5F6',
        },
      },
    }),
  });
  assert(pubCust.status === 200 && pubCust.json.success, 'Publish customization failed');

  const foodStorefront = await req(`/api/storefront/${foodSlug}`);
  const retailStorefront = await req(`/api/storefront/${retailSlug}`);
  assert(foodStorefront.json.customization?.theme?.primaryColor === '#E11D48', 'Food store theme did not update');
  assert(retailStorefront.json.customization?.theme?.primaryColor === '#FF6B1A', 'Retail store theme was affected by Food store!');

  console.log('7. Testing AFTER_PAY Flow, Pay Order Item Add, Atomic Stock Deduction, and Duplicate Payment Block...');
  const foodOrder = await req(`/api/storefront/${foodSlug}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ productId: foodProductId, quantity: 2 }],
      tableToken,
      customerName: 'Guest Tester',
    }),
  });
  assert(foodOrder.status === 200 && foodOrder.json.success, `Order placement failed: ${JSON.stringify(foodOrder.json)}`);
  const orderId = foodOrder.json.order.id;
  const guestToken = foodOrder.json.order.guestSessionToken;
  assert(foodOrder.json.order.orderStatus === 'PENDING', 'Expected PENDING in AFTER_PAY mode');

  // Enterprise Order Alarm succeeds on Enterprise restaurant & guest receives it
  const alarmRes = await req(`/api/pos/orders/${orderId}/alarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({ message: 'Your order is ready!' }),
  });
  assert(alarmRes.status === 200 && alarmRes.json.success, `Enterprise Order Alarm failed: ${JSON.stringify(alarmRes.json)}`);

  const guestPoll = await req(`/api/storefront/${foodSlug}/orders?orderId=${orderId}&token=${guestToken}`);
  assert(guestPoll.status === 200 && guestPoll.json.order.alarms.length === 1, 'Guest did not receive alarm');
  assert(guestPoll.json.order.orderStatus === 'PENDING', 'Ringing alarm must NOT mark order completed');

  // Completing in AFTER_PAY moves to READY_FOR_PAYMENT
  const markComplete = await req('/api/pos/orders', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({ orderId, targetStatus: 'COMPLETED' }),
  });
  assert(markComplete.status === 200 && markComplete.json.newStatus === 'READY_FOR_PAYMENT', 'AFTER_PAY completion must move to READY_FOR_PAYMENT');

  // Add item in Pay Order
  const addItemRes = await req(`/api/pos/orders/${orderId}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({ action: 'ADD', productId: foodProductId, quantity: 1 }),
  });
  assert(addItemRes.status === 200 && Number(addItemRes.json.subtotal) === 720, `Pay Order item addition failed: ${JSON.stringify(addItemRes.json)}`);

  // Process payment
  const pay1 = await req(`/api/pos/orders/${orderId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({ paymentMethod: 'UPI', idempotencyKey: `idem-${suffix}` }),
  });
  assert(pay1.status === 200 && pay1.json.orderStatus === 'COMPLETED' && pay1.json.paymentStatus === 'PAID', 'Payment settlement failed');

  // Duplicate payment must be blocked (409)
  const pay2 = await req(`/api/pos/orders/${orderId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: foodCookie },
    body: JSON.stringify({ paymentMethod: 'CASH', idempotencyKey: `idem2-${suffix}` }),
  });
  assert(pay2.status === 409, `Duplicate payment was not blocked! Got ${pay2.status}`);

  // Verify stock deducted from 20 -> 17
  const lookupAfter = await req(`/api/pos/barcode?barcode=${testBarcode}`, {
    headers: { Cookie: foodCookie },
  });
  assert(Number(lookupAfter.json.product.stock) === 17, `Expected stock 17 after 3 units sold, got ${lookupAfter.json.product.stock}`);

  console.log('8. Testing Starter Plan Order Alarm Gate & BEFORE_PAY Enforcement...');
  const setBeforePay = await req('/api/pos/customization', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: retailCookie },
    body: JSON.stringify({
      action: 'SAVE_SETTINGS',
      settings: { paymentMode: 'BEFORE_PAY' },
    }),
  });
  assert(setBeforePay.status === 200 && setBeforePay.json.success, `Saving BEFORE_PAY setting failed: ${JSON.stringify(setBeforePay.json)}`);
  console.log('   Retail settings after save:', JSON.stringify(setBeforePay.json.settings));

  const retailOrder = await req(`/api/storefront/${retailSlug}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ productId: retailProductId, quantity: 1 }],
      fulfilmentMethod: 'PICK',
      customerPhone: '9876543210',
    }),
  });
  assert(retailOrder.status === 200 && retailOrder.json.order.orderStatus === 'PENDING_PAYMENT', `BEFORE_PAY order must start as PENDING_PAYMENT, got ${retailOrder.status}: ${JSON.stringify(retailOrder.json)}`);
  const retailOrderId = retailOrder.json.order.id;

  // Attempt Order Alarm on Starter store -> MUST be 403
  const blockedAlarm = await req(`/api/pos/orders/${retailOrderId}/alarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: retailCookie },
    body: JSON.stringify({ message: 'Should fail' }),
  });
  assert(blockedAlarm.status === 403, `Expected 403 for Starter store Order Alarm, got ${blockedAlarm.status}`);

  // Attempt Complete before payment in BEFORE_PAY -> MUST be 400
  const blockedComplete = await req('/api/pos/orders', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: retailCookie },
    body: JSON.stringify({ orderId: retailOrderId, targetStatus: 'COMPLETED' }),
  });
  assert(blockedComplete.status === 400, `BEFORE_PAY must block completing unpaid order, got ${blockedComplete.status}`);

  // Pay first -> moves to PAID in ORDERS -> then Complete
  const payRetail = await req(`/api/pos/orders/${retailOrderId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: retailCookie },
    body: JSON.stringify({ paymentMethod: 'CASH', cashTendered: 500 }),
  });
  assert(payRetail.status === 200 && payRetail.json.orderStatus === 'PAID', 'BEFORE_PAY payment must transition to PAID');

  const completeRetail = await req('/api/pos/orders', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: retailCookie },
    body: JSON.stringify({ orderId: retailOrderId, targetStatus: 'COMPLETED' }),
  });
  assert(completeRetail.status === 200 && completeRetail.json.newStatus === 'COMPLETED', 'Final completion failed');

  console.log('\nALL E2E VERIFICATION ASSERTIONS PASSED!');
  console.log(JSON.stringify({ foodSlug, retailSlug, passed: true }));
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
