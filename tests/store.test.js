import test from 'node:test';
import assert from 'node:assert/strict';
import { store, CUSTOMIZATION_OPTIONS } from '../src/store.js';

function withOrderFixture(run) {
  const original = { restaurants: store.restaurants, products: store.products, cart: store.cart };
  store.restaurants = [{ id: 'test', isOpen: true }];
  store.products = [
    { id: 'meal', restaurantId: 'test', category: 'Marmitas', available: true, suggestedAlternativeId: 'alternative' },
    { id: 'alternative', restaurantId: 'test', category: 'Fit', available: true },
    { id: 'same-category', restaurantId: 'test', category: 'Marmitas', available: true },
    { id: 'other-restaurant', restaurantId: 'other', category: 'Marmitas', available: true }
  ];
  store.cart = [{ cartItemId: 'cart-meal', productId: 'meal', restaurantId: 'test', qty: 2, unitPrice: 20 }];
  try { run({ restaurantId: 'test', items: [...store.cart], subtotal: 40, deliveryFee: 0, total: 40 }); }
  finally { Object.assign(store, original); }
}

// Pedidos, cozinha e cadastro são regras do servidor e ficam em api.test.js; aqui só o que roda no navegador.
test('the bag is rechecked before checkout and rejects removed, foreign, unavailable, empty or closed orders', () => withOrderFixture(data => {
  store.validateOrderItems('test', data.items);
  store.products[0].available = false;
  assert.throws(() => store.validateOrderItems('test', data.items), /indisponíveis/);
  store.products = store.products.filter(p => p.id !== 'meal');
  assert.throws(() => store.validateOrderItems('test', data.items), /indisponíveis/);
  assert.throws(() => store.validateOrderItems('test', [{ ...data.items[0], productId: 'other-restaurant' }]), /indisponíveis/);
  assert.throws(() => store.validateOrderItems('test', []), /vazia/);
  store.restaurants[0].isOpen = false;
  assert.throws(() => store.validateOrderItems('test', data.items), /fechado/);
  assert.equal(store.cart.length, 1);
}));

test('alternatives prefer the configured dish, fall back to category and exclude unavailable or foreign dishes', () => withOrderFixture(() => {
  assert.equal(store.getAvailableAlternative('meal', 'test').id, 'alternative');
  store.products[1].available = false;
  assert.equal(store.getAvailableAlternative('meal', 'test').id, 'same-category');
  store.products[2].available = false;
  assert.equal(store.getAvailableAlternative('meal', 'test'), null);
  assert.equal(store.getAvailableAlternative('other-restaurant', 'test'), null);
  assert.equal(store.getAvailableAlternative('removed', 'test'), null);
}));

test('cart totals only include the selected restaurant', () => {
  const originalCart = store.cart;
  try {
    store.cart = [
      { restaurantId: 'a', unitPrice: 25, qty: 2 },
      { restaurantId: 'b', unitPrice: 12, qty: 1 }
    ];
    assert.deepEqual(store.getCartTotal({ id: 'a', deliveryFee: 3 }), { subtotal: 50, deliveryFee: 3, total: 53 });
    assert.deepEqual(store.getCartTotal({ id: 'b', deliveryFee: 0 }), { subtotal: 12, deliveryFee: 0, total: 12 });
    assert.deepEqual(store.getCartTotal({ id: 'c', deliveryFee: 4 }), { subtotal: 0, deliveryFee: 0, total: 0 });
  } finally { store.cart = originalCart; }
});

test('a refreshed catalog reprices the cart with its selected customization and preserves unavailable items', () => withOrderFixture(() => {
  store.products[0] = { ...store.products[0], price: 30, isCustomizable: true };
  store.cart = [
    { restaurantId: 'test', productId: 'meal', qty: 2, unitPrice: 1, size: CUSTOMIZATION_OPTIONS.sizes[1].name, protein: CUSTOMIZATION_OPTIONS.proteins[0].name, base: CUSTOMIZATION_OPTIONS.bases[0].name, beans: CUSTOMIZATION_OPTIONS.beans[0].name, addons: [CUSTOMIZATION_OPTIONS.addons[0].name] },
    { restaurantId: 'test', productId: 'removed', qty: 1, unitPrice: 9 }
  ];
  store.repriceCart();
  assert.equal(store.cart[0].unitPrice, 37);
  assert.equal(store.cart[0].qty, 2);
  assert.equal(store.cart[1].productId, 'removed');
  assert.equal(store.cart[1].unitPrice, 9);
}));
