import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import worker from '../server/index.js';
import { LIMITS, MAX_PRODUCTS_PER_RESTAURANT, RECENT_ORDERS } from '../server/limits.js';
import { PERIODS, summarizePerformance } from '../src/performance.js';
import { CUSTOMIZATION_OPTIONS } from '../src/data/catalog.js';

// Run the Worker's SQL against SQLite, including transactions, constraints and JSON functions.
// editableDemo libera a conta demo para testes que exercitam a edição do cardápio.
function database({ editableDemo = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  const migrations = readdirSync(new URL('../migrations/', import.meta.url)).filter(name => name.endsWith('.sql')).sort();
  for (const name of migrations) sqlite.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'));
  if (editableDemo) sqlite.exec('UPDATE restaurants SET is_demo=0');
  const db = {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async first() { return sqlite.prepare(sql).get(...args) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...args), meta: {} }; },
        async run() { const result = sqlite.prepare(sql).run(...args); return { results: [], meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }; }
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.all());
        sqlite.exec('COMMIT'); return result;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    }
  };
  return { db, sqlite };
}
function client(db) {
  const jar = new Map();
  return async (path, method = 'GET', data, extraHeaders = {}) => {
    const response = await worker.fetch(new Request('https://marmita.test/api' + path, {
      method, headers: { Cookie: [...jar].map(([key, value]) => `${key}=${value}`).join('; '), ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extraHeaders },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {})
    }), { DB: db });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';'); const at = pair.indexOf('='); jar.set(pair.slice(0,at), pair.slice(at+1));
    }
    return { status: response.status, data: await response.json(), headers: response.headers };
  };
}
const login = (api, email = 'admin@marmitaflow.com') => api('/auth/login', 'POST', { email, password: '123456' });
const meal = () => ({
  productId: 'prod-mf-frango', qty: 1, unitPrice: 0,
  size: CUSTOMIZATION_OPTIONS.sizes[1].name, protein: CUSTOMIZATION_OPTIONS.proteins[0].name,
  base: CUSTOMIZATION_OPTIONS.bases[0].name, beans: CUSTOMIZATION_OPTIONS.beans[0].name,
  sides: [CUSTOMIZATION_OPTIONS.sides[0].name], addons: []
});
const orderData = (overrides = {}) => ({ restaurantId: 'rest-marmita-flow', requestId: crypto.randomUUID(), customerName: 'Cliente teste', customerPhone: '11999999999', address: 'Rua de teste, 10', orderType: 'delivery', paymentMethod: 'Pix', total: 34.9, items: [meal()], ...overrides });

test('custom product choices are scoped, priced on the server, and saved as an order snapshot', async () => {
  const { db, sqlite } = database({ editableDemo: true });
  try {
    const owner = client(db);
    const other = client(db);
    const buyer = client(db);
    assert.equal((await login(owner)).status, 200);
    assert.equal((await login(other, 'nona@cantina.com')).status, 200);
    const optionGroups = [
      { id: 'ponto', label: 'Ponto', min: 1, max: 1, options: [{ id: 'ao-ponto', label: 'Ao ponto', price: 0 }] },
      { id: 'extras', label: 'Extras', min: 0, max: 1, options: [{ id: 'bacon', label: 'Bacon', price: 3.45 }, { id: 'queijo', label: 'Queijo', price: 2 }] }
    ];
    const draft = { restaurantId: 'rest-marmita-flow', name: 'Hambúrguer', category: 'Lanches da casa', price: 20, isCustomizable: true, optionGroups };
    assert.equal((await owner('/products', 'POST', { ...draft, optionGroups: [{ ...optionGroups[0], max: 2 }] })).status, 400);
    const response = await owner('/products', 'POST', draft);
    assert.equal(response.status, 200);
    const product = response.data.product;
    assert.equal(product.category, 'Lanches da casa');
    const path = '/products/' + product.id;
    assert.equal((await other(path, 'PATCH', { optionGroups: null })).status, 403);
    const selection = [{ groupId: 'ponto', optionIds: ['ao-ponto'] }, { groupId: 'extras', optionIds: ['bacon'] }];
    const checkout = (selected, total = 23.45) => buyer('/orders', 'POST', orderData({
      orderType: 'pickup', total, items: [{ productId: product.id, qty: 1, unitPrice: 0, selection: selected, optionSummary: [] }]
    }));
    assert.equal((await checkout([])).status, 409);
    assert.equal((await checkout([...selection, selection[0]])).status, 409);
    assert.equal((await checkout([selection[0], { groupId: 'extras', optionIds: ['outro-restaurante'] }])).status, 409);
    assert.equal((await checkout([selection[0], { groupId: 'extras', optionIds: ['bacon', 'queijo'] }])).status, 409);
    assert.equal((await checkout(selection, 20)).status, 409);
    const saved = await checkout(selection);
    assert.equal(saved.status, 200);
    assert.equal(saved.data.order.total, 23.45);
    assert.deepEqual(saved.data.order.items[0].optionSummary, [
      { label: 'Ponto', options: ['Ao ponto'] }, { label: 'Extras', options: ['Bacon'] }
    ]);
    assert.equal((await owner(path, 'PATCH', { optionGroups: [optionGroups[0]] })).status, 200);
    assert.equal((await checkout(selection)).status, 409);
    const old = (await owner('/state')).data.orders.find(order => order.id === saved.data.order.id);
    assert.equal(old.items[0].optionSummary[1].options[0], 'Bacon');
    assert.equal((await other('/state')).data.orders.some(order => order.id === old.id), false);
  } finally { sqlite.close(); }
});

