// MarmitaFlow - Cardápio Independente do Restaurante (Página Pública do Cliente)
import { store, CUSTOMIZATION_OPTIONS } from '../store.js';
import { compatibleCartOptions, resolveProductOptions } from '../product-options.js';
import { productOptionsMarkup, readOptionSelection, optionSummaryMarkup } from './ProductOptionsMenu.js';
import { escapeHTML, applyRestaurantTheme, drawQrCode, celebrate, imageAttrs, showToast } from '../ui.js';
import { menuIcon } from '../menu-icons.js';
import { orderCustomer } from '../order-customer.js';
import { normalizeCouponCode, discountedCents } from '../coupons.js';
import { notifyRender } from '../render-hooks.js';
import '../menu-polish.css';

let activeCategory = 'Todos';
let searchQuery = '';
let selectedProductForCustomization = null;
let currentCustomization = null;
let isCartOpen = false;
let isCheckoutOpen = false;
let activeOrderTrackingId = null;
let appliedCoupon = null; // { code, percent } confirmado pelo servidor para este restaurante
let couponCode = '';
let orderType = 'delivery'; // 'delivery' ou 'pickup'
let activeRestaurantSlug = null;
let pendingReplacement = null;
let checkoutDraft = { customerName: '', customerPhone: '', address: '' };

export function resetMenuState() {
  checkoutDraft = { customerName: '', customerPhone: '', address: '' };
  selectedProductForCustomization = null;
  currentCustomization = null;
  pendingReplacement = null;
  isCartOpen = false;
  isCheckoutOpen = false;
  activeOrderTrackingId = null;
}

export function renderRestaurantMenu(...args) {
  paintRestaurantMenu(...args);
  notifyRender();
}

