// MarmitaFlow - Painel Administrativo Protegido do Proprietário
import { store } from '../store.js';
import { COUPON_PERCENT_MAX } from '../coupons.js';
import { applyRestaurantTheme, restaurantMenuUrl, escapeHTML, asyncAction, drawQrCode, imageAttrs, showToast } from '../ui.js';
import { productOptionsEditor, attachProductOptionsEditor, readProductOptions } from './ProductOptionsEditor.js';
import { performancePanel, updatePerformance } from './AdminPerformance.js';
import { menuIcon } from '../menu-icons.js';
import { BRAND_PRESETS as PRESET_COLORS } from '../design/tema.js';
import { notifyRender } from '../render-hooks.js';
import '../admin-tools.css';

let activeAdminTab = 'branding';
let performancePeriod = 30;
let editingProductId = null;
let isProductModalOpen = false;


export function renderAdminDashboard(...args) {
  paintAdminDashboard(...args);
  notifyRender();
}

function paintAdminDashboard(container, navigateTo) {
  // Guarda de Rota: se não estiver autenticado, vai para a tela de login
  if (!store.auth.loggedIn || !store.auth.restaurantId) {
    navigateTo('admin-login');
    return;
  }

  const restaurant = store.getLoggedRestaurant();
  if (!restaurant) {
    navigateTo('admin-login');
    return;
  }

  const products = store.getProductsByRestaurant(restaurant.id);
  applyRestaurantTheme(container, restaurant);
  const publicUrl = restaurantMenuUrl(restaurant.slug);
  // Pedidos cancelados ficam fora da contagem e do faturamento (o servidor já soma o histórico inteiro).
  const { counts, revenue: totalRevenue } = store.getOrderStats(restaurant.id);
  const activeOrders = ['recebido', 'preparo', 'pronto'].reduce((sum, status) => sum + (counts[status] || 0), 0);
  const orderCount = activeOrders + (counts.entregue || 0);

  container.innerHTML = `
    <div class="admin-dashboard-wrapper">
      
      <!-- CABEÇALHO DO PAINEL PROTEGIDO -->
      <div class="admin-topbar">
        <div class="admin-topbar-brand">
          <img ${imageAttrs(restaurant.logoUrl, { alt: restaurant.name, width: 56, eager: true, className: 'admin-topbar-logo' })} />
          <div>
            <div class="admin-topbar-title">
              <h1>${escapeHTML(restaurant.name)}</h1>
              <span class="admin-badge-protected">Painel do Proprietário</span>
            </div>
            <p class="admin-topbar-user">
              Administrador: <strong>${escapeHTML(store.auth.ownerName || 'Dono')}</strong> (${escapeHTML(store.auth.userEmail)})
            </p>
            <p class="admin-topbar-user">${activeOrders} pedidos em andamento · ${products.filter(product => !product.available).length} itens esgotados</p>
          </div>
        </div>

        <div class="admin-topbar-actions">
          <a class="btn-primary" id="btn-admin-view-menu" href="${escapeHTML(publicUrl)}" target="_blank" rel="noopener">Ver página do restaurante ↗</a>
          <button class="btn-secondary" id="btn-admin-view-kds">
            Abrir Cozinha (KDS)
          </button>
          <button class="btn-secondary ad-s1" id="btn-admin-logout" >
            Sair
          </button>
        </div>
      </div>

      <section class="restaurant-share-panel" aria-labelledby="share-heading" ${activeAdminTab === 'performance' ? 'hidden' : ''}>
        <div>
          <h2 id="share-heading">Seu link para receber pedidos</h2>
          <p>O cliente abre direto o cardápio, com a sua marca e seus pratos.</p>
        </div>
        <div class="restaurant-share-actions">
          <label class="sr-only" for="restaurant-public-link">Link do cardápio do restaurante</label>
          <input class="form-input" id="restaurant-public-link" value="${escapeHTML(publicUrl)}" readonly />
          <button class="btn-primary" id="btn-copy-public-menu">Copiar link</button>
        </div>
        <p class="share-demo-note">Cadastros, cardápio e pedidos são salvos no servidor. Quando o site estiver publicado, este link permitirá receber pedidos de outros dispositivos. Os pagamentos continuam demonstrativos.</p>
      </section>

      <!-- MÉTRICAS DO RESTAURANTE -->
      <div class="admin-metrics-grid" ${activeAdminTab === 'performance' ? 'hidden' : ''}>
        <div class="metric-card">
          <div class="metric-icon metric-icon-primary">${menuIcon('list')}</div>
          <div>
            <div class="metric-val">${orderCount}</div>
            <div class="metric-label">Pedidos Recebidos</div>
          </div>
        </div>

        <div class="metric-card">
          <div class="metric-icon metric-icon-secondary">${menuIcon('coin')}</div>
          <div>
            <div class="metric-val">R$ ${totalRevenue.toFixed(2).replace('.', ',')}</div>
            <div class="metric-label">Faturamento Total</div>
          </div>
        </div>

        <div class="metric-card">
          <div class="metric-icon metric-icon-info">${menuIcon('bag')}</div>
          <div>
            <div class="metric-val">${products.length}</div>
            <div class="metric-label">Pratos no Cardápio</div>
          </div>
        </div>

        <div class="metric-card">
          <div class="metric-icon ${restaurant.isOpen ? 'metric-icon-secondary' : 'metric-icon-danger'}">
            ${menuIcon(restaurant.isOpen ? 'check' : 'clock')}
          </div>
          <div>
            <div class="metric-val ad-s2" >${restaurant.isOpen ? 'Aberto' : 'Fechado'}</div>
            <div class="metric-label">Status da Loja</div>
          </div>
        </div>
      </div>

      <!-- ABAS DO PAINEL -->
      <div class="owner-tabs-nav">
        <button class="owner-tab-item ${activeAdminTab === 'performance' ? 'active' : ''}" data-tab="performance">
          Desempenho
        </button>
        <button class="owner-tab-item ${activeAdminTab === 'branding' ? 'active' : ''}" data-tab="branding">
          Minha Marca & Configurações
        </button>
        <button class="owner-tab-item ${activeAdminTab === 'menu' ? 'active' : ''}" data-tab="menu">
          Gerenciar Cardápio (${products.length})
        </button>
        <button class="owner-tab-item ${activeAdminTab === 'stock' ? 'active' : ''}" data-tab="stock">
          Estoque em Tempo Real
        </button>
        <button class="owner-tab-item ${activeAdminTab === 'qrcode' ? 'active' : ''}" data-tab="qrcode">
          Display de Mesa & QR Code
        </button>
      </div>

      <!-- ABA 1: CONFIGURAÇÕES DA MARCA & PIX -->
      ${activeAdminTab === 'performance' ? performancePanel(performancePeriod) : ''}
      ${activeAdminTab === 'branding' ? `
        <div class="owner-card-panel">
          <h3 class="ad-s3">
            Personalize a Identidade de ${escapeHTML(restaurant.name)}
          </h3>
          <p class="ad-s4">
            As alterações feitas aqui atualizam imediatamente o cardápio público dos seus clientes.
          </p>

          <form id="admin-branding-form">
            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label">Nome do Estabelecimento</label>
                <input type="text" id="dash-name-input" class="form-input" value="${escapeHTML(restaurant.name)}" required />
              </div>

              <div class="form-group">
                <label class="form-label">Slogan ou Descrição Curta</label>
                <input type="text" id="dash-tagline-input" class="form-input" value="${escapeHTML(restaurant.tagline)}" />
              </div>
            </div>

            <!-- Cores -->
            <div class="form-group ad-s5" >
              <label class="form-label">Cor Principal da Marca (Muda o tema do seu cardápio)</label>
              <div class="color-picker-grid">
                ${PRESET_COLORS.map(c => `
                  <button 
                    type="button" 
                    class="color-swatch-btn ${restaurant.primaryColor.toUpperCase() === c.hex.toUpperCase() ? 'active' : ''}" 
                    style="background: ${c.hex};" 
                    data-hex="${c.hex}" 
                    title="${c.name}"
                  ></button>
                `).join('')}
                
                <label class="custom-color-button" title="Clique para escolher qualquer cor">
                  <input type="color" id="dash-custom-color" value="${restaurant.primaryColor}" />
                  <span>Outra cor</span>
                </label>
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label">Sua Chave Pix para Recebimento</label>
                <input type="text" id="dash-pix-input" class="form-input" value="${escapeHTML(restaurant.pixKey)}" placeholder="CNPJ, Celular, E-mail ou Chave Aleatória" required />
              </div>

              <div class="form-group">
                <label class="form-label">WhatsApp para Notificações</label>
                <input type="text" id="dash-phone-input" class="form-input" value="${escapeHTML(restaurant.phone)}" placeholder="(11) 98765-4321" />
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label">Taxa de Entrega (R$)</label>
                <input type="number" step="0.50" id="dash-fee-input" class="form-input" value="${restaurant.deliveryFee}" />
              </div>

              <div class="form-group">
                <label class="form-label">Tempo Médio Estimado</label>
                <input type="text" id="dash-time-input" class="form-input" value="${escapeHTML(restaurant.deliveryTime)}" placeholder="Ex: 30-45 min" />
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label">URL da Foto de Logo</label>
                <input type="text" id="dash-logo-input" class="form-input" value="${escapeHTML(restaurant.logoUrl)}" />
              </div>

              <div class="form-group">
                <label class="form-label">URL do Banner de Capa</label>
                <input type="text" id="dash-banner-input" class="form-input" value="${escapeHTML(restaurant.bannerUrl)}" />
              </div>
            </div>

            <div class="form-group ad-s5" >
              <label class="form-label">Endereço Completo</label>
              <input type="text" id="dash-address-input" class="form-input" value="${escapeHTML(restaurant.address)}" />
            </div>

            <div class="ad-s6">
              <label class="toggle-switch">
                <input type="checkbox" id="dash-isopen-input" ${restaurant.isOpen ? 'checked' : ''} />
                <span class="toggle-slider"></span>
              </label>
              <span class="ad-s7">
                Restaurante Aberto para Receber Pedidos Agora
              </span>
            </div>

            <button type="submit" class="btn-primary ad-s8" >
              Salvar Alterações do Restaurante
            </button>
          </form>
        </div>

        <div class="owner-card-panel">
          <h3 class="ad-s3">Cupons de Desconto</h3>
          <p class="ad-s4">
            Valem só no cardápio de ${escapeHTML(restaurant.name)}. O desconto é aplicado sobre o subtotal, sem a taxa de entrega.
          </p>

          <form id="admin-coupon-form">
            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label" for="dash-coupon-code">Código</label>
                <input type="text" id="dash-coupon-code" class="form-input ad-s9" placeholder="Ex: BEMVINDO15" maxlength="20" pattern="[A-Za-z0-9]{3,20}" title="De 3 a 20 letras ou números, sem espaços."  required />
              </div>
              <div class="form-group">
                <label class="form-label" for="dash-coupon-percent">Desconto (%)</label>
                <input type="number" id="dash-coupon-percent" class="form-input" min="1" max="${COUPON_PERCENT_MAX}" step="1" placeholder="10" required />
              </div>
            </div>
            <button type="submit" class="btn-primary ad-s10" >Criar Cupom</button>
          </form>

          ${store.coupons.length ? `
            <div class="ad-s11">
              <table class="products-admin-table">
                <thead>
                  <tr><th>Código</th><th>Desconto</th><th>Status</th><th>Ações</th></tr>
                </thead>
                <tbody>
                  ${store.coupons.map(coupon => `
                    <tr>
                      <td class="ad-s12">${escapeHTML(coupon.code)}</td>
                      <td class="ad-s13">${coupon.percent}%</td>
                      <td class="ad-s14">
                        <span class="status-chip ${coupon.active ? 'is-positive' : 'is-neutral'}">
                          ${coupon.active ? 'Ativo' : 'Pausado'}
                        </span>
                      </td>
                      <td>
                        <div class="ad-s15">
                          <button class="btn-secondary btn-dash-toggle-coupon ad-s16" data-id="${escapeHTML(coupon.id)}" data-active="${coupon.active}" >
                            ${coupon.active ? 'Pausar' : 'Ativar'}
                          </button>
                          <button class="btn-secondary btn-dash-delete-coupon ad-s17" data-id="${escapeHTML(coupon.id)}" >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<p class="ad-s18">Nenhum cupom cadastrado.</p>`}
        </div>

        <div class="owner-card-panel">
          <h3 class="ad-s3">Senha de Acesso</h3>
          <p class="ad-s4">
            ${store.auth.isDemo
              ? 'Esta é uma conta de demonstração com senha pública, por isso a senha não pode ser alterada. Crie seu restaurante para ter uma senha própria.'
              : 'Ao trocar a senha, os outros aparelhos conectados a esta conta saem automaticamente.'}
          </p>
          ${store.auth.isDemo ? '' : `
            <form id="admin-password-form">
              <input type="email" autocomplete="username" value="${escapeHTML(store.auth.userEmail)}" hidden />
              <div class="form-group">
                <label class="form-label" for="dash-current-password">Senha atual</label>
                <input type="password" id="dash-current-password" class="form-input" autocomplete="current-password" maxlength="200" required />
              </div>
              <div class="form-grid-2">
                <div class="form-group">
                  <label class="form-label" for="dash-new-password">Nova senha</label>
                  <input type="password" id="dash-new-password" class="form-input" autocomplete="new-password" minlength="6" maxlength="200" required />
                </div>
                <div class="form-group">
                  <label class="form-label" for="dash-confirm-password">Confirme a nova senha</label>
                  <input type="password" id="dash-confirm-password" class="form-input" autocomplete="new-password" minlength="6" maxlength="200" required />
                </div>
              </div>
              <button type="submit" class="btn-primary ad-s8" >Alterar Senha</button>
            </form>
          `}
        </div>
      ` : ''}

      <!-- ABA 2: GESTÃO DO CARDÁPIO -->
      ${activeAdminTab === 'menu' ? `
        <div class="owner-card-panel">
          <div class="ad-s19">
            <div>
              <h3 class="ad-s20">Pratos do Seu Cardápio</h3>
              <p class="ad-s18">Itens exibidos publicamente para seus clientes.</p>
            </div>
            <button class="btn-primary" id="btn-admin-add-product">
              + Novo Prato / Marmita
            </button>
          </div>

          <div class="ad-s11">
            <table class="products-admin-table">
              <thead>
                <tr>
                  <th>Prato / Foto</th>
                  <th>Categoria</th>
                  <th>Preço</th>
                  <th>Tipo</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                ${products.map(prod => `
                  <tr>
                    <td>
                      <div class="table-product-cell">
                        <img ${imageAttrs(prod.image || '/assets/feijoada_flow.jpg', { alt: prod.name, width: 48, className: 'table-product-thumb' })} />
                        <div>
                          <div class="ad-s12">${escapeHTML(prod.name)}</div>
                          ${prod.badge ? `<span class="ad-s21">${escapeHTML(prod.badge)}</span>` : ''}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span class="ad-s22">
                        ${escapeHTML(prod.category)}
                      </span>
                    </td>
                    <td class="ad-s13">
                      R$ ${prod.price.toFixed(2).replace('.', ',')}
                    </td>
                    <td>
                      <span class="ad-s23">
                        ${prod.optionGroups ? 'Personalizável' : prod.isCustomizable ? 'Montável' : 'Item direto'}
                      </span>
                    </td>
                    <td>
                      <span class="status-chip ${prod.available ? 'is-positive' : 'is-negative'}">
                        ${prod.available ? 'Disponível' : 'Esgotado'}
                      </span>
                    </td>
                    <td>
                      <div class="ad-s15">
                        <button class="btn-secondary btn-dash-edit-prod ad-s16" data-id="${prod.id}" >
                          Editar
                        </button>
                        <button class="btn-secondary btn-dash-delete-prod ad-s17" data-id="${prod.id}" >
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <!-- ABA 3: CONTROLE DE ESTOQUE EM TEMPO REAL -->
      ${activeAdminTab === 'stock' ? `
        <div class="owner-card-panel">
          <div class="ad-s5">
            <h3 class="ad-s20">Estoque ao Vivo da Cozinha</h3>
            <p class="ad-s18">
              Acabou algum item na cozinha? Desative com 1 clique aqui. O cardápio dos seus clientes bloqueia imediatamente e sugere alternativas!
            </p>
          </div>

          <div class="ad-s24">
            ${products.map(prod => `
              <div class="ad-s25">
                <div class="ad-s26">
                  <img ${imageAttrs(prod.image || '/assets/feijoada_flow.jpg', { alt: prod.name, width: 44 })} class="ad-s27" />
                  <div>
                    <div class="ad-s28">${escapeHTML(prod.name)}</div>
                    <div class="stock-state ${prod.available ? 'is-positive' : 'is-negative'}">
                      ${prod.available ? 'Em estoque' : 'Esgotado na cozinha'}
                    </div>
                  </div>
                </div>

                <label class="toggle-switch">
                  <input type="checkbox" class="dash-stock-toggle" data-id="${prod.id}" ${prod.available ? 'checked' : ''} />
                  <span class="toggle-slider"></span>
                </label>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- ABA 4: QR CODE & DISPLAY DE MESA -->
      ${activeAdminTab === 'qrcode' ? `
        <div class="owner-card-panel">
          <div class="ad-s29">
            <h3 class="ad-s30">
              Display de Mesa para ${escapeHTML(restaurant.name)}
            </h3>
            <p class="ad-s31">
              Imprima este totem e cole nas mesas do seu salão ou no balcão para os clientes acessarem seu cardápio direto pelo celular!
            </p>
          </div>

          <div class="table-tent-preview-card" id="admin-table-tent">
            <div class="table-tent-brand">
              <img ${imageAttrs(restaurant.logoUrl, { alt: 'Logo', width: 72 })} />
              <div class="table-tent-title">${escapeHTML(restaurant.name)}</div>
              <div class="ad-s32">${escapeHTML(restaurant.tagline)}</div>
            </div>

            <div class="table-tent-instruction" style="color: ${restaurant.primaryColor};">
              Aponte a câmera e peça agora!
            </div>

            <canvas id="dash-qr-canvas" class="ad-s33"></canvas>

            <div class="ad-s34">
              Mesa 01 • Cardápio Digital Oficial
            </div>
            <div class="ad-s35">
              Powered by MarmitaFlow Platform
            </div>
          </div>

          <div class="ad-s36">
            <button class="btn-primary" id="btn-dash-print-tent">
              Imprimir Display de Mesa
            </button>
            <button class="btn-secondary" id="btn-dash-copy-link">
              Copiar Link do Cardápio
            </button>
          </div>
        </div>
      ` : ''}

    </div>

    <!-- MODAL DE CRIAR/EDITAR PRATO DO DONO -->
    ${isProductModalOpen ? renderProductModalHtml(editingProductId, restaurant) : ''}
  `;

  attachAdminEvents(container, restaurant, navigateTo);
}

function renderProductModalHtml(editId, restaurant) {
  const prod = editId ? store.products.find(p => p.id === editId) : null;
  const categories = new Set(store.getProductsByRestaurant(restaurant.id).map(product => product.category));
  const type = prod?.optionGroups ? 'custom' : prod?.isCustomizable ? 'legacy' : 'direct';

  return `
    <div class="modal-overlay" id="modal-product-overlay">
      <div class="modal-content-card product-editor-dialog">
        <div class="modal-header-bar">
          <h3>${prod ? 'Editar Prato' : 'Adicionar Novo Prato'}</h3>
          <button class="modal-close-btn" id="btn-close-prod-modal">&times;</button>
        </div>

        <form id="dash-product-form">
          <div class="modal-scroll-body">
            <div class="form-group ad-s37" >
              <label class="form-label">Nome do Prato</label>
              <input type="text" id="m-prod-name" class="form-input" value="${escapeHTML(prod?.name || '')}" placeholder="Ex: Marmita de Costela com Mandioca" required />
            </div>

            <div class="form-grid-2 ad-s37" >
              <div class="form-group">
                <label class="form-label">Categoria</label>
                <input id="m-prod-category" class="form-input" list="m-prod-categories" maxlength="200" placeholder="Digite ou escolha uma categoria" value="${escapeHTML(prod?.category || '')}" required>
                <datalist id="m-prod-categories">
                  ${[...categories].map(category => `<option value="${escapeHTML(category)}"></option>`).join('')}
                </datalist>
              </div>

              <div class="form-group">
                <label class="form-label">Preço (R$)</label>
                <input type="number" min="0" step="0.01" id="m-prod-price" class="form-input" value="${prod?.price ?? ''}" required />
              </div>
            </div>

            <div class="form-group ad-s37" >
              <label class="form-label">Descrição Apetite</label>
              <textarea id="m-prod-desc" class="form-textarea ad-s38"  placeholder="Descreva os ingredientes saborosos deste prato...">${escapeHTML(prod?.description || '')}</textarea>
            </div>

            <div class="form-group ad-s37" >
              <label class="form-label">Foto do Prato</label>
              <input type="text" id="m-prod-image" class="form-input" value="${escapeHTML(prod?.image || '/assets/feijoada_flow.jpg')}" />
              <div class="ad-s39">
                <span class="btn-secondary btn-quick-photo ad-s40" data-url="/assets/feijoada_flow.jpg" >Feijoada</span>
                <span class="btn-secondary btn-quick-photo ad-s40" data-url="/assets/frango_grelhado.jpg" >Frango</span>
                <span class="btn-secondary btn-quick-photo ad-s40" data-url="/assets/salmao_orange.jpg" >Salmão</span>
                <span class="btn-secondary btn-quick-photo ad-s40" data-url="/assets/marmita_custom.jpg" >Marmita</span>
                <span class="btn-secondary btn-quick-photo ad-s40" data-url="/assets/suco_laranja.jpg" >Suco</span>
                <span class="btn-secondary btn-quick-photo ad-s40" data-url="/assets/brownie.jpg" >Brownie</span>
              </div>
            </div>

            <div class="form-grid-2 ad-s37" >
              <div class="form-group">
                <label class="form-label">Badge de Destaque</label>
                <input type="text" id="m-prod-badge" class="form-input" value="${escapeHTML(prod?.badge || '')}" placeholder="Ex: Mais Vendido , Fit" />
              </div>

              <div class="form-group">
                <label class="form-label">Tipo de Item</label>
                <select id="m-prod-customizable" class="form-select">
                  <option value="direct" ${type === 'direct' ? 'selected' : ''}>Item direto</option>
                  <option value="custom" ${type === 'custom' ? 'selected' : ''}>Item personalizável</option>
                  <option value="legacy" ${type === 'legacy' ? 'selected' : ''}>Marmita montável com opções padrão</option>
                </select>
              </div>
            </div>
            ${productOptionsEditor(prod?.optionGroups)}
          </div>

          <div class="modal-footer-bar">
            <button type="button" class="btn-secondary" id="btn-cancel-modal-prod">Cancelar</button>
            <button type="submit" class="btn-primary">Salvar no Cardápio</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function attachAdminEvents(container, restaurant, navigateTo) {
  // Troca de abas
  container.querySelectorAll('.owner-tab-item').forEach(btn => {
    btn.addEventListener('click', () => {
      activeAdminTab = btn.dataset.tab;
      renderAdminDashboard(container, navigateTo);
      container.querySelector(`.owner-tab-item[data-tab="${activeAdminTab}"]`)?.focus({ preventScroll: true });
    });
  });
  const performanceFilter = container.querySelector('#performance-period');
  if (performanceFilter) {
    performanceFilter.addEventListener('change', () => {
      performancePeriod = Number(performanceFilter.value);
      refreshAdminPerformance(container);
    });
    refreshAdminPerformance(container);
  }

  // Ações do cabeçalho
  const copyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(restaurantMenuUrl(restaurant.slug));
      showToast('Link do cardápio copiado!');
    } catch {
      const input = container.querySelector('#restaurant-public-link');
      input.focus();
      input.select();
      showToast('Selecione e copie o link no campo do cardápio.');
    }
  };
  container.querySelector('#btn-copy-public-menu')?.addEventListener('click', copyPublicLink);
  container.querySelector('#btn-dash-copy-link')?.addEventListener('click', copyPublicLink);

  container.querySelector('#btn-admin-view-kds')?.addEventListener('click', () => {
    navigateTo('cozinha', restaurant.slug);
  });

  container.querySelector('#btn-admin-logout')?.addEventListener('click', asyncAction(async () => {
    await store.logoutAdmin();
    navigateTo('admin-login');
  }));

  // Aba 1: Branding
  if (activeAdminTab === 'branding') {
    let chosenColor = restaurant.primaryColor;

    container.querySelectorAll('.color-swatch-btn').forEach(swatch => {
      swatch.addEventListener('click', () => {
        chosenColor = swatch.dataset.hex;
        container.querySelectorAll('.color-swatch-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.hex.toUpperCase() === chosenColor.toUpperCase());
        });
        const customColor = container.querySelector('#dash-custom-color');
        if (customColor) customColor.value = chosenColor;
        applyRestaurantTheme(container, restaurant, chosenColor);
      });
    });

    const customColor = container.querySelector('#dash-custom-color');
    customColor?.addEventListener('input', (e) => {
      chosenColor = e.target.value;
      container.querySelectorAll('.color-swatch-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.hex.toUpperCase() === chosenColor.toUpperCase());
      });
      applyRestaurantTheme(container, restaurant, chosenColor);
    });

    container.querySelector('#admin-branding-form')?.addEventListener('submit', asyncAction(async (e) => {
      e.preventDefault();
      await store.updateRestaurant(restaurant.id, {
        name: container.querySelector('#dash-name-input').value,
        tagline: container.querySelector('#dash-tagline-input').value,
        primaryColor: chosenColor,
        pixKey: container.querySelector('#dash-pix-input').value,
        phone: container.querySelector('#dash-phone-input').value,
        deliveryFee: parseFloat(container.querySelector('#dash-fee-input').value) || 0,
        deliveryTime: container.querySelector('#dash-time-input').value,
        logoUrl: container.querySelector('#dash-logo-input').value,
        bannerUrl: container.querySelector('#dash-banner-input').value,
        address: container.querySelector('#dash-address-input').value,
        isOpen: container.querySelector('#dash-isopen-input').checked
      });

      showToast('✓ Configurações salvas com sucesso!');
      renderAdminDashboard(container, navigateTo);
    }));

    container.querySelector('#admin-coupon-form')?.addEventListener('submit', asyncAction(async (e) => {
      e.preventDefault();
      const coupon = await store.createCoupon(
        restaurant.id,
        container.querySelector('#dash-coupon-code').value,
        Number(container.querySelector('#dash-coupon-percent').value)
      );
      showToast(`✓ Cupom ${coupon.code} criado.`);
      renderAdminDashboard(container, navigateTo);
    }));

    const passwordForm = container.querySelector('#admin-password-form');
    const confirmPassword = container.querySelector('#dash-confirm-password');
    confirmPassword?.addEventListener('input', () => confirmPassword.setCustomValidity(''));
    passwordForm?.addEventListener('submit', asyncAction(async () => {
      const newPassword = container.querySelector('#dash-new-password').value;
      if (confirmPassword.value !== newPassword) {
        confirmPassword.setCustomValidity('As senhas não conferem.');
        confirmPassword.reportValidity();
        return;
      }
      await store.changePassword(container.querySelector('#dash-current-password').value, newPassword);
      passwordForm.reset();
      showToast('✓ Senha alterada. Os outros aparelhos foram desconectados.');
    }));

    container.querySelectorAll('.btn-dash-toggle-coupon').forEach(btn => {
      btn.addEventListener('click', asyncAction(async () => {
        const active = btn.dataset.active !== 'true';
        await store.setCouponActive(btn.dataset.id, active);
        showToast(active ? 'Cupom ativado.' : 'Cupom pausado.');
        renderAdminDashboard(container, navigateTo);
      }));
    });

    container.querySelectorAll('.btn-dash-delete-coupon').forEach(btn => {
      btn.addEventListener('click', asyncAction(async () => {
        if (confirm('Deseja realmente excluir este cupom?')) {
          await store.deleteCoupon(btn.dataset.id);
          showToast('Cupom excluído.');
          renderAdminDashboard(container, navigateTo);
        }
      }));
    });
  }

  // Aba 2: Menu CRUD
  if (activeAdminTab === 'menu') {
    container.querySelector('#btn-admin-add-product')?.addEventListener('click', () => {
      editingProductId = null;
      isProductModalOpen = true;
      renderAdminDashboard(container, navigateTo);
    });

    container.querySelectorAll('.btn-dash-edit-prod').forEach(btn => {
      btn.addEventListener('click', () => {
        editingProductId = btn.dataset.id;
        isProductModalOpen = true;
        renderAdminDashboard(container, navigateTo);
      });
    });

    container.querySelectorAll('.btn-dash-delete-prod').forEach(btn => {
      btn.addEventListener('click', asyncAction(async () => {
        const id = btn.dataset.id;
        if (confirm('Deseja realmente remover este prato do seu cardápio?')) {
          await store.deleteProduct(id);
          showToast('Prato removido.');
          renderAdminDashboard(container, navigateTo);
        }
      }));
    });
  }

  // Aba 3: Estoque
  if (activeAdminTab === 'stock') {
    container.querySelectorAll('.dash-stock-toggle').forEach(input => {
      input.addEventListener('change', asyncAction(async () => {
        const id = input.dataset.id;
        try { await store.toggleStock(id); }
        catch (error) { input.checked = !input.checked; throw error; }
        const prod = store.products.find(p => p.id === id);
        showToast(`${prod.name}: ${prod.available ? 'Em estoque' : 'Marcado como ESGOTADO'}`);
        renderAdminDashboard(container, navigateTo);
      }));
    });
  }

  // Aba 4: QR Code
  if (activeAdminTab === 'qrcode') {
    const canvas = container.querySelector('#dash-qr-canvas');
    if (canvas) {
      const menuUrl = restaurantMenuUrl(restaurant.slug);
      drawQrCode(canvas, menuUrl, 200);
    }

    container.querySelector('#btn-dash-print-tent')?.addEventListener('click', () => {
      window.print();
    });

  }

  // Modal de Produto
  if (isProductModalOpen) {
    container.querySelector('#btn-close-prod-modal')?.addEventListener('click', () => {
      isProductModalOpen = false;
      renderAdminDashboard(container, navigateTo);
    });

    container.querySelector('#modal-product-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-product-overlay') {
        isProductModalOpen = false;
        renderAdminDashboard(container, navigateTo);
      }
    });

    container.querySelector('#btn-cancel-modal-prod')?.addEventListener('click', () => {
      isProductModalOpen = false;
      renderAdminDashboard(container, navigateTo);
    });

    container.querySelectorAll('.btn-quick-photo').forEach(tag => {
      tag.addEventListener('click', () => {
        const input = container.querySelector('#m-prod-image');
        if (input) input.value = tag.dataset.url;
      });
    });

    const productForm = container.querySelector('#dash-product-form');
    if (productForm) attachProductOptionsEditor(productForm);
    productForm?.addEventListener('submit', asyncAction(async (e) => {
      e.preventDefault();
      const type = container.querySelector('#m-prod-customizable').value;
      const productData = {
        restaurantId: restaurant.id,
        name: container.querySelector('#m-prod-name').value,
        category: container.querySelector('#m-prod-category').value,
        price: parseFloat(container.querySelector('#m-prod-price').value) || 0,
        description: container.querySelector('#m-prod-desc').value,
        image: container.querySelector('#m-prod-image').value,
        badge: container.querySelector('#m-prod-badge').value,
        isCustomizable: type !== 'direct',
        optionGroups: type === 'custom' ? readProductOptions(e.currentTarget) : null
      };

      if (editingProductId) {
        await store.updateProduct(editingProductId, productData);
        showToast('✓ Prato atualizado no cardápio!');
      } else {
        await store.addProduct(productData);
        showToast('✓ Novo prato cadastrado no cardápio!');
      }

      isProductModalOpen = false;
      renderAdminDashboard(container, navigateTo);
    }));
  }
}

// O relatório é calculado no servidor; descarta a resposta se o período ou a tela mudaram no meio do caminho.
export async function refreshAdminPerformance(container) {
  const panel = container?.querySelector('#performance-report');
  const owner = store.getLoggedRestaurant();
  if (!panel || !owner) return;
  const period = () => Number(panel.querySelector('#performance-period').value);
  const days = period();
  try {
    const report = await store.getPerformance(owner.id, days);
    if (panel.isConnected && period() === days) {
      updatePerformance(panel, report);
      notifyRender();
    }
  } catch (error) {
    const results = panel.querySelector('[data-performance-results]');
    if (panel.isConnected && !results.dataset.signature) results.textContent = error.message;
  }
}
