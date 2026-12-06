// MarmitaFlow - Cozinha Inteligente (KDS) por Restaurante
// A casca da tela é desenhada uma vez; a cada atualização só os contadores e as comandas que
// mudaram são trocados, para não perder foco, rolagem e checkbox em uso a cada sincronização.
import { menuIcon } from '../menu-icons.js';
import { store } from '../store.js';
import { sounds } from '../audio.js';
import { asyncAction, escapeHTML } from '../ui.js';
import { notifyRender } from '../render-hooks.js';
import { optionSummaryMarkup } from './ProductOptionsMenu.js';

const STAGES = [
  { status: 'recebido', title: 'Recebidos', pill: 'Pendentes', headerClass: 'col-recebido',
    empty: `<div class="kds-empty kv-s1" >
      <div class="kds-empty-icon">${menuIcon('clock')}</div>
      <div>Aguardando novos pedidos...</div>
      <div class="kv-s2">Faça um pedido no cardápio de {name} para vê-lo chegar aqui!</div>
    </div>` },
  { status: 'preparo', title: 'Em preparo', pill: 'Preparando', headerClass: 'col-preparo',
    empty: `<div class="kds-empty kv-s1" >
      <div class="kds-empty-icon">${menuIcon('store')}</div>
      <div>Nenhuma marmita sendo montada no momento.</div>
    </div>` },
  { status: 'pronto', title: 'Prontos para expedição', pill: '✓ Prontos', headerClass: 'col-pronto',
    empty: `<div class="kds-empty kv-s1" >
      <div class="kds-empty-icon">${menuIcon('truck')}</div>
      <div>Nenhum pedido aguardando saída.</div>
    </div>` }
];

// Alvo de foco de uma ação em andamento, por tela da cozinha.
const pendingFocus = new WeakMap();

export function renderKitchenView(...args) {
  paintKitchenView(...args);
  notifyRender();
}

function paintKitchenView(container, navigateTo, slug = 'marmita-flow') {
  const restaurant = store.getRestaurantBySlug(slug);
  if (!restaurant) {
    navigateTo('plataforma');
    return;
  }

  let view = container.firstElementChild;
  if (!view?.matches('.kds-container') || view.dataset.restaurantId !== restaurant.id) {
    container.innerHTML = kitchenShellHtml(restaurant);
    view = container.firstElementChild;
    attachKDSEvents(view, slug, navigateTo);
  }
  updateKitchen(view, restaurant);
}

function kitchenShellHtml(restaurant) {
  return `
    <div class="kds-container" data-restaurant-id="${escapeHTML(restaurant.id)}">

      <!-- Cabeçalho do KDS -->
      <div class="kds-header">
        <div class="kds-title-group">
          <div class="kv-s3">
            <button class="btn-secondary kv-s4" id="btn-back-from-kds" >
              ← Voltar ao Painel
            </button>
            <p class="p4-kicker">${escapeHTML(restaurant.name)}</p>
            <h1>Fila da cozinha</h1>
          </div>
          <p>Comandas em tempo real para produção e expedição com checklist de montagem.</p>
        </div>

        <div class="kv-s5">
          <div class="kds-stats-strip">
            ${STAGES.map(stage => `<span class="kds-stat-pill" data-stage="${stage.status}">${stage.pill}: <span data-count="${stage.status}">0</span></span>`).join('')}
          </div>

          <button class="btn-secondary kv-s6" id="btn-sound-test" >
            Testar Sinal Sonoro
          </button>
        </div>
      </div>

      <nav class="p4-kds-jumps" aria-label="Ir para etapa da cozinha">
        ${STAGES.map((stage, index) => `<button type="button" data-jump="${index}">${stage.title} · <span data-count="${stage.status}">0</span></button>`).join('')}
      </nav>

      <!-- Colunas do KDS -->
      <div class="kds-columns-grid">
        ${STAGES.map((stage, index) => `
        <div class="kds-column" id="p4-kds-stage-${index}" data-stage="${index}">
          <div class="kds-col-header ${stage.headerClass}">
            <span>${stage.title}</span>
            <span data-count="${stage.status}" class="kv-s7">0</span>
          </div>
          <div class="kds-orders-list" data-status="${stage.status}"></div>
        </div>`).join('')}
      </div>

      <!-- Rodapé -->
      <div class="kv-s8">
        <span>Pedidos entregues com sucesso hoje: <strong data-total="entregue">0</strong></span>
        <span>✕ Cancelados: <strong data-total="cancelado">0</strong></span>
      </div>

    </div>
  `;
}