function paintRestaurantMenu(container, navigateTo, slug = 'marmita-flow') {
  if (activeRestaurantSlug !== slug) {
    resetMenuState();
    activeCategory = 'Todos';
    searchQuery = '';
    appliedCoupon = null;
    couponCode = '';
    orderType = 'delivery';
    activeRestaurantSlug = slug;
  }
  const restaurant = store.getRestaurantBySlug(slug);
  if (!restaurant) {
    container.innerHTML = `
      <div class="rm-s1">
        <h1>Cardápio não encontrado</h1>
        <p>Confira o link recebido ou entre em contato com o restaurante.</p>
      </div>
    `;
    return;
  }

  // Aplica as cores do restaurante ativo na página
  applyRestaurantTheme(container, restaurant);
  document.title = `${restaurant.name} | Cardápio e pedidos`;

  // Carrega apenas os pratos deste restaurante
  const products = store.getProductsByRestaurant(restaurant.id);
  const cart = store.cart.filter(item => item.restaurantId === restaurant.id);
  const cartSummary = store.getCartTotal(restaurant);
  const effectiveDeliveryFee = orderType === 'pickup' ? 0 : restaurant.deliveryFee;
  // Mesmo cálculo em centavos do servidor, para o total enviado bater com o validado.
  const subtotalCents = Math.round(cartSummary.subtotal * 100);
  const discountedSubtotalCents = appliedCoupon ? discountedCents(subtotalCents, appliedCoupon.percent) : subtotalCents;
  const discountAmount = (subtotalCents - discountedSubtotalCents) / 100;
  const finalTotal = Math.max(0, (discountedSubtotalCents + Math.round(effectiveDeliveryFee * 100)) / 100);

  // Categorias do restaurante
  const categories = ['Todos', ...new Set(products.map(p => p.category))];

  // Filtro
  const filteredProducts = products.filter(p => {
    const matchesCategory = activeCategory === 'Todos' || p.category === activeCategory;
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          p.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  container.innerHTML = `
    <div class="restaurant-site-wrapper format-desktop">
      <div class="site-cardapio-container">
        <div class="menu-masthead"><a href="#/plataforma" class="menu-platform-link">MarmitaFlow<span>Cardápio digital</span></a><span class="menu-masthead-note">Da sua escolha à nossa cozinha.</span></div>

        <!-- BANNER DE CAPA DO RESTAURANTE -->
        <header class="restaurant-hero-banner">
          <img ${imageAttrs(restaurant.bannerUrl || '/assets/feijoada_flow.jpg', { alt: `Capa ${restaurant.name}`, width: 800, height: 600, sizes: '(max-width: 760px) 100vw, 50vw', eager: true, className: 'restaurant-banner-image' })} />
          <div class="restaurant-banner-gradient"></div>

          <div class="restaurant-banner-content">
            <div class="restaurant-brand-row">
              <img ${imageAttrs(restaurant.logoUrl || '/assets/mascote_flow.jpg', { alt: restaurant.name, width: 64, eager: true, className: 'restaurant-logo-circle' })} />
              <div class="restaurant-main-info">
                <div class="restaurant-title-line">
                  <h1>${escapeHTML(restaurant.name)}</h1>
                  <span class="restaurant-status-chip ${restaurant.isOpen ? 'open' : 'closed'}">
                    ${restaurant.isOpen ? 'Aberto agora' : 'Fechado no momento'}
                  </span>
                </div>
                <p class="restaurant-bio">${escapeHTML(restaurant.tagline)}</p>
                <div class="restaurant-badges-strip">
                  <span class="badge-item">${menuIcon('clock')} ${escapeHTML(restaurant.deliveryTime)}</span>
                  <span class="badge-item">${menuIcon('truck')} Entrega ${restaurant.deliveryFee === 0 ? 'grátis' : 'R$ ' + restaurant.deliveryFee.toFixed(2).replace('.', ',')}</span>
                </div>
                <p class="menu-address">${menuIcon('pin')}${escapeHTML(restaurant.address)}</p>
              </div>
            </div>
          </div>
        </header>

        <!-- TOOLBAR DE BUSCA & SACOLA -->
        <div class="restaurant-toolbar-sticky">
          <div class="toolbar-inner">
            <div class="search-box-wrap">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input 
                type="text" 
                id="search-dishes-input" 
                placeholder="Buscar pratos"
                value="${escapeHTML(searchQuery)}"
                aria-label="Buscar pratos no cardápio"
              />
              ${searchQuery ? `<button class="btn-clear-search" id="btn-clear-search">&times;</button>` : ''}
            </div>

            <!-- Botão Ver Carrinho -->
            <button class="btn-cart-trigger" id="btn-top-cart">
              ${menuIcon('bag')}
              <span>Sacola</span>
              <span class="cart-pill-count">${cart.reduce((sum, item) => sum + item.qty, 0)}</span>
              ${cart.length > 0 ? `<span class="cart-pill-total">R$ ${finalTotal.toFixed(2).replace('.', ',')}</span>` : ''}
            </button>
          </div>

          <!-- Pílulas de Categorias -->
          <nav class="categories-nav-scroll" aria-label="Filtrar pratos por categoria">
            ${categories.map(cat => `
              <button class="cat-nav-btn ${activeCategory === cat ? 'active' : ''}" data-cat="${escapeHTML(cat)}">
                ${escapeHTML(cat)}
              </button>
            `).join('')}
          </nav>
          <div class="mobile-category-filter">
            <label for="menu-category-select" class="form-label">Categoria</label>
            <select id="menu-category-select" class="form-select">
              ${categories.map(category => `<option value="${escapeHTML(category)}" ${activeCategory === category ? 'selected' : ''}>${escapeHTML(category === 'Todos' ? 'Todas as categorias' : category)}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- PRATOS DO RESTAURANTE -->
        <section class="menu-content-area" aria-label="Pratos do cardápio">
          <div class="menu-section-header">
            <div>
              <h2>${activeCategory === 'Todos' ? 'O que vai ser hoje?' : escapeHTML(activeCategory)}</h2>
              <p>Escolha seu prato. Os acompanhamentos ficam por sua conta.</p>
            </div>
            <span class="items-count-tag">${filteredProducts.length} itens</span>
          </div>

          ${filteredProducts.length === 0 ? `
            <div class="no-results-box">
              <div class="empty-state-icon">${menuIcon('search')}</div>
              <h3>Nenhum prato encontrado para "${escapeHTML(searchQuery)}"</h3>
              <p>Tente buscar por outro termo ou navegue por outras categorias.</p>
              <button class="btn-primary rm-s2" id="btn-reset-filters" >Ver Todos os Itens</button>
            </div>
          ` : `
            <div class="dishes-grid">
              ${filteredProducts.map(prod => `
                <div class="dish-card ${!prod.available ? 'dish-out-of-stock' : ''}" data-id="${prod.id}">
                  <div class="dish-image-wrapper">
                    <img ${imageAttrs(prod.image || '/assets/feijoada_flow.jpg', { alt: prod.name, width: 400, sizes: '(max-width: 760px) 50vw, 520px' })} />
                    ${prod.isCustomizable ? '<span class="dish-badge-pill">Monte do seu jeito</span>' : ''}
                    ${!prod.available ? `<div class="dish-stock-overlay">Esgotado</div>` : ''}
                  </div>

                  <div class="dish-body">
                    <div class="dish-category-label">${escapeHTML(prod.category)}</div>
                    <h3 class="dish-name">${escapeHTML(prod.name)}</h3>
                    <p class="dish-desc">${escapeHTML(prod.description)}</p>

                    <div class="dish-card-footer">
                      <div class="dish-price-group">
                        ${prod.isCustomizable ? '<span class="dish-price-caption">A partir de</span>' : ''}
                        <span class="dish-currency">R$</span>
                        <span class="dish-price-val">${prod.price.toFixed(2).replace('.', ',')}</span>
                      </div>

                      ${prod.available ? `
                        <button class="btn-add-dish" data-id="${prod.id}" aria-label="${prod.isCustomizable ? 'Montar' : 'Adicionar'} ${escapeHTML(prod.name)}" ${!restaurant.isOpen ? 'disabled' : ''}>
                          ${prod.isCustomizable ? 'Escolher' : 'Adicionar'} ${menuIcon('plus')}
                        </button>
                      ` : `
                        <button class="btn-dish-unavailable" data-id="${prod.id}" disabled>
                          Indisponível
                        </button>
                      `}
                    </div>
                    ${!prod.available ? renderAlternativeHtml(prod.id, restaurant.id) : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </section>

        <!-- RODAPÉ DO RESTAURANTE -->
        <footer class="restaurant-page-footer">
          <div class="footer-restaurant-details">
            <img ${imageAttrs(restaurant.logoUrl || '/assets/mascote_flow.jpg', { alt: restaurant.name, width: 48, className: 'footer-logo' })} />
            <div>
              <h3>${escapeHTML(restaurant.name)}</h3>
              <p>${escapeHTML(restaurant.address)} • WhatsApp: ${escapeHTML(restaurant.phone)}</p>
              <p class="rm-s3">Horário: Seg a Sáb das 10h30 às 15h30 e das 18h30 às 22h30</p>
            </div>
          </div>
        </footer>

      </div>

      <!-- BOTÃO FLUTUANTE EM DISPOSITIVO MÓVEL -->
      ${cart.length > 0 ? `
        <button class="mobile-floating-cart-pill" id="btn-mobile-open-cart" aria-label="Abrir sacola">
          <div class="m-cart-left">
            <span class="m-cart-badge">${cart.reduce((s, i) => s + i.qty, 0)}</span>
            <span>Ver sacola</span>
          </div>
          <span class="m-cart-price">R$ ${finalTotal.toFixed(2).replace('.', ',')} ${menuIcon('arrow')}</span>
        </button>
      ` : ''}

    </div>

    <!-- MODAL 1: Personalização Guiada da Marmita -->
    ${selectedProductForCustomization ? renderCustomizationModalHtml(selectedProductForCustomization) : ''}

    <!-- MODAL 2: Sacola / Carrinho -->
    ${isCartOpen ? renderCartModalHtml(cart, cartSummary, finalTotal, effectiveDeliveryFee, restaurant, discountAmount) : ''}

    <!-- MODAL 3: Checkout Pix / Cartão -->
    ${isCheckoutOpen ? renderCheckoutModalHtml(finalTotal, restaurant) : ''}

    <!-- MODAL 4: Acompanhamento de Pedido em Tempo Real -->
    ${activeOrderTrackingId ? renderOrderTrackerModalHtml(activeOrderTrackingId, restaurant) : ''}
  `;

  attachMenuEvents(container, restaurant, slug, navigateTo);
}

function renderCustomizationModalHtml(product) {
  const custom = currentCustomization;

  return `
    <div class="modal-overlay" id="modal-customization-overlay" data-product-id="${escapeHTML(product.id)}">
      <div class="modal-content-card modal-lg">
        <div class="modal-header-bar">
          <div>
            <h3>${product.optionGroups ? 'Personalize' : 'Monte Sua Marmita:'} ${escapeHTML(product.name)}</h3>
            <span class="rm-s4">Escolha suas preferências para prepararmos no capricho</span>
          </div>
          <button class="modal-close-btn" id="btn-close-custom-modal">&times;</button>
        </div>

        <div class="modal-scroll-body">
          ${pendingReplacement ? `<p class="availability-warning" role="status">Você está substituindo ${pendingReplacement.qty} unidade(s) de ${escapeHTML(pendingReplacement.productName)}. A troca só será feita ao confirmar; o total será recalculado com o novo prato.</p>` : ''}
          <!-- Tamanho -->
          <p class="selection-description">${escapeHTML(product.description)}</p>
          ${product.optionGroups ? productOptionsMarkup(product.optionGroups, custom.selection) : `
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">1. Escolha o Tamanho da Marmita</span>
              <span class="cust-step-required">Obrigatório</span>
            </div>
            <div class="cust-options-list">
              ${CUSTOMIZATION_OPTIONS.sizes.map(size => `
                <div class="cust-option-item ${custom.size.id === size.id ? 'selected' : ''}" data-type="size" data-id="${size.id}">
                  <span class="cust-option-label">
                    <input type="radio" name="size" ${custom.size.id === size.id ? 'checked' : ''} />
                    <strong>${size.name}</strong>
                  </span>
                  <span class="cust-option-price">${size.price > 0 ? '+ R$ ' + size.price.toFixed(2).replace('.', ',') : 'Incluso'}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Proteína -->
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">2. Escolha a Proteína Principal</span>
              <span class="cust-step-required">Obrigatório</span>
            </div>
            <div class="cust-options-list">
              ${CUSTOMIZATION_OPTIONS.proteins.map(prot => `
                <div class="cust-option-item ${custom.protein.id === prot.id ? 'selected' : ''}" data-type="protein" data-id="${prot.id}">
                  <span class="cust-option-label">
                    <input type="radio" name="protein" ${custom.protein.id === prot.id ? 'checked' : ''} />
                    <strong>${prot.name}</strong>
                  </span>
                  <span class="cust-option-price">${prot.price > 0 ? '+ R$ ' + prot.price.toFixed(2).replace('.', ',') : 'Incluso'}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Base -->
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">3. Escolha o Arroz / Base</span>
              <span class="cust-step-required">Obrigatório</span>
            </div>
            <div class="cust-options-list">
              ${CUSTOMIZATION_OPTIONS.bases.map(base => `
                <div class="cust-option-item ${custom.base.id === base.id ? 'selected' : ''}" data-type="base" data-id="${base.id}">
                  <span class="cust-option-label">
                    <input type="radio" name="base" ${custom.base.id === base.id ? 'checked' : ''} />
                    <strong>${base.name}</strong>
                  </span>
                  <span class="cust-option-price">${base.price > 0 ? '+ R$ ' + base.price.toFixed(2).replace('.', ',') : 'Incluso'}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Feijão -->
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">4. Tipo de Feijão</span>
              <span class="cust-step-required">Obrigatório</span>
            </div>
            <div class="cust-options-list">
              ${CUSTOMIZATION_OPTIONS.beans.map(bean => `
                <div class="cust-option-item ${custom.beans.id === bean.id ? 'selected' : ''}" data-type="beans" data-id="${bean.id}">
                  <span class="cust-option-label">
                    <input type="radio" name="beans" ${custom.beans.id === bean.id ? 'checked' : ''} />
                    <strong>${bean.name}</strong>
                  </span>
                  <span class="cust-option-price">Incluso</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Guarnições (até 2) -->
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">5. Acompanhamentos (Escolha até 2)</span>
              <span id="cust-sides-count" aria-live="polite" class="rm-s5">${custom.sides.length}/2 selecionados</span>
            </div>
            <div class="cust-options-list">
              ${CUSTOMIZATION_OPTIONS.sides.map(side => {
                const isSelected = custom.sides.some(s => s.id === side.id);
                return `
                  <div class="cust-option-item ${isSelected ? 'selected' : ''}" data-type="side" data-id="${side.id}">
                    <span class="cust-option-label">
                      <input type="checkbox" ${isSelected ? 'checked' : ''} />
                      ${side.name}
                    </span>
                    <span class="cust-option-price">Incluso</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Adicionais Extras -->
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">6. Adicionais Especiais</span>
              <span class="rm-s6">Opcional</span>
            </div>
            <div class="cust-options-list">
              ${CUSTOMIZATION_OPTIONS.addons.map(addon => {
                const isSelected = custom.addons.some(a => a.id === addon.id);
                return `
                  <div class="cust-option-item ${isSelected ? 'selected' : ''}" data-type="addon" data-id="${addon.id}">
                    <span class="cust-option-label">
                      <input type="checkbox" ${isSelected ? 'checked' : ''} />
                      ${addon.name}
                    </span>
                    <span class="cust-option-price">+ R$ ${addon.price.toFixed(2).replace('.', ',')}</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          `}
          <!-- Observações -->
          <div class="cust-step-box">
            <div class="cust-step-header">
              <span class="cust-step-title">${product.optionGroups ? '' : '7. '}Observações para a Cozinha</span>
            </div>
            <textarea 
              id="cust-notes-input" 
              class="form-textarea rm-s7" 
               
              placeholder="Ex: Marmita bem quente, sem cebola, salada fresca..."
            >${escapeHTML(custom.notes || '')}</textarea>
          </div>

        </div>

        <div class="modal-footer-bar">
          <div>
            <div class="rm-s8">Subtotal do item:</div>
            <div id="cust-current-price" aria-live="polite" class="rm-s9">
              R$ ${calculateCurrentCustomizationPrice(product, custom).toFixed(2).replace('.', ',')}
            </div>
          </div>
          <button class="btn-primary rm-s10" id="btn-confirm-add-cart" >
            <span>Adicionar ao Carrinho</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderAlternativeHtml(productId, restaurantId, cartItemId = '') {
  const alternative = store.getAvailableAlternative(productId, restaurantId);
  if (!alternative) return '<p class="availability-note">Sem alternativa disponível no momento.</p>';
  return `<button type="button" class="btn-secondary stock-alternative" data-product-id="${alternative.id}" data-cart-item-id="${cartItemId}" ${!store.getRestaurantById(restaurantId)?.isOpen ? 'disabled' : ''}>
    ${cartItemId ? 'Trocar por' : 'Escolher'} ${escapeHTML(alternative.name)} · R$ ${alternative.price.toFixed(2).replace('.', ',')}${alternative.isCustomizable ? ' (a partir de)' : ''}
  </button>`;
}

function renderCartModalHtml(cart, cartSummary, finalTotal, deliveryFee, restaurant, discountAmount) {
  const menuProducts = store.getProductsByRestaurant(restaurant.id);
  const canUpdate = item => menuProducts.some(p => p.id === item.productId && p.available);
  const unavailableItems = cart.filter(item => !menuProducts.some(p => p.id === item.productId && p.available && compatibleCartOptions(p, item)));
  return `
    <div class="modal-overlay" id="modal-cart-overlay">
      <div class="modal-content-card cart-sheet">
        <div class="modal-header-bar">
          <div>
            <h3>Sua sacola</h3>
            <span class="rm-s11">${escapeHTML(restaurant.name)}</span>
          </div>
          <button class="modal-close-btn" id="btn-close-cart-modal">&times;</button>
        </div>

        <div class="modal-scroll-body">
          <ol class="purchase-steps" aria-label="Etapas do pedido"><li aria-current="step"><span>1</span>Sacola</li><li><span>2</span>Dados e pagamento</li><li><span>3</span>Acompanhar</li></ol>
          ${cart.length ? '<button class="link-btn cart-clear" id="btn-clear-cart">Esvaziar sacola</button>' : ''}
          ${unavailableItems.length ? '<p class="availability-warning" role="alert">Alguns itens ficaram indisponíveis. Remova ou troque os itens sinalizados para finalizar.</p>' : ''}
          ${!restaurant.isOpen ? '<p class="availability-warning" role="alert">O restaurante está fechado no momento. Sua sacola foi mantida.</p>' : ''}
          <div class="order-type-selector">
            <button class="order-type-btn ${orderType === 'delivery' ? 'active' : ''}" id="btn-type-delivery">
              ${menuIcon('truck')} Entrega <small>${restaurant.deliveryFee === 0 ? 'Grátis' : 'R$ ' + restaurant.deliveryFee.toFixed(2).replace('.', ',')}</small>
            </button>
            <button class="order-type-btn ${orderType === 'pickup' ? 'active' : ''}" id="btn-type-pickup">
              ${menuIcon('store')} Retirada <small>Grátis</small>
            </button>
          </div>

          ${cart.length === 0 ? `
            <div class="rm-s12">
              <div class="empty-state-icon">${menuIcon('bag')}</div>
              <h4 class="rm-s13">Sua sacola está vazia</h4>
              <p class="rm-s14">Escolha seus pratos favoritos no cardápio de ${escapeHTML(restaurant.name)}!</p>
            </div>
          ` : `
            <div class="cart-items-list">
              ${cart.map(item => `
                <div class="cart-item-card">
                  <img ${imageAttrs(store.products.find(p => p.id === item.productId)?.image || '/assets/feijoada_flow.jpg', { width: 80, className: 'cart-dish-photo' })} />
                  <div class="cart-item-details">
                    <h4 class="cart-item-title">${escapeHTML(item.productName)}</h4>
                    ${unavailableItems.includes(item) ? `
                      <div class="availability-warning">
                        <p>${canUpdate(item) ? 'As opções deste item mudaram.' : 'Este item não está disponível.'}</p>
                        ${canUpdate(item) ? `<button type="button" class="btn-secondary stock-alternative" data-product-id="${item.productId}" data-cart-item-id="${item.cartItemId}">Atualizar escolhas</button>` : renderAlternativeHtml(item.productId, restaurant.id, item.cartItemId)}
                        <button type="button" class="btn-secondary remove-unavailable-item" data-id="${item.cartItemId}">Remover item</button>
                      </div>
                    ` : ''}
                    ${item.size ? `<div class="cart-spec">${escapeHTML(item.size)}</div>` : ''}
                    ${optionSummaryMarkup(item.optionSummary, 'cart-spec')}
                    ${item.protein ? `<div class="cart-spec">Proteína: ${escapeHTML(item.protein)}</div>` : ''}
                    ${item.base ? `<div class="cart-spec">Base: ${escapeHTML(item.base)}</div>` : ''}
                    ${item.sides && item.sides.length > 0 ? `<div class="cart-spec">Acompanhamentos: ${escapeHTML(item.sides.join(', '))}</div>` : ''}
                    ${item.addons && item.addons.length > 0 ? `<div class="cart-spec">Adicionais: ${escapeHTML(item.addons.join(', '))}</div>` : ''}
                    ${item.notes ? `<div class="cart-spec cart-note">Observação: ${escapeHTML(item.notes)}</div>` : ''}
                    <div class="cart-item-price">
                      R$ ${(item.unitPrice * item.qty).toFixed(2).replace('.', ',')}
                    </div>
                  </div>

                  <div class="cart-qty-controls">
                    <button class="qty-btn" data-action="decrease" data-id="${item.cartItemId}">−</button>
                    <span class="qty-num">${item.qty}</span>
                    <button class="qty-btn" data-action="increase" data-id="${item.cartItemId}">+</button>
                  </div>
                </div>
              `).join('')}
            </div>

            <!-- Cupom -->
            <div class="coupon-box">
              <div class="rm-s15">Cupom de Desconto:</div>
              <div class="rm-s16">
                <input 
                  type="text" 
                  id="coupon-input" 
                  class="form-input rm-s17" 
                  placeholder="Código do cupom" 
                  value="${escapeHTML(couponCode)}"
                  
                />
                <button class="btn-secondary rm-s18" id="btn-apply-coupon" >Aplicar</button>
              </div>
              ${appliedCoupon ? `
                <div class="rm-s19">
                  ✓ Cupom ${escapeHTML(appliedCoupon.code)} aplicado: ${appliedCoupon.percent}% OFF!
                </div>
              ` : `
                <div class="rm-s20">
                  Tem um cupom? Aplique antes de continuar.
                </div>
              `}
            </div>

            <!-- Resumo -->
            <div class="cart-summary-box">
              <div class="summary-line">
                <span>Subtotal</span>
                <span>R$ ${cartSummary.subtotal.toFixed(2).replace('.', ',')}</span>
              </div>
              ${appliedCoupon ? `
                <div class="summary-line discount">
                  <span>Desconto (${appliedCoupon.percent}%)</span>
                  <span>- R$ ${discountAmount.toFixed(2).replace('.', ',')}</span>
                </div>
              ` : ''}
              <div class="summary-line">
                <span>Taxa de Entrega</span>
                <span>${deliveryFee === 0 ? 'Grátis' : 'R$ ' + deliveryFee.toFixed(2).replace('.', ',')}</span>
              </div>
              <div class="summary-line total">
                <span>Total a Pagar</span>
                <span class="val-total">R$ ${finalTotal.toFixed(2).replace('.', ',')}</span>
              </div>
            </div>
          `}
        </div>

        <div class="modal-footer-bar">
          <div class="cart-footer-total"><span>Total com ${orderType === 'pickup' ? 'retirada' : 'entrega'}</span><strong>R$ ${(cart.length ? finalTotal : 0).toFixed(2).replace('.', ',')}</strong></div>
          <button class="btn-primary" id="btn-proceed-checkout" ${cart.length === 0 || unavailableItems.length || !restaurant.isOpen ? 'disabled' : ''}>
            Continuar ${menuIcon('arrow')}
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderCheckoutModalHtml(finalTotal, restaurant) {
  return `
    <div class="modal-overlay" id="modal-checkout-overlay" data-total="${finalTotal.toFixed(2)}">
      <div class="modal-content-card">
        <div class="modal-header-bar">
          <div>
            <h3>Finalizar pedido de demonstração</h3>
            <span class="rm-s11">Pedido enviado direto para a cozinha de ${escapeHTML(restaurant.name)}</span>
          </div>
          <button class="modal-close-btn" id="btn-close-checkout">&times;</button>
        </div>

        <div class="modal-scroll-body">
          <p class="demo-notice">Este pedido é uma simulação. Nenhum valor será cobrado e não há confirmação bancária nesta versão.</p>
          <div class="rm-s21">
            <h4 class="rm-s22">
              Seus dados para ${orderType === 'pickup' ? 'retirada' : 'entrega'}
            </h4>
            <div class="rm-s23">
              <label for="cust-name-input">Nome</label>
              <input type="text" id="cust-name-input" class="form-input" autocomplete="name" maxlength="200" placeholder="Seu nome" value="${escapeHTML(checkoutDraft.customerName)}" required />
              <label for="cust-phone-input">Telefone com DDD</label>
              <input type="tel" id="cust-phone-input" class="form-input" autocomplete="tel" maxlength="25" placeholder="(11) 99999-9999" value="${escapeHTML(checkoutDraft.customerPhone)}" required />
              ${orderType === 'pickup' ? '<p>Retirada no balcão. Não é necessário informar endereço.</p>' : `
                <label for="cust-address-input">Endereço de entrega</label>
                <input type="text" id="cust-address-input" class="form-input" autocomplete="street-address" maxlength="500" placeholder="Rua, número e complemento" value="${escapeHTML(checkoutDraft.address)}" required />
              `}
            </div>
          </div>

          <div class="rm-s24">
            <h4 class="rm-s22">
              Forma de Pagamento
            </h4>
            
            <div class="rm-s25">
              <button class="btn-secondary rm-s26" id="btn-tab-pix" >
                Pix Instantâneo
              </button>
              <button class="btn-secondary rm-s27" id="btn-tab-card" >
                Cartão
              </button>
            </div>

            <!-- Pix -->
            <div id="checkout-pix-box" class="pix-container-box">
              <div class="rm-s28">
                Chave Pix de ${escapeHTML(restaurant.name)}: ${escapeHTML(restaurant.pixKey)}
              </div>
              <div class="rm-s29">
                Escaneie o QR Code ou use a chave Copia e Cola
              </div>

              <canvas id="pix-qr-canvas" class="pix-qr-canvas"></canvas>

              <div class="pix-copy-box">
                <input 
                  type="text" 
                  id="pix-code-field" 
                  class="pix-code-input" 
                  readonly 
                  value="00020126580014BR.GOV.BCB.PIX0136${escapeHTML(restaurant.pixKey)}520400005303986540${finalTotal.toFixed(2)}5802BR5915${escapeHTML(restaurant.name.toUpperCase().replace(/\s+/g, ''))}6009SAOPAULO62070503***6304"
                />
                <button class="btn-copy-pix" id="btn-copy-pix">Copiar Pix</button>
              </div>

              <button class="btn-primary rm-s30" id="btn-simulate-pix-paid" >
                Simular pagamento Pix · R$ ${finalTotal.toFixed(2).replace('.', ',')}
              </button>
            </div>

            <!-- Cartão -->
            <div id="checkout-card-box" class="rm-s31">
              <p class="rm-s32">Experimente o fluxo de cartão sem informar dados bancários.</p>
              <button class="btn-primary rm-s33" id="btn-simulate-card-paid" >
                Simular pagamento no cartão · R$ ${finalTotal.toFixed(2).replace('.', ',')}
              </button>
            </div>

          </div>
        </div>
      </div>
    </div>
  `;
}

function renderOrderTrackerModalHtml(orderId, restaurant) {
  const order = store.orders.find(o => o.id === orderId) || store.orders[0];
  if (!order) return '';

  const steps = [
    { key: 'recebido', label: 'Pedido Confirmado', desc: 'Recebido pelo restaurante e enviado à cozinha' },
    { key: 'preparo', label: 'Em Preparo no Fogão', desc: 'Montando as marmitas na linha de produção' },
    { key: 'pronto', label: 'Pronto / Saiu para Entrega', desc: 'Checklist conferido, marmita selada' },
    { key: 'entregue', label: 'Entregue com Sucesso', desc: 'Bom apetite!' }
  ];

  const currentIdx = steps.findIndex(s => s.key === order.status);

  return `
    <div class="modal-overlay" id="modal-tracker-overlay">
      <div class="modal-content-card rm-s34" >
        <div class="modal-header-bar rm-s35" >
          <div>
            <div class="rm-s36">
              Acompanhamento ao Vivo
            </div>
            <h3 class="rm-s37">Pedido #${order.orderNumber} • ${escapeHTML(restaurant.name)}</h3>
          </div>
          <button class="modal-close-btn" id="btn-close-tracker">&times;</button>
        </div>

        <div class="modal-scroll-body">
          <div class="rm-s38">
            ${steps.map((st, i) => {
              const isPassed = i <= currentIdx;
              const isCurrent = i === currentIdx;
              return `
                <div class="rm-s39">
                  <div class="tracker-node ${isCurrent ? 'is-current' : isPassed ? 'is-passed' : ''}">
                    ${i + 1}
                  </div>
                  <div class="rm-s40">
                    <div class="tracker-label ${isCurrent ? 'is-current' : isPassed ? 'is-passed' : ''}">
                      ${st.label} ${isCurrent ? '<span class="rm-s41">Atual</span>' : ''}
                    </div>
                    <div class="rm-s11">
                      ${st.desc}
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          ${order.status === 'cancelado' ? `
            <div class="tracker-cancelled-notice" role="status">
              <strong>Pedido cancelado pelo restaurante.</strong>
              <span>Em caso de dúvida, entre em contato com ${escapeHTML(restaurant.name)}.</span>
            </div>
          ` : ''}

          <div class="rm-s42">
            <div class="rm-s43">
              Itens do Pedido:
            </div>
            ${order.items.map(it => `
              <div class="rm-s44">
                <strong>${it.qty}x ${escapeHTML(it.productName)}</strong>
                ${it.size ? `<span class="rm-s45"> • ${escapeHTML(it.size)}</span>` : ''}
                ${optionSummaryMarkup(it.optionSummary, 'cart-spec')}
              </div>
            `).join('')}
            <div class="rm-s46">
              <span>Total do pedido (${escapeHTML(order.paymentMethod)} simulado):</span>
              <span class="rm-s47">R$ ${order.total.toFixed(2).replace('.', ',')}</span>
            </div>
          </div>
        </div>

        <div class="modal-footer-bar">
          <button class="btn-secondary rm-s48" id="btn-new-order-flow" >
            Fazer Novo Pedido
          </button>
        </div>
      </div>
    </div>
  `;
}

function calculateCurrentCustomizationPrice(product, custom) {
  if (product.optionGroups) return resolveProductOptions(product, custom.selection, { partial: true })?.unitPrice ?? product.price;
  let total = product.price;
  if (custom.size?.price) total += custom.size.price;
  if (custom.protein?.price) total += custom.protein.price;
  if (custom.base?.price) total += custom.base.price;
  if (custom.addons && custom.addons.length > 0) {
    custom.addons.forEach(a => total += (a.price || 0));
  }
  return total;
}

function attachMenuEvents(container, restaurant, slug, navigateTo) {
  // Busca
  const searchInput = container.querySelector('#search-dishes-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderRestaurantMenu(container, navigateTo, slug);
      const newSearch = container.querySelector('#search-dishes-input');
      if (newSearch) {
        newSearch.focus();
        newSearch.selectionStart = newSearch.selectionEnd = newSearch.value.length;
      }
    });
  }

  container.querySelector('#btn-clear-search')?.addEventListener('click', () => {
    searchQuery = '';
    renderRestaurantMenu(container, navigateTo, slug);
  });

  container.querySelector('#btn-reset-filters')?.addEventListener('click', () => {
    searchQuery = '';
    activeCategory = 'Todos';
    renderRestaurantMenu(container, navigateTo, slug);
  });

  // Categorias
  container.querySelector('#menu-category-select')?.addEventListener('change', event => {
    activeCategory = event.target.value;
    renderRestaurantMenu(container, navigateTo, slug);
    container.querySelector('#menu-category-select')?.focus({ preventScroll: true });
  });
  container.querySelectorAll('.cat-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      renderRestaurantMenu(container, navigateTo, slug);
    });
  });

  // Abrir Sacola
  container.querySelector('#btn-top-cart')?.addEventListener('click', () => {
    isCartOpen = true;
    renderRestaurantMenu(container, navigateTo, slug);
  });
  container.querySelector('#btn-mobile-open-cart')?.addEventListener('click', () => {
    isCartOpen = true;
    renderRestaurantMenu(container, navigateTo, slug);
  });

  const openProduct = (prodId, replacement = null) => {
      const product = store.products.find(p => p.id === prodId);
      if (!product || product.restaurantId !== restaurant.id || !product.available || !store.getRestaurantById(restaurant.id)?.isOpen) return;
      pendingReplacement = replacement;
      isCartOpen = false;
      isCheckoutOpen = false;

      if (product.isCustomizable) {
        selectedProductForCustomization = product;
        currentCustomization = product.optionGroups ? { selection: [], notes: '' } : {
          size: CUSTOMIZATION_OPTIONS.sizes.find(s => s.default) || CUSTOMIZATION_OPTIONS.sizes[0],
          protein: CUSTOMIZATION_OPTIONS.proteins.find(p => p.default) || CUSTOMIZATION_OPTIONS.proteins[0],
          base: CUSTOMIZATION_OPTIONS.bases.find(b => b.default) || CUSTOMIZATION_OPTIONS.bases[0],
          beans: CUSTOMIZATION_OPTIONS.beans.find(b => b.default) || CUSTOMIZATION_OPTIONS.beans[0],
          sides: [CUSTOMIZATION_OPTIONS.sides[0]],
          addons: [],
          notes: ''
        };
        renderRestaurantMenu(container, navigateTo, slug);
      } else {
        if (pendingReplacement) store.removeFromCart(pendingReplacement.cartItemId);
        store.addToCart({
          productId: product.id,
          productName: product.name,
          unitPrice: product.price,
          qty: pendingReplacement?.qty || 1
        }, restaurant.id);
        isCartOpen = !!pendingReplacement;
        pendingReplacement = null;
        showToast(`✓ ${product.name} adicionado à sacola!`);
        renderRestaurantMenu(container, navigateTo, slug);
      }
  };
  // As alternativas usam o mesmo fluxo de escolha e personalização do cardápio.
  container.querySelectorAll('.stock-alternative').forEach(button => {
    button.addEventListener('click', event => {
      event.stopPropagation();
      const replacement = store.cart.find(item => item.cartItemId === button.dataset.cartItemId);
      openProduct(button.dataset.productId, replacement || null);
    });
  });
  container.querySelectorAll('.dish-card').forEach(card => {
    card.addEventListener('click', () => openProduct(card.dataset.id));
  });

  // Customização Modal
  if (selectedProductForCustomization) {
    container.querySelector('#btn-close-custom-modal')?.addEventListener('click', () => {
      isCartOpen = !!pendingReplacement;
      pendingReplacement = null;
      selectedProductForCustomization = null;
      renderRestaurantMenu(container, navigateTo, slug);
    });
    container.querySelector('#modal-customization-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-customization-overlay') {
        isCartOpen = !!pendingReplacement;
        pendingReplacement = null;
        selectedProductForCustomization = null;
        renderRestaurantMenu(container, navigateTo, slug);
      }
    });

    const selectCustomizationOption = item => {
        const type = item.dataset.type;
        const id = item.dataset.id;

        if (type === 'size') {
          currentCustomization.size = CUSTOMIZATION_OPTIONS.sizes.find(s => s.id === id);
        } else if (type === 'protein') {
          currentCustomization.protein = CUSTOMIZATION_OPTIONS.proteins.find(p => p.id === id);
        } else if (type === 'base') {
          currentCustomization.base = CUSTOMIZATION_OPTIONS.bases.find(b => b.id === id);
        } else if (type === 'beans') {
          currentCustomization.beans = CUSTOMIZATION_OPTIONS.beans.find(b => b.id === id);
        } else if (type === 'side') {
          const exists = currentCustomization.sides.some(s => s.id === id);
          if (exists) {
            currentCustomization.sides = currentCustomization.sides.filter(s => s.id !== id);
          } else {
            if (currentCustomization.sides.length < 2) {
              const sideObj = CUSTOMIZATION_OPTIONS.sides.find(s => s.id === id);
              if (sideObj) currentCustomization.sides.push(sideObj);
            } else {
              showToast('Máximo de 2 acompanhamentos permitidos!');
            }
          }
        } else if (type === 'addon') {
          const exists = currentCustomization.addons.some(a => a.id === id);
          if (exists) {
            currentCustomization.addons = currentCustomization.addons.filter(a => a.id !== id);
          } else {
            const addonObj = CUSTOMIZATION_OPTIONS.addons.find(a => a.id === id);
            if (addonObj) currentCustomization.addons.push(addonObj);
          }
        }

        const notesField = container.querySelector('#cust-notes-input');
        if (notesField) currentCustomization.notes = notesField.value;

        // Keep the dialog and its inputs mounted: selecting an ingredient must not
        // reset scroll, restart the entrance animation or move keyboard focus.
        const selected = {
          size: new Set([currentCustomization.size.id]),
          protein: new Set([currentCustomization.protein.id]),
          base: new Set([currentCustomization.base.id]),
          beans: new Set([currentCustomization.beans.id]),
          side: new Set(currentCustomization.sides.map(side => side.id)),
          addon: new Set(currentCustomization.addons.map(addon => addon.id))
        };
        container.querySelectorAll('.cust-option-item').forEach(option => {
          const checked = selected[option.dataset.type].has(option.dataset.id);
          option.classList.toggle('selected', checked);
          option.querySelector('input').checked = checked;
        });
        container.querySelector('#cust-sides-count').textContent = `${currentCustomization.sides.length}/2 selecionados`;
        container.querySelector('#cust-current-price').textContent = `R$ ${calculateCurrentCustomizationPrice(selectedProductForCustomization, currentCustomization).toFixed(2).replace('.', ',')}`;
    };
    container.querySelectorAll('.cust-option-item[data-type]').forEach(item => {
      item.addEventListener('click', () => selectCustomizationOption(item));
      // Arrow keys change native radio groups without firing a click.
      item.querySelector('input[type="radio"]')?.addEventListener('change', event => {
        if (event.target.checked && !item.classList.contains('selected')) selectCustomizationOption(item);
      });
    });
    const dialog = container.querySelector('#modal-customization-overlay');
    if (selectedProductForCustomization.optionGroups) {
      dialog.addEventListener('change', event => {
        const choice = event.target;
        const fieldset = choice.closest('[data-option-group]');
        if (!fieldset) return;
        const product = selectedProductForCustomization;
        const selection = readOptionSelection(dialog);
        if (!resolveProductOptions(product, selection, { partial: true })) {
          choice.checked = false;
          const group = product.optionGroups.find(group => group.id === fieldset.dataset.optionGroup);
          showToast(`Escolha até ${group.max} opção(ões) em ${group.label}.`);
          return;
        }
        currentCustomization.selection = selection;
        fieldset.querySelectorAll('input').forEach(input => input.parentElement.classList.toggle('selected', input.checked));
        dialog.querySelector('#cust-current-price').textContent = `R$ ${calculateCurrentCustomizationPrice(product, currentCustomization).toFixed(2).replace('.', ',')}`;
      });
    }

    container.querySelector('#btn-confirm-add-cart')?.addEventListener('click', () => {
      if (!store.getRestaurantById(restaurant.id)?.isOpen || !store.products.some(p => p.id === selectedProductForCustomization.id && p.restaurantId === restaurant.id && p.available)) {
        isCartOpen = !!pendingReplacement;
        pendingReplacement = null;
        selectedProductForCustomization = null;
        renderRestaurantMenu(container, navigateTo, slug);
        showToast('Este prato não está disponível no momento. Escolha outro item.');
        return;
      }
      const notesField = container.querySelector('#cust-notes-input');
      const notes = notesField ? notesField.value : '';
      const unitPrice = calculateCurrentCustomizationPrice(selectedProductForCustomization, currentCustomization);

      const product = selectedProductForCustomization;
      const configured = product.optionGroups && resolveProductOptions(product, currentCustomization.selection);
      if (product.optionGroups && !configured) {
        const missing = product.optionGroups.find(group => (currentCustomization.selection.find(item => item.groupId === group.id)?.optionIds.length || 0) < group.min);
        if (missing) {
          dialog.querySelector(`[data-option-group="${missing.id}"] input`)?.focus();
          showToast(`Escolha pelo menos ${missing.min} opção(ões) em ${missing.label}.`);
        }
        return;
      }
      const choices = configured ? { selection: currentCustomization.selection, optionSummary: configured.summary } : {
        size: currentCustomization.size.name,
        protein: currentCustomization.protein.name,
        base: currentCustomization.base.name,
        beans: currentCustomization.beans.name,
        sides: currentCustomization.sides.map(s => s.name),
        addons: currentCustomization.addons.map(a => a.name)
      };
      if (pendingReplacement) store.removeFromCart(pendingReplacement.cartItemId);
      store.addToCart({
        productId: product.id,
        productName: product.name,
        ...choices,
        notes: notes,
        unitPrice: unitPrice,
        qty: pendingReplacement?.qty || 1
      }, restaurant.id);

      showToast(`✓ ${selectedProductForCustomization.name} adicionada à sacola!`);
      selectedProductForCustomization = null;
      isCartOpen = !!pendingReplacement;
      pendingReplacement = null;
      renderRestaurantMenu(container, navigateTo, slug);
    });
  }

  // Carrinho
  if (isCartOpen) {
    container.querySelectorAll('.remove-unavailable-item').forEach(button => {
      button.addEventListener('click', () => {
        store.removeFromCart(button.dataset.id);
        renderRestaurantMenu(container, navigateTo, slug);
      });
    });
    container.querySelector('#btn-close-cart-modal')?.addEventListener('click', () => {
      isCartOpen = false;
      renderRestaurantMenu(container, navigateTo, slug);
    });
    container.querySelector('#modal-cart-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-cart-overlay') {
        isCartOpen = false;
        renderRestaurantMenu(container, navigateTo, slug);
      }
    });

    container.querySelector('#btn-type-delivery')?.addEventListener('click', () => {
      orderType = 'delivery';
      renderRestaurantMenu(container, navigateTo, slug);
    });

    container.querySelector('#btn-type-pickup')?.addEventListener('click', () => {
      orderType = 'pickup';
      renderRestaurantMenu(container, navigateTo, slug);
    });

    container.querySelector('#btn-clear-cart')?.addEventListener('click', () => {
      store.clearCart();
      isCartOpen = false;
      renderRestaurantMenu(container, navigateTo, slug);
    });

    container.querySelectorAll('.qty-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const delta = btn.dataset.action === 'increase' ? 1 : -1;
        store.updateCartQty(id, delta);
        renderRestaurantMenu(container, navigateTo, slug);
      });
    });

    container.querySelector('#btn-apply-coupon')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      couponCode = normalizeCouponCode(container.querySelector('#coupon-input')?.value);
      appliedCoupon = null;
      if (couponCode) {
        button.disabled = true;
        try {
          appliedCoupon = await store.checkCoupon(restaurant.id, couponCode);
          showToast(`Cupom ${appliedCoupon.code} aplicado com ${appliedCoupon.percent}% OFF!`);
        } catch (error) {
          showToast(error.message);
        }
      }
      if (activeRestaurantSlug === slug) renderRestaurantMenu(container, navigateTo, slug);
    });

    container.querySelector('#btn-proceed-checkout')?.addEventListener('click', () => {
      try {
        store.validateOrderItems(restaurant.id, store.cart.filter(item => item.restaurantId === restaurant.id));
      } catch (error) {
        renderRestaurantMenu(container, navigateTo, slug);
        showToast(error.message);
        return;
      }
      isCartOpen = false;
      isCheckoutOpen = true;
      renderRestaurantMenu(container, navigateTo, slug);
    });
  }

  // Checkout
  if (isCheckoutOpen) {
    const customerFields = {
      customerName: container.querySelector('#cust-name-input'),
      customerPhone: container.querySelector('#cust-phone-input'),
      address: container.querySelector('#cust-address-input')
    };
    for (const [key, field] of Object.entries(customerFields)) {
      field?.addEventListener('input', () => {
        checkoutDraft[key] = field.value;
        field.setCustomValidity('');
      });
    }
    container.querySelector('#btn-close-checkout')?.addEventListener('click', () => {
      isCheckoutOpen = false;
      renderRestaurantMenu(container, navigateTo, slug);
    });
    container.querySelector('#modal-checkout-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-checkout-overlay') {
        isCheckoutOpen = false;
        renderRestaurantMenu(container, navigateTo, slug);
      }
    });

    const canvas = container.querySelector('#pix-qr-canvas');
    if (canvas) {
      const pixCode = container.querySelector('#pix-code-field')?.value || 'pix_code';
      drawQrCode(canvas, pixCode, 180);
    }

    container.querySelector('#btn-copy-pix')?.addEventListener('click', async () => {
      const field = container.querySelector('#pix-code-field');
      if (field) {
        try {
          await navigator.clipboard.writeText(field.value);
          showToast('Código Pix copiado!');
        } catch {
          field.focus();
          field.select();
          showToast('Selecione e copie o código Pix no campo acima.');
        }
      }
    });

    const tabPix = container.querySelector('#btn-tab-pix');
    const tabCard = container.querySelector('#btn-tab-card');
    const pixBox = container.querySelector('#checkout-pix-box');
    const cardBox = container.querySelector('#checkout-card-box');

    tabPix?.addEventListener('click', () => {
      pixBox.style.display = 'block';
      cardBox.style.display = 'none';
      tabPix.style.background = 'var(--color-secondary-light)';
      tabPix.style.color = 'var(--color-secondary-hover)';
      tabCard.style.background = 'var(--bg-subtle)';
      tabCard.style.color = 'var(--text-main)';
    });

    tabCard?.addEventListener('click', () => {
      pixBox.style.display = 'none';
      cardBox.style.display = 'block';
      tabCard.style.background = 'var(--color-primary-light)';
      tabCard.style.color = 'var(--color-primary)';
      tabPix.style.background = 'var(--bg-subtle)';
      tabPix.style.color = 'var(--text-main)';
    });

    const handleCompletePayment = async (method) => {
      if (store.orderPending) return;
      if (!store.cart.some(item => item.restaurantId === restaurant.id)) return;
      let customerDetails;
      try {
        customerDetails = orderCustomer({
          customerName: customerFields.customerName.value,
          customerPhone: customerFields.customerPhone.value,
          address: customerFields.address?.value,
          orderType
        });
      } catch (error) {
        const field = customerFields[error.field];
        field?.setCustomValidity(error.message);
        field?.reportValidity();
        return;
      }
      const cartSummary = store.getCartTotal(restaurant);
      const effectiveFee = orderType === 'pickup' ? 0 : restaurant.deliveryFee;
      const total = Number(container.querySelector('#modal-checkout-overlay').dataset.total);

      let newOrder;
      try {
        newOrder = await store.createOrder({
          restaurantId: restaurant.id,
          ...customerDetails,
          paymentMethod: method,
          orderType,
          couponCode: appliedCoupon?.code || '',
          subtotal: cartSummary.subtotal,
          deliveryFee: effectiveFee,
          total: total,
          items: store.cart.filter(item => item.restaurantId === restaurant.id)
        });
      } catch (error) {
        if (error.status === 409) {
          // O dono pode ter pausado o cupom: confere de novo para a sacola mostrar o total correto.
          if (appliedCoupon) {
            appliedCoupon = await store.checkCoupon(restaurant.id, appliedCoupon.code).catch(checkError => checkError.status === 404 ? null : appliedCoupon);
          }
          isCheckoutOpen = false;
          isCartOpen = true;
          renderRestaurantMenu(container, navigateTo, slug);
        }
        showToast(error.message);
        return;
      }

      // Sem som para o cliente: o aviso sonoro é só da cozinha do dono.
      celebrate();

      isCheckoutOpen = false;
      checkoutDraft = { customerName: '', customerPhone: '', address: '' };
      activeOrderTrackingId = newOrder.id;
      renderRestaurantMenu(container, navigateTo, slug);
      showToast(`Pedido #${newOrder.orderNumber} realizado com sucesso! Enviado à cozinha!`);
    };

    container.querySelector('#btn-simulate-pix-paid')?.addEventListener('click', () => handleCompletePayment('Pix'));
    container.querySelector('#btn-simulate-card-paid')?.addEventListener('click', () => handleCompletePayment('Cartão'));
  }

  // Rastreador
  if (activeOrderTrackingId) {
    container.querySelector('#btn-close-tracker')?.addEventListener('click', () => {
      activeOrderTrackingId = null;
      renderRestaurantMenu(container, navigateTo, slug);
    });

    container.querySelector('#modal-tracker-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-tracker-overlay') {
        activeOrderTrackingId = null;
        renderRestaurantMenu(container, navigateTo, slug);
      }
    });

    container.querySelector('#btn-new-order-flow')?.addEventListener('click', () => {
      activeOrderTrackingId = null;
      renderRestaurantMenu(container, navigateTo, slug);
    });
  }
}