test('API validates customer details and accepts pickup without a delivery address', async () => {
  const { db, sqlite } = database();
  try {
    const customer = client(db);
    for (const invalid of [
      { customerName: '   ' }, { customerName: '' },
      { customerPhone: '' }, { customerPhone: '123' },
      { customerPhone: 'abc11999999999' }, { address: '   ' }
    ]) {
      assert.equal((await customer('/orders', 'POST', orderData(invalid))).status, 400);
    }
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM orders').get().n, 0);
    const delivery = await customer('/orders', 'POST', orderData({ customerName: '  Cliente teste  ', customerPhone: '+55 (11) 99999-9999' }));
    assert.equal(delivery.status, 200);
    assert.equal(delivery.data.order.customerName, 'Cliente teste');
    assert.equal(delivery.data.order.customerPhone, '11999999999');
    const pickup = await customer('/orders', 'POST', orderData({ orderType: 'pickup', address: '', customerPhone: '(11) 3333-4444', total: 31.9 }));
    assert.equal(pickup.status, 200);
    assert.equal(pickup.data.order.address, 'Retirada no Balcão');
    assert.equal(pickup.data.order.deliveryFee, 0);
  } finally { sqlite.close(); }
});

test('API hides credentials and orders, validates login and revokes sessions on logout', async () => {
  const { db, sqlite } = database();
  try {
    const api = client(db);
    const publicState = await api('/state');
    assert.equal(publicState.status, 200);
    assert.equal(publicState.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(publicState.headers.get('referrer-policy'), 'no-referrer');
    assert.match(publicState.headers.get('content-security-policy'), /default-src 'none'; frame-ancestors 'none'/);
    assert.equal(publicState.data.restaurants.length, 0);
    const menu = await api('/restaurants/marmita-flow/menu');
    assert.equal(JSON.stringify(menu.data).includes('password'), false);
    assert.equal(menu.data.restaurant.adminEmail, undefined);
    assert.equal((await api('/auth/login', 'POST', { email: 'admin@marmitaflow.com', password: 'wrong' })).status, 401);
    const signedIn = await login(api);
    assert.equal(signedIn.status, 200);
    assert.match(signedIn.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    assert.equal((await api('/state')).data.auth.restaurantId, 'rest-marmita-flow');
    await api('/auth/logout', 'POST', {});
    assert.equal((await api('/state')).data.auth.loggedIn, false);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
  } finally { sqlite.close(); }
});

test('API changes the owner password, keeps this session and ends the others', async () => {
  const { db, sqlite } = database();
  try {
    const owner = client(db), otherDevice = client(db), demo = client(db), visitor = client(db);
    const email = 'senha@example.com';
    const { data } = await owner('/restaurants', 'POST', { name: 'Troca de senha', ownerName: 'Ana', adminEmail: email, adminPass: 'senha-antiga' });
    assert.equal((await otherDevice('/auth/login', 'POST', { email, password: 'senha-antiga' })).status, 200);
    await login(demo);
    const change = (api, currentPassword, newPassword) => api('/auth/password', 'POST', { currentPassword, newPassword });
    assert.equal((await change(visitor, 'senha-antiga', 'senha-nova')).status, 401);
    assert.equal((await demo('/state')).data.auth.isDemo, true);
    assert.equal((await owner('/state')).data.auth.isDemo, false);
    const demoChange = await change(demo, '123456', 'senha-nova');
    assert.equal(demoChange.status, 403);
    assert.match(demoChange.data.message, /conta de demonstração/);
    assert.match((await change(owner, 'errada', 'senha-nova')).data.message, /senha atual está incorreta/);
    assert.match((await change(owner, 'senha-antiga', '12345')).data.message, /pelo menos 6/);
    assert.match((await change(owner, 'senha-antiga', 'senha-antiga')).data.message, /diferente/);
    const before = sqlite.prepare('SELECT password_hash, password_salt FROM restaurants WHERE id=?').get(data.restaurant.id);
    assert.equal((await change(owner, 'senha-antiga', 'senha-nova')).status, 200);
    const after = sqlite.prepare('SELECT password_hash, password_salt FROM restaurants WHERE id=?').get(data.restaurant.id);
    assert.notEqual(after.password_salt, before.password_salt);
    assert.notEqual(after.password_hash, before.password_hash);
    // Esta tela continua logada; o outro aparelho do mesmo dono sai; a sessão de outro restaurante fica.
    assert.equal((await owner('/state')).data.auth.restaurantId, data.restaurant.id);
    assert.equal((await otherDevice('/state')).data.auth.loggedIn, false);
    assert.equal((await demo('/state')).data.auth.restaurantId, 'rest-marmita-flow');
    assert.equal((await otherDevice('/auth/login', 'POST', { email, password: 'senha-antiga' })).status, 401);
    assert.equal((await otherDevice('/auth/login', 'POST', { email, password: 'senha-nova' })).status, 200);
    // Tentativas por IP: certas ou erradas, todas contam.
    const ip = { 'CF-Connecting-IP': '203.0.113.9' };
    for (let attempt = 0; attempt < LIMITS.password.max; attempt++) await owner('/auth/password', 'POST', { currentPassword: 'errada', newPassword: 'outra-senha' }, ip);
    const limited = await owner('/auth/password', 'POST', { currentPassword: 'senha-nova', newPassword: 'outra-senha' }, ip);
    assert.equal(limited.status, 429);
    assert.equal((await otherDevice('/auth/login', 'POST', { email, password: 'senha-nova' })).status, 200);
  } finally { sqlite.close(); }
});

test('API registration stores only salted hashes and isolates each owner', async () => {
  const { db, sqlite } = database();
  try {
    const api = client(db);
    const data = { name: 'Cozinha nova', ownerName: 'Dona Ana', adminEmail: 'nova@example.com', adminPass: 'senha-nova', deliveryFee: 0 };
    const result = await api('/restaurants', 'POST', data);
    assert.equal(result.status, 200);
    assert.equal(result.data.restaurant.deliveryFee, 0);
    assert.equal((await api('/state')).data.auth.restaurantId, result.data.restaurant.id);
    const row = sqlite.prepare('SELECT * FROM restaurants WHERE email=?').get(data.adminEmail);
    assert.notEqual(row.password_hash, data.adminPass);
    assert.equal(row.data.includes(data.adminPass), false);
    assert.equal((await api('/restaurants', 'POST', data)).status, 409);
    assert.equal((await api('/restaurants/rest-marmita-flow', 'PATCH', { name: 'Invadido' })).status, 403);
    assert.equal((await api('/products/prod-mf-frango', 'DELETE')).status, 403);
    assert.equal((await api('/products/prod-mf-frango', 'PATCH', { available: false })).status, 403);
    assert.equal((await api('/restaurants/' + row.id, 'PATCH', { name: 'Atualizado', adminPass: 'ignored' })).status, 200);
  } finally { sqlite.close(); }
});

test('API recomputes prices, rejects unavailable dishes and deduplicates checkout retries', async () => {
  const { db, sqlite } = database();
  try {
    const customer = client(db), owner = client(db), stranger = client(db);
    await customer('/state'); await login(owner);
    assert.equal((await customer('/orders', 'POST', orderData({ total: 0 }))).status, 409);
    assert.equal((await customer('/orders', 'POST', orderData({ items: [] }))).status, 400);
    assert.equal((await customer('/orders', 'POST', orderData({ items: [{ productId: 'prod-cn-lasanha', qty: 1, unitPrice: 0 }] }))).status, 409);
    const payload = orderData();
    const placed = await customer('/orders', 'POST', payload);
    assert.equal(placed.status, 200);
    assert.equal(placed.data.order.items[0].unitPrice, 31.9);
    assert.equal(placed.data.order.paymentStatus, 'Simulado');
    assert.equal((await customer('/orders', 'POST', payload)).data.order.id, placed.data.order.id);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM orders').get().n, 1);
    assert.equal((await stranger('/state')).data.orders.length, 0);
    assert.equal((await customer('/state')).data.orders.length, 1);
    assert.equal((await owner('/state')).data.orders.length, 1);
    await owner('/products/prod-mf-frango', 'PATCH', { available: false });
    assert.equal((await customer('/orders', 'POST', orderData())).status, 409);
    await owner('/products/prod-mf-frango', 'PATCH', { available: true });
    await owner('/restaurants/rest-marmita-flow', 'PATCH', { isOpen: false });
    assert.equal((await customer('/orders', 'POST', orderData())).status, 409);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM orders').get().n, 1);
  } finally { sqlite.close(); }
});

test('API kitchen enforces transitions, ownership and a complete immutable dispatch checklist', async () => {
  const { db, sqlite } = database();
  try {
    const customer = client(db), owner = client(db), other = client(db);
    await customer('/state'); await login(owner); await login(other, 'nona@cantina.com');
    const { data } = await customer('/orders', 'POST', orderData({ items: [meal(), meal()], total: 66.8 }));
    const path = '/orders/' + data.order.id;
    assert.equal((await customer(path + '/status', 'PATCH', { status: 'preparo' })).status, 401);
    assert.equal((await other(path + '/status', 'PATCH', { status: 'preparo' })).status, 403);
    assert.equal((await owner(path + '/status', 'PATCH', { status: 'entregue' })).status, 409);
    assert.equal((await owner(path + '/status', 'PATCH', { status: 'preparo' })).status, 200);
    assert.equal((await owner(path + '/status', 'PATCH', { status: 'pronto' })).status, 200);
    await owner(path + '/checklist', 'PATCH', { itemIdx: 0, checked: true });
    assert.equal((await owner(path + '/status', 'PATCH', { status: 'entregue' })).status, 409);
    await owner(path + '/checklist', 'PATCH', { itemIdx: 1, checked: true });
    assert.equal((await owner(path + '/status', 'PATCH', { status: 'entregue' })).status, 200);
    assert.equal((await customer('/state')).data.orders[0].status, 'entregue');
    assert.equal((await owner(path + '/checklist', 'PATCH', { itemIdx: 0, checked: false })).status, 409);
    assert.equal((await owner(path + '/status', 'PATCH', { status: 'cancelado' })).status, 409);
  } finally { sqlite.close(); }
});

test('API lets only the owner cancel an order in progress and freezes it afterwards', async () => {
  const { db, sqlite } = database();
  try {
    const customer = client(db), owner = client(db), other = client(db);
    await customer('/state'); await login(owner); await login(other, 'nona@cantina.com');
    const statusOf = async id => (await customer('/state')).data.orders.find(order => order.id === id);
    for (const steps of [[], ['preparo'], ['preparo', 'pronto']]) {
      const { data } = await customer('/orders', 'POST', orderData());
      const path = '/orders/' + data.order.id;
      for (const status of steps) assert.equal((await owner(path + '/status', 'PATCH', { status })).status, 200);
      assert.equal((await customer(path + '/status', 'PATCH', { status: 'cancelado' })).status, 401);
      assert.equal((await other(path + '/status', 'PATCH', { status: 'cancelado' })).status, 403);
      assert.equal((await owner(path + '/status', 'PATCH', { status: 'cancelado' })).status, 200);
      const cancelled = await statusOf(data.order.id);
      assert.equal(cancelled.status, 'cancelado');
      assert.ok(!Number.isNaN(Date.parse(cancelled.cancelledAt)));
      const again = await owner(path + '/status', 'PATCH', { status: 'cancelado' });
      assert.equal(again.status, 409);
      assert.match(again.data.message, /já foi cancelado/);
      for (const status of ['recebido', 'preparo', 'pronto', 'entregue']) {
        assert.equal((await owner(path + '/status', 'PATCH', { status })).status, 409);
      }
      assert.equal((await owner(path + '/checklist', 'PATCH', { itemIdx: 0, checked: true })).status, 409);
      assert.equal((await statusOf(data.order.id)).status, 'cancelado');
    }
  } finally { sqlite.close(); }
});

test('API limits orders and registrations per IP without counting checkout retries', async () => {
  const { db, sqlite } = database();
  try {
    const api = client(db);
    const fromIp = ip => ({ 'CF-Connecting-IP': ip });
    const first = orderData();
    assert.equal((await api('/orders', 'POST', first, fromIp('10.0.0.1'))).status, 200);
    for (let i = 1; i < LIMITS.order.max; i++) assert.equal((await api('/orders', 'POST', orderData(), fromIp('10.0.0.1'))).status, 200);
    const blocked = await api('/orders', 'POST', orderData(), fromIp('10.0.0.1'));
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.message, LIMITS.order.message);
    assert.equal((await api('/orders', 'POST', first, fromIp('10.0.0.1'))).status, 200, 'reenvio do mesmo pedido continua respondendo');
    assert.equal((await api('/orders', 'POST', orderData(), fromIp('10.0.0.2'))).status, 200, 'outro IP não é afetado');
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM orders').get().n, LIMITS.order.max + 1);
    const register = n => api('/restaurants', 'POST', { name: 'Loja ' + n, ownerName: 'Dono', adminEmail: `loja${n}@example.com`, adminPass: 'senha-forte' }, fromIp('10.0.0.3'));
    for (let n = 0; n < LIMITS.register.max; n++) assert.equal((await register(n)).status, 200);
    assert.equal((await register('extra')).status, 429);
  } finally { sqlite.close(); }
});

test('API caps the number of products per restaurant', async () => {
  const { db, sqlite } = database({ editableDemo: true });
  try {
    const api = client(db);
    await login(api);
    const existing = sqlite.prepare('SELECT count(*) AS n FROM products WHERE restaurant_id=?').get('rest-marmita-flow').n;
    const insert = sqlite.prepare('INSERT INTO products(id,restaurant_id,data) VALUES(?,?,?)');
    for (let i = existing; i < MAX_PRODUCTS_PER_RESTAURANT - 1; i++) insert.run('prod-fill-' + i, 'rest-marmita-flow', '{}');
    const product = { restaurantId: 'rest-marmita-flow', name: 'Item extra', category: 'Bebidas', price: 5, description: '' };
    assert.equal((await api('/products', 'POST', product)).status, 200);
    assert.equal((await api('/products', 'POST', product)).status, 409);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM products WHERE restaurant_id=?').get('rest-marmita-flow').n, MAX_PRODUCTS_PER_RESTAURANT);
  } finally { sqlite.close(); }
});

test('API rejects foreign origins, invalid quantities and unknown customization options', async () => {
  const { db, sqlite } = database();
  try {
    const api = client(db);
    assert.equal((await api('/auth/login', 'POST', { email: 'admin@marmitaflow.com', password: '123456' }, { Origin: 'https://another.test' })).status, 403);
    assert.equal((await api('/orders', 'POST', orderData({ items: [{ ...meal(), qty: -2 }] }))).status, 400);
    assert.equal((await api('/orders', 'POST', orderData({ items: [{ ...meal(), protein: 'Inventada' }] }))).status, 400);
    assert.equal((await api('/orders', 'POST', orderData({ items: [{ ...meal(), productId: 'prod-cn-frango' }] }))).status, 409);
  } finally { sqlite.close(); }
});

test('scheduled cleanup removes expired sessions and attempts and keeps valid ones', async () => {
  const { db, sqlite } = database();
  try {
    const now = Date.now();
    const insertSession = sqlite.prepare('INSERT INTO sessions(token_hash,restaurant_id,expires_at) VALUES(?,?,?)');
    insertSession.run('expired', 'rest-marmita-flow', now - 1000);
    insertSession.run('valid', 'rest-marmita-flow', now + 3600000);
    const insertAttempt = sqlite.prepare('INSERT INTO auth_attempts(key,attempts,expires_at) VALUES(?,?,?)');
    insertAttempt.run('expired', 5, now - 1000);
    insertAttempt.run('valid', 5, now + 3600000);
    const pending = [];
    await worker.scheduled({ cron: '0 */6 * * *', scheduledTime: now }, { DB: db }, { waitUntil: promise => pending.push(promise) });
    await Promise.all(pending);
    assert.deepEqual(sqlite.prepare('SELECT token_hash FROM sessions').all().map(row => row.token_hash), ['valid']);
    assert.deepEqual(sqlite.prepare('SELECT key FROM auth_attempts').all().map(row => row.key), ['valid']);
    assert.ok(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='auth_attempts_expiry'").get());
  } finally { sqlite.close(); }
});

test('demo accounts keep operational actions but cannot change profile or catalog', async () => {
  const { db, sqlite } = database();
  try {
    const api = client(db);
    await login(api);
    const restaurant = (await api('/state')).data.restaurants.find(item => item.id === 'rest-marmita-flow');
    const forbidden = [
      await api('/restaurants/rest-marmita-flow', 'PATCH', { ...restaurant, name: 'Alterado' }),
      await api('/products', 'POST', { restaurantId: 'rest-marmita-flow', name: 'Novo', category: 'Bebidas', price: 5, description: '' }),
      await api('/products/prod-mf-frango', 'PATCH', { price: 1 }),
      await api('/products/prod-mf-frango', 'DELETE'),
      await api('/coupons', 'POST', { restaurantId: 'rest-marmita-flow', code: 'GRATIS90', percent: 90 }),
      await api('/coupons/cup-marmita10-mf', 'PATCH', { active: false }),
      await api('/coupons/cup-marmita10-mf', 'DELETE')
    ];
    for (const response of forbidden) {
      assert.equal(response.status, 403);
      assert.match(response.data.message, /conta de demonstração/);
    }
    // O formulário do perfil reenvia todos os campos; só "loja aberta" mudou.
    assert.equal((await api('/restaurants/rest-marmita-flow', 'PATCH', { ...restaurant, isOpen: false })).status, 200);
    assert.equal((await api('/products/prod-mf-frango', 'PATCH', { available: false })).status, 200);
    const after = (await api('/state')).data;
    const savedRestaurant = after.restaurants.find(item => item.id === 'rest-marmita-flow');
    const product = after.products.find(item => item.id === 'prod-mf-frango');
    assert.equal(savedRestaurant.name, restaurant.name);
    assert.equal(savedRestaurant.isOpen, false);
    assert.equal(product.available, false);
    assert.notEqual(product.price, 1);
  } finally { sqlite.close(); }
});

test('coupons belong to one restaurant, are validated and priced on the server', async () => {
  const { db, sqlite } = database({ editableDemo: true });
  try {
    const customer = client(db), owner = client(db), nona = client(db);
    await login(owner); await login(nona, 'nona@cantina.com');
    const check = (restaurantId, code) => customer(`/coupons/check?restaurantId=${restaurantId}&code=${encodeURIComponent(code)}`);
    // O cupom da migration continua válido, com o código normalizado.
    assert.deepEqual((await check('rest-marmita-flow', ' marmita10 ')).data, { code: 'MARMITA10', percent: 10 });
    assert.equal((await check('rest-marmita-flow', 'NAOEXISTE')).status, 404);

    const created = await owner('/coupons', 'POST', { restaurantId: 'rest-marmita-flow', code: 'novo15', percent: 15 });
    assert.equal(created.status, 200);
    assert.equal(created.data.coupon.code, 'NOVO15');
    assert.equal((await nona('/coupons', 'POST', { restaurantId: 'rest-cantina-nona', code: 'NONA20', percent: 20 })).status, 200);
    assert.equal((await check('rest-cantina-nona', 'NOVO15')).status, 404);
    assert.equal((await check('rest-marmita-flow', 'NONA20')).status, 404);

    // 31,90 com 15% = 27,115: o servidor arredonda em centavos (27,12) e soma a entrega (3,00).
    assert.equal((await customer('/orders', 'POST', orderData({ couponCode: 'NOVO15', total: 30.11 }))).status, 409);
    const placed = await customer('/orders', 'POST', orderData({ couponCode: 'novo15', total: 30.12 }));
    assert.equal(placed.status, 200);
    assert.equal(placed.data.order.total, 30.12);
    assert.equal(placed.data.order.couponCode, 'NOVO15');
    assert.equal(placed.data.order.discount, 4.78);
    assert.equal((await customer('/orders', 'POST', orderData({ couponCode: 'NONA20', total: 28.52 }))).status, 409);

    const ownerCoupons = (await owner('/state')).data.coupons;
    assert.deepEqual(ownerCoupons.map(coupon => coupon.code), ['MARMITA10', 'NOVO15']);
    assert.deepEqual((await customer('/state')).data.coupons, []);
    assert.deepEqual((await nona('/state')).data.coupons.map(coupon => coupon.code), ['MARMITA10', 'NONA20']);

    const novo = ownerCoupons.find(coupon => coupon.code === 'NOVO15');
    assert.equal((await nona(`/coupons/${novo.id}`, 'PATCH', { active: false })).status, 403);
    assert.equal((await nona(`/coupons/${novo.id}`, 'DELETE')).status, 403);
    assert.equal((await owner(`/coupons/${novo.id}`, 'PATCH', { active: false })).status, 200);
    assert.equal((await check('rest-marmita-flow', 'NOVO15')).status, 404);
    assert.equal((await customer('/orders', 'POST', orderData({ couponCode: 'NOVO15', total: 30.12 }))).status, 409);
    // O pedido já feito mantém o desconto mesmo depois de o cupom ser pausado.
    assert.equal((await customer('/state')).data.orders[0].discount, 4.78);

    for (const invalid of [{ code: 'NOVO15', percent: 10 }, { code: 'a!', percent: 10 }, { code: 'ZERO', percent: 0 }, { code: 'ALTO', percent: 91 }, { code: 'MEIO', percent: 7.5 }]) {
      assert.ok([400, 409].includes((await owner('/coupons', 'POST', { restaurantId: 'rest-marmita-flow', ...invalid })).status), invalid.code);
    }
    assert.equal((await customer('/coupons', 'POST', { restaurantId: 'rest-marmita-flow', code: 'HACK', percent: 50 })).status, 401);
    assert.equal((await owner(`/coupons/${novo.id}`, 'DELETE')).status, 200);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM coupons WHERE id=?').get(novo.id).n, 0);
  } finally { sqlite.close(); }
});

test('coupon checks are limited per IP', async () => {
  const { db, sqlite } = database();
  try {
    const customer = client(db);
    const check = () => customer('/coupons/check?restaurantId=rest-marmita-flow&code=CHUTE');
    for (let attempt = 0; attempt < LIMITS.coupon.max; attempt++) assert.equal((await check()).status, 404);
    assert.equal((await check()).status, 429);
  } finally { sqlite.close(); }
});

test('menu is public per slug, state carries only the owner order window and performance is computed on the server', async () => {
  const { db, sqlite } = database();
  try {
    const anon = client(db);
    const menu = await anon('/restaurants/cantina-da-nona/menu');
    assert.equal(menu.status, 200);
    assert.equal(menu.data.restaurant.id, 'rest-cantina-nona');
    assert.ok(menu.data.products.length > 0);
    assert.ok(menu.data.products.every(product => product.restaurantId === 'rest-cantina-nona'));
    assert.equal((await anon('/restaurants/nao-existe/menu')).status, 404);
    const publicState = (await anon('/state')).data;
    assert.deepEqual([publicState.restaurants, publicState.products, publicState.orders, publicState.orderStats], [[], [], [], null]);

    const customer = client(db); const owner = client(db); const nona = client(db);
    await customer('/state'); await login(owner); await login(nona, 'nona@cantina.com');
    const first = await customer('/orders', 'POST', orderData());
    assert.equal(first.status, 200);
    // Histórico de 100 dias inserido direto no banco: um pedido antigo ainda em andamento e vários concluídos.
    const template = JSON.parse(sqlite.prepare('SELECT data FROM orders WHERE id=?').get(first.data.order.id).data);
    const insert = sqlite.prepare('INSERT INTO orders(id,restaurant_id,customer_hash,request_id,data) VALUES(?,?,?,?,?)');
    const total = RECENT_ORDERS + 10;
    for (let i = 0; i < total; i++) {
      const id = `ord-hist-${i}`;
      const status = i === 0 ? 'recebido' : ['entregue', 'entregue', 'cancelado', 'preparo'][i % 4];
      const createdAt = new Date(Date.now() - (total - i) * 2.5 * 86400000).toISOString();
      insert.run(id, 'rest-marmita-flow', 'historico', id, JSON.stringify({ ...template, id, status, total: 10 + i / 4, createdAt }));
    }
    const all = sqlite.prepare("SELECT sequence,data FROM orders WHERE restaurant_id='rest-marmita-flow' ORDER BY sequence DESC").all().map(row => ({ ...JSON.parse(row.data), orderNumber: 100 + row.sequence }));

    const state = (await owner('/state')).data;
    const active = new Set(all.filter(order => ['recebido', 'preparo', 'pronto'].includes(order.status)).map(order => order.id));
    const expected = all.filter((order, index) => index < RECENT_ORDERS || active.has(order.id));
    assert.deepEqual(state.orders, expected);
    assert.ok(state.orders.length < all.length);
    assert.ok(state.orders.some(order => order.id === 'ord-hist-0'));
    assert.deepEqual(state.restaurants.map(restaurant => restaurant.id), ['rest-marmita-flow']);
    assert.ok(state.products.every(product => product.restaurantId === 'rest-marmita-flow'));
    const counts = {};
    let cents = 0;
    for (const order of all) {
      counts[order.status] = (counts[order.status] || 0) + 1;
      if (order.status !== 'cancelado') cents += Math.round(order.total * 100);
    }
    assert.deepEqual(state.orderStats, { counts, revenue: cents / 100 });
    const customerState = (await customer('/state')).data;
    assert.deepEqual([customerState.orders.map(order => order.id), customerState.orderStats], [[first.data.order.id], null]);
    assert.deepEqual((await nona('/state')).data.orders, []);

    // Mesmos números do cálculo feito antes no navegador com o histórico inteiro.
    for (const days of PERIODS) {
      const report = await owner(`/restaurants/rest-marmita-flow/performance?days=${days}`);
      assert.equal(report.status, 200);
      assert.deepEqual(report.data, JSON.parse(JSON.stringify(summarizePerformance(all, days))));
    }
    assert.ok((await owner('/restaurants/rest-marmita-flow/performance?days=90')).data.orderCount > (await owner('/restaurants/rest-marmita-flow/performance?days=7')).data.orderCount);
    assert.equal((await anon('/restaurants/rest-marmita-flow/performance?days=7')).status, 401);
    assert.equal((await nona('/restaurants/rest-marmita-flow/performance?days=7')).status, 403);
    assert.equal((await owner('/restaurants/rest-marmita-flow/performance?days=15')).status, 400);
  } finally { sqlite.close(); }
});