function updateKitchen(view, restaurant) {
  const orders = store.getOrdersByRestaurant(restaurant.id);
  // O estado só traz os últimos pedidos concluídos: os totais do rodapé vêm agregados do histórico inteiro.
  const { counts } = store.getOrderStats(restaurant.id);

  // Guarda o que estava focado numa comanda, para devolver o foco se ela for redesenhada ou mudar de coluna.
  const focused = document.activeElement;
  const focusedTicket = view.contains(focused) ? focused.closest('.kds-order-ticket') : null;
  // Um controle desativado durante a ação perde o foco: nesse caso vale o alvo guardado por run().
  const focusTarget = (focusedTicket && { orderId: focusedTicket.dataset.orderId, key: focused.dataset.key }) || pendingFocus.get(view);
  pendingFocus.delete(view);

  for (const stage of STAGES) {
    const stageOrders = orders.filter(order => order.status === stage.status);
    setText(view, `[data-count="${stage.status}"]`, String(stageOrders.length));
    syncTickets(view.querySelector(`.kds-orders-list[data-status="${stage.status}"]`), stageOrders, stage, restaurant);
  }
  setText(view, '[data-total="entregue"]', String(counts.entregue || 0));
  setText(view, '[data-total="cancelado"]', String(counts.cancelado || 0));

  if (focusTarget && !view.contains(document.activeElement)) {
    const ticket = view.querySelector(`.kds-order-ticket[data-order-id="${CSS.escape(focusTarget.orderId)}"]`);
    const control = focusTarget.key && ticket?.querySelector(`[data-key="${focusTarget.key}"]`);
    (control && !control.disabled ? control : ticket)?.focus({ preventScroll: true });
  }
}

function setText(view, selector, text) {
  view.querySelectorAll(selector).forEach(element => {
    if (element.textContent !== text) element.textContent = text;
  });
}

function syncTickets(list, orders, stage, restaurant) {
  if (!orders.length) {
    if (!list.querySelector('.kds-empty')) list.innerHTML = stage.empty.replace('{name}', escapeHTML(restaurant.name));
    return;
  }
  list.querySelector('.kds-empty')?.remove();

  const current = new Map([...list.children].map(element => [element.dataset.orderId, element]));
  orders.forEach((order, index) => {
    let ticket = current.get(order.id);
    current.delete(order.id);
    if (!ticket || ticket.dataset.sig !== JSON.stringify(order)) {
      const fresh = ticketElement(order, stage.status);
      if (ticket) ticket.replaceWith(fresh);
      ticket = fresh;
    } else {
      const time = ticket.querySelector('.ticket-time');
      const label = elapsedLabel(order);
      if (time.textContent !== label) time.textContent = label;
    }
    if (list.children[index] !== ticket) list.insertBefore(ticket, list.children[index] || null);
  });
  current.forEach(ticket => ticket.remove());
}

function ticketElement(order, status) {
  const template = document.createElement('template');
  template.innerHTML = renderOrderTicketHtml(order, status).trim();
  return template.content.firstElementChild;
}

function elapsedLabel(order) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(order.createdAt).getTime()) / 60000));
  return `há ${minutes} min`;
}

