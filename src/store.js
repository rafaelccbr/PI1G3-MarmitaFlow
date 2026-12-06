// MarmitaFlow - estado do navegador. Os dados vêm da API; só a sacola fica no localStorage.

export const CART_KEY = 'marmitaflow_cart_v2';

const safeStorage = {
  getItem: (key) => {
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
      return null;
    } catch {
      return null;
    }
  },
  setItem: (key, val) => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
    } catch {}
  },
  removeItem: (key) => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    } catch {}
  }
};

import { CUSTOMIZATION_OPTIONS } from './data/catalog.js';
import { apiRequest } from './api.js';
import { compatibleCartOptions, resolveProductOptions } from './product-options.js';
export { CUSTOMIZATION_OPTIONS } from './data/catalog.js';

class MultiTenantStore {
  constructor() {
    this.listeners = [];
    this.restaurants = [];
    this.products = [];
    this.orders = [];
    this.coupons = [];
    this.orderStats = null;
    this.auth = { loggedIn: false, restaurantId: null };
    this.loadCart();
  }

  // Também chamado quando outra aba altera a sacola.
  loadCart() {
    try { this.cart = JSON.parse(safeStorage.getItem(CART_KEY) || '[]'); }
    catch { this.cart = []; }
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  // `quiet` evita o evento de sincronização quando quem chamou já vai redesenhar a tela (troca de rota).
  async refresh({ quiet = false } = {}) {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const slug = this.menuSlug || null;
      // O estado traz só os dados do dono e do cliente; o cardápio aberto vem do endpoint público do restaurante.
      const [data, menu] = await Promise.all([
        apiRequest('/state'),
        slug ? apiRequest(`/restaurants/${encodeURIComponent(slug)}/menu`).catch(error => { if (error.status === 404) return null; throw error; }) : null
      ]);
      const next = { restaurants: [...data.restaurants], products: [...data.products], orders: data.orders, coupons: data.coupons, orderStats: data.orderStats, auth: data.auth };
      if (menu && !next.restaurants.some(r => r.id === menu.restaurant.id)) {
        next.restaurants.push(menu.restaurant);
        next.products.push(...menu.products);
      }
      const keys = Object.keys(next);
      const changed = JSON.stringify(keys.map(key => this[key])) !== JSON.stringify(keys.map(key => next[key]));
      Object.assign(this, next);
      this.loadedMenuSlug = slug;
      this.repriceCart();
      if (changed && !quiet) {
        this.notify();
        window.dispatchEvent(new Event('marmitaflow:sync'));
      }
    })();
    try { await this.refreshing; } finally { this.refreshing = null; }
  }

  // Chamado pelo roteador: carrega o cardápio público da rota (ou nenhum) antes de desenhar a tela.
  async useMenu(slug) {
    this.menuSlug = slug || null;
    if (this.loadedMenuSlug === this.menuSlug) return;
    if (this.refreshing) await this.refreshing.catch(() => {});
    await this.refresh({ quiet: true });
  }

  async connect() {
    await this.refresh();
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') this.refresh().catch(() => {});
    }, 8000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.refresh().catch(() => {});
    });
  }

  repriceCart() {
    let changed = false;
    this.cart = this.cart.map(item => {
      const product = this.products.find(p => p.id === item.productId && p.restaurantId === item.restaurantId);
      if (!product) return item;
      if (product.optionGroups) {
        const configured = resolveProductOptions(product, item.selection);
        if (!configured || (configured.unitPrice === item.unitPrice && JSON.stringify(configured.summary) === JSON.stringify(item.optionSummary))) return item;
        changed = true;
        return { ...item, unitPrice: configured.unitPrice, optionSummary: configured.summary };
      }
      if (!compatibleCartOptions(product, item)) return item;
      let cents = Math.round(product.price * 100);
      if (product.isCustomizable) {
        for (const [key, group] of [['size', 'sizes'], ['protein', 'proteins'], ['base', 'bases'], ['beans', 'beans']]) {
          const option = CUSTOMIZATION_OPTIONS[group].find(o => o.name === item[key]);
          if (!option) return item;
          cents += Math.round((option.price || 0) * 100);
        }
        for (const name of item.addons || []) {
          const option = CUSTOMIZATION_OPTIONS.addons.find(o => o.name === name);
          if (!option) return item;
          cents += Math.round(option.price * 100);
        }
      }
      if (item.unitPrice === cents / 100) return item;
      changed = true;
      return { ...item, unitPrice: cents / 100 };
    });
    if (changed) safeStorage.setItem(CART_KEY, JSON.stringify(this.cart));
  }

  async mutate(path, method, body) {
    // Wait for any poll to finish so an older response cannot overwrite this mutation.
    if (this.refreshing) await this.refreshing.catch(() => {});
    const result = await apiRequest(path, { method, body });
    await this.refresh();
    return result;
  }

  notify() {
    this.listeners.forEach(listener => listener());
  }

  // --- Helpers de Restaurantes ---
  getRestaurantBySlug(slug) {
    return this.restaurants.find(r => r.slug === slug) || null;
  }

  getRestaurantById(id) {
    return this.restaurants.find(r => r.id === id) || null;
  }

  getProductsByRestaurant(restaurantId) {
    return this.products.filter(p => p.restaurantId === restaurantId);
  }

  getOrdersByRestaurant(restaurantId) {
    return this.orders.filter(o => o.restaurantId === restaurantId);
  }

  // Contagem por etapa e faturamento de todo o histórico, agregados pelo servidor para o dono.
  getOrderStats(restaurantId) {
    return restaurantId === this.auth.restaurantId && this.orderStats ? this.orderStats : { counts: {}, revenue: 0 };
  }

  getPerformance(restaurantId, days) {
    return apiRequest(`/restaurants/${encodeURIComponent(restaurantId)}/performance?days=${days}`);
  }

  // --- Autenticação do Administrador ---
  loginAdmin(email, password) {
    return this.mutate('/auth/login', 'POST', { email, password }).then(() => ({ success: true, restaurant: this.getLoggedRestaurant() }));
  }

  // As outras sessões do dono são encerradas pelo servidor; esta continua ativa.
  changePassword(currentPassword, newPassword) {
    return this.mutate('/auth/password', 'POST', { currentPassword, newPassword });
  }

  logoutAdmin() {
    return this.mutate('/auth/logout', 'POST', {});
  }

  getLoggedRestaurant() {
    if (!this.auth.loggedIn || !this.auth.restaurantId) return null;
    return this.getRestaurantById(this.auth.restaurantId);
  }

  // --- Criar Novo Restaurante Independente ---
  createRestaurant(data) {
    return this.mutate('/restaurants', 'POST', data).then(result => result.restaurant);
  }

  // --- Atualizar Restaurante ---
  updateRestaurant(restaurantId, updates) {
    return this.mutate(`/restaurants/${encodeURIComponent(restaurantId)}`, 'PATCH', updates);
  }

  // --- Gestão de Pratos (CRUD do Dono) ---
  addProduct(productData) {
    return this.mutate('/products', 'POST', productData).then(result => result.product);
  }

  updateProduct(productId, updates) {
    return this.mutate(`/products/${encodeURIComponent(productId)}`, 'PATCH', updates);
  }

  deleteProduct(productId) {
    return this.mutate(`/products/${encodeURIComponent(productId)}`, 'DELETE');
  }

  // --- Cupons (só existem no servidor; a sacola consulta, o dono gerencia os do próprio restaurante) ---
  checkCoupon(restaurantId, code) {
    return apiRequest(`/coupons/check?restaurantId=${encodeURIComponent(restaurantId)}&code=${encodeURIComponent(code)}`);
  }

  createCoupon(restaurantId, code, percent) {
    return this.mutate('/coupons', 'POST', { restaurantId, code, percent }).then(result => result.coupon);
  }

  setCouponActive(couponId, active) {
    return this.mutate(`/coupons/${encodeURIComponent(couponId)}`, 'PATCH', { active });
  }

  deleteCoupon(couponId) {
    return this.mutate(`/coupons/${encodeURIComponent(couponId)}`, 'DELETE');
  }

  toggleStock(productId) {
    const product = this.products.find(p => p.id === productId);
    if (!product) return Promise.reject(new Error('Prato não encontrado.'));
    return this.updateProduct(productId, { available: !product.available });
  }

  // --- Carrinho do Cliente (Isolado por Restaurante) ---
  addToCart(item, restaurantId) {
    // Se o cliente tentar adicionar de outro restaurante, limpa o carrinho anterior
    if (this.cart.length > 0 && this.cart[0].restaurantId !== restaurantId) {
      this.cart = [];
    }
    const cartItem = {
      ...item,
      restaurantId,
      cartItemId: 'citem-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6)
    };
    this.cart.push(cartItem);
    safeStorage.setItem(CART_KEY, JSON.stringify(this.cart));
    this.notify();
  }

  removeFromCart(cartItemId) {
    this.cart = this.cart.filter(c => c.cartItemId !== cartItemId);
    safeStorage.setItem(CART_KEY, JSON.stringify(this.cart));
    this.notify();
  }

  updateCartQty(cartItemId, delta) {
    this.cart = this.cart.map(c => {
      if (c.cartItemId === cartItemId) {
        const newQty = c.qty + delta;
        return newQty > 0 ? { ...c, qty: newQty } : null;
      }
      return c;
    }).filter(Boolean);
    safeStorage.setItem(CART_KEY, JSON.stringify(this.cart));
    this.notify();
  }

  clearCart() {
    this.cart = [];
    safeStorage.setItem(CART_KEY, JSON.stringify(this.cart));
    this.notify();
  }

  getCartTotal(restaurant) {
    const items = restaurant ? this.cart.filter(item => item.restaurantId === restaurant.id) : this.cart;
    const subtotal = items.reduce((sum, item) => sum + (item.unitPrice * item.qty), 0);
    const deliveryFee = items.length > 0 && restaurant ? restaurant.deliveryFee : 0;
    return {
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee
    };
  }

  // --- Pedidos & Cozinha KDS ---
  getAvailableAlternative(productId, restaurantId) {
    const product = this.products.find(p => p.id === productId && p.restaurantId === restaurantId);
    if (!product) return null;
    const candidates = this.products.filter(p => p.restaurantId === restaurantId && p.id !== productId && p.available);
    return candidates.find(p => p.id === product.suggestedAlternativeId)
      || candidates.find(p => p.category === product.category)
      || null;
  }

  validateOrderItems(restaurantId, items) {
    const restaurant = this.getRestaurantById(restaurantId);
    if (!restaurant?.isOpen) throw new Error('O restaurante está fechado no momento.');
    if (!Array.isArray(items) || items.length === 0) throw new Error('Sua sacola está vazia.');
    const unavailable = items.filter(item => !this.products.some(product =>
      product.id === item.productId && product.restaurantId === restaurantId && product.available && compatibleCartOptions(product, item)
    ));
    if (unavailable.length) throw new Error('Há itens indisponíveis na sacola. Remova ou escolha uma alternativa para continuar.');
    if (items.some(item => item.restaurantId !== restaurantId || !Number.isInteger(item.qty) || item.qty < 1)) {
      throw new Error('Revise os itens e as quantidades da sacola.');
    }
  }

  isOrderChecklistComplete(order) {
    return !!order?.items?.length && order.items.every((_, index) => order.checklist?.[index] === true);
  }

  updateOrderStatus(orderId, status) {
    return this.mutate(`/orders/${encodeURIComponent(orderId)}/status`, 'PATCH', { status });
  }

  cancelOrder(orderId) {
    return this.updateOrderStatus(orderId, 'cancelado');
  }

  toggleOrderChecklist(orderId, itemIdx) {
    const order = this.orders.find(o => o.id === orderId);
    return this.mutate(`/orders/${encodeURIComponent(orderId)}/checklist`, 'PATCH', { itemIdx, checked: !order?.checklist?.[itemIdx] });
  }

  async createOrder(orderData) {
    const fingerprint = JSON.stringify(orderData);
    if (this.orderPending) throw new Error('Seu pedido já está sendo enviado. Aguarde.');
    let attempt;
    try { attempt = JSON.parse(safeStorage.getItem('marmitaflow_order_attempt') || 'null'); } catch {}
    if (!attempt || attempt.fingerprint !== fingerprint) attempt = { fingerprint, requestId: crypto.randomUUID() };
    safeStorage.setItem('marmitaflow_order_attempt', JSON.stringify(attempt));
    this.orderPending = true;
    try {
      const { order } = await apiRequest('/orders', { method: 'POST', body: { ...orderData, requestId: attempt.requestId } });
      this.orders = [order, ...this.orders.filter(o => o.id !== order.id)];
      this.clearCart();
      safeStorage.removeItem('marmitaflow_order_attempt');
      return order;
    } catch (error) {
      await this.refresh().catch(() => {});
      throw error;
    } finally { this.orderPending = false; }
  }
}

export const store = new MultiTenantStore();