function renderOrderTicketHtml(order, currentStatus) {
  const checklist = order.checklist || {};
  const checklistComplete = store.isOrderChecklistComplete(order);
  const checkedCount = order.items.filter((_, index) => checklist[index] === true).length;

  return `
    <div class="kds-order-ticket" tabindex="-1" data-order-id="${order.id}" data-sig="${escapeHTML(JSON.stringify(order))}">
      <div class="ticket-header">
        <div>
          <span class="ticket-number">#${order.orderNumber}</span>
          <span class="kv-s9">
            ${escapeHTML(order.paymentMethod)} · Simulado
          </span>
        </div>
        <div class="ticket-time">${elapsedLabel(order)}</div>
      </div>

      <div class="ticket-customer-name">
        ${escapeHTML(order.customerName)}
      </div>
      <div class="ticket-delivery-address">
        ${escapeHTML(order.address)}
      </div>

      <!-- Itens do Pedido -->
      <div class="ticket-items-box">
        ${order.items.map((item, idx) => {
          const isChecked = !!checklist[idx];
          return `
            <div class="ticket-item-row">
              <div class="ticket-item-title">
                ${item.qty}x ${escapeHTML(item.productName)}
              </div>

              ${item.size ? `<div class="ticket-item-specs"><strong>Tamanho:</strong> ${escapeHTML(item.size.replace(/^Tamanho\s+/i, ''))}</div>` : ''}
              ${item.protein ? `<div class="ticket-item-specs"><strong>Proteína:</strong> ${escapeHTML(item.protein)}</div>` : ''}
              ${item.base ? `<div class="ticket-item-specs"><strong>Base:</strong> ${escapeHTML(item.base)} / ${escapeHTML(item.beans || '')}</div>` : ''}
              ${item.sides && item.sides.length > 0 ? `
                <div class="ticket-item-specs"><strong>Guarnições:</strong> ${escapeHTML(item.sides.join(', '))}</div>
              ` : ''}
              ${item.addons && item.addons.length > 0 ? `
                <div class="ticket-item-specs kv-s10" ><strong>Adicionais:</strong> ${escapeHTML(item.addons.join(', '))}</div>
              ` : ''}
              ${optionSummaryMarkup(item.optionSummary, 'ticket-item-specs')}
              ${item.notes ? `
                <div class="ticket-item-notes">
                  Obs: ${escapeHTML(item.notes)}
                </div>
              ` : ''}

              <!-- Checklist -->
              <label class="ticket-checklist-row">
                <input 
                  type="checkbox" 
                  class="kds-check-item"
                  data-key="check-${idx}"
                  data-order-id="${order.id}"
                  data-item-idx="${idx}"
                  ${isChecked ? 'checked' : ''} 
                  ${currentStatus === 'entregue' ? 'disabled' : ''}
                />
                <span class="${isChecked ? 'is-checked' : ''}">
                  ${isChecked ? '✓ Conferido na embalagem' : 'Conferir item na marmita'}
                </span>
              </label>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Botões de Avanço -->
      <div class="ticket-actions-bar">
        <p class="checklist-progress" role="status">${checkedCount} de ${order.items.length} itens conferidos${!checklistComplete && currentStatus === 'pronto' ? ' · Confira todos os itens para despachar.' : ''}</p>
        ${currentStatus === 'recebido' ? `
          <button class="btn-kds-action btn-kds-orange btn-advance-order" data-key="advance" data-id="${order.id}" data-next="preparo">
            Iniciar Preparo
          </button>
        ` : ''}

        ${currentStatus === 'preparo' ? `
          <button class="btn-kds-action btn-kds-blue btn-advance-order" data-key="advance" data-id="${order.id}" data-next="pronto">
            Pronto p/ Entrega
          </button>
        ` : ''}

        ${currentStatus === 'pronto' ? `
          <button class="btn-kds-action btn-kds-green btn-advance-order" data-key="advance" data-id="${order.id}" data-next="entregue" ${!checklistComplete ? 'disabled' : ''}>
            Despachado / Concluir
          </button>
        ` : ''}

        <button class="btn-kds-cancel btn-cancel-order" type="button" data-key="cancel" data-id="${order.id}" data-number="${order.orderNumber}">
          Cancelar pedido
        </button>
      </div>
    </div>
  `;
}

function attachKDSEvents(view, slug, navigateTo) {
  // Eventos delegados na casca: as comandas trocadas não precisam ser religadas.
  // asyncAction recebe o botão como alvo para desabilitá-lo enquanto o pedido é salvo.
  const run = (control, action) => {
    const ticket = control.closest('.kds-order-ticket');
    if (ticket && document.activeElement === control) pendingFocus.set(view, { orderId: ticket.dataset.orderId, key: control.dataset.key });
    return asyncAction(action)({ type: 'click', currentTarget: control });
  };
  const showError = (element, error) => {
    const progress = element.closest('.kds-order-ticket')?.querySelector('.checklist-progress');
    if (progress) progress.textContent = error.message;
  };
  const refresh = () => {
    if (view.isConnected) renderKitchenView(view.parentElement, navigateTo, slug);
  };

  view.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !view.contains(button)) return;

    if (button.id === 'btn-back-from-kds') {
      navigateTo(store.auth.loggedIn ? 'admin' : 'plataforma');
    } else if (button.id === 'btn-sound-test') {
      sounds.playNewOrderSound();
    } else if (button.dataset.jump) {
      view.querySelector(`#p4-kds-stage-${button.dataset.jump}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    } else if (button.matches('.btn-advance-order')) {
      run(button, async () => {
        try {
          await store.updateOrderStatus(button.dataset.id, button.dataset.next);
        } catch (error) {
          showError(button, error);
          return;
        }
        refresh();
      });
    } else if (button.matches('.btn-cancel-order')) {
      run(button, async () => {
        if (!confirm(`Cancelar o pedido #${button.dataset.number}? O cliente verá o pedido como cancelado.`)) return;
        try {
          await store.cancelOrder(button.dataset.id);
        } catch (error) {
          showError(button, error);
          return;
        }
        refresh();
      });
    }
  });

  view.addEventListener('change', event => {
    const checkbox = event.target.closest('.kds-check-item');
    if (!checkbox) return;
    run(checkbox, async () => {
      await store.toggleOrderChecklist(checkbox.dataset.orderId, parseInt(checkbox.dataset.itemIdx, 10));
      refresh();
    });
  });
}
