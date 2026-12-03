import { applyThemeRoles, clearThemeRoles, themeRoles } from './tema.js';

const types = new Map([
  ['modal-customization-overlay', 'montagem'],
  ['modal-cart-overlay', 'sacola'],
  ['modal-checkout-overlay', 'checkout'],
  ['modal-tracker-overlay', 'acompanhamento']
]);

const stepNames = ['Sacola', 'Dados e pagamento', 'Acompanhar'];
const darkMode = matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 720px)');
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const ease = 'cubic-bezier(.22, 1, .36, 1)';
const selector = '.modal-overlay:is(#modal-customization-overlay, #modal-cart-overlay, #modal-checkout-overlay, #modal-tracker-overlay)';

function controlKey(target) {
  if (!(target instanceof Element)) return '';
  const button = target.closest('button') || target.closest('.dish-card')?.querySelector('.btn-add-dish');
  const control = button || target.closest('input, textarea, select, a');
  if (control?.id) return '#' + CSS.escape(control.id);
  if (control?.matches('.btn-add-dish[data-id], .qty-btn[data-id]')) {
    const action = control.dataset.action ? '[data-action="' + CSS.escape(control.dataset.action) + '"]' : '';
    return '.' + (control.matches('.qty-btn') ? 'qty-btn' : 'btn-add-dish') +
      '[data-id="' + CSS.escape(control.dataset.id) + '"]' + action;
  }
  return '';
}

function addProgress(overlay, type) {
  if (type === 'montagem') return;
  const body = overlay.querySelector('.modal-scroll-body');
  const existing = body.querySelector('.purchase-steps');
  const steps = existing || document.createElement('ol');
  steps.className = 'purchase-steps';
  steps.setAttribute('aria-label', 'Etapas do pedido');
  const current = ['sacola', 'checkout', 'acompanhamento'].indexOf(type);
  steps.innerHTML = stepNames.map((name, index) =>
    '<li' + (index === current ? ' aria-current="step"' : '') +
    '><span aria-hidden="true">' + (index + 1) + '</span>' + name + '</li>'
  ).join('');
  overlay.querySelector('.modal-header-bar').after(steps);
}

function pinCheckout(overlay, previous) {
  const footer = document.createElement('div');
  footer.className = 'modal-footer-bar mf-checkout-footer';
  const total = document.createElement('div');
  total.className = 'cart-footer-total';
  const label = document.createElement('span');
  label.textContent = 'Total simulado';
  const value = document.createElement('strong');
  value.textContent = currency.format(Number(overlay.dataset.total));
  total.append(label, value);
  const pix = overlay.querySelector('#btn-simulate-pix-paid');
  const card = overlay.querySelector('#btn-simulate-card-paid');
  pix.textContent = 'Simular pagamento Pix';
  card.textContent = 'Simular pagamento no cartão';
  footer.append(total, pix, card);
  overlay.firstElementChild.append(footer);
  const summary = previous?.querySelector('.cart-summary-box');
  if (summary) {
    const detail = document.createElement('details');
    detail.className = 'p4-checkout-summary';
    detail.open = !compact.matches;
    const heading = document.createElement('summary');
    heading.textContent = 'Resumo financeiro';
    detail.append(heading, summary.cloneNode(true));
    overlay.querySelector('.demo-notice').after(detail);
  }
}

function layoutBuilder(overlay) {
  const scroll = overlay.querySelector('.modal-scroll-body');
  const description = scroll.querySelector('.selection-description');
  const id = CSS.escape(overlay.dataset.productId);
  const dish = document.querySelector(`.dish-card[data-id="${id}"]`);
  const source = dish?.querySelector('img') || document.querySelector('.restaurant-banner-image');
  const visual = document.createElement('aside');
  visual.className = 'p4-builder-visual';
  if (source) {
    const image = source.cloneNode(false);
    image.loading = 'eager';
    visual.append(image);
  }
  visual.append(description);
  const workspace = document.createElement('div');
  workspace.className = 'p4-builder-workspace';
  scroll.before(workspace);
  workspace.append(visual, scroll);
}

function layoutTracker(overlay) {
  const body = overlay.querySelector('.modal-scroll-body');
  const rows = body.firstElementChild;
  const steps = document.createElement('ol');
  steps.className = 'p4-tracker';
  steps.setAttribute('aria-label', 'Progresso do pedido');
  const entries = [...rows.children];
  const current = entries.findIndex(row => row.children[1].firstElementChild.querySelector('span'));
  entries.forEach((entry, index) => {
    const step = document.createElement('li');
    const marker = document.createElement('span');
    marker.className = 'p4-tracker-node';
    marker.textContent = index < current ? '✓' : String(index + 1);
    marker.setAttribute('aria-hidden','true');
    if (index <= current) step.dataset.reached = '';
    if (index === current) step.setAttribute('aria-current','step');
    const content = entry.children[1];
    if (index === 2) {
      content.firstElementChild.firstChild.textContent = 'Pronto para expedição ';
      content.lastElementChild.textContent = 'O preparo terminou. A cozinha confere os itens antes da saída.';
    }
    step.append(marker, content);
    steps.append(step);
  });
  rows.replaceWith(steps);
}

function synchronizeControls(overlay) {
  for (const button of overlay.querySelectorAll('.qty-btn')) {
    const dish = button.closest('.cart-item-card')?.querySelector('.cart-item-title')?.textContent.trim();
    const action = button.dataset.action === 'increase' ? 'Adicionar uma unidade' : 'Remover uma unidade';
    button.setAttribute('aria-label', dish ? action + ' de ' + dish : action);
  }
  for (const button of overlay.querySelectorAll('.order-type-btn')) {
    button.setAttribute('aria-pressed', String(button.classList.contains('active')));
  }
  if (types.get(overlay.id) !== 'checkout') return;
  const isCard = overlay.querySelector('#checkout-card-box').style.display !== 'none';
  overlay.querySelector('#btn-tab-pix').setAttribute('aria-pressed', String(!isCard));
  overlay.querySelector('#btn-tab-card').setAttribute('aria-pressed', String(isCard));
  overlay.querySelector('#btn-simulate-pix-paid').hidden = isCard;
  overlay.querySelector('#btn-simulate-card-paid').hidden = !isCard;
}

function animate(node, frames, duration) {
  if (reducedMotion.matches) return null;
  return node.animate(frames, { duration, easing: ease });
}

export function installPurchasePanels(app) {
  const backdrop = document.createElement('div');
  backdrop.className = 'mf-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  document.body.append(backdrop);

  let active;
  let exiting;
  let opening;
  let exitOffset = 'none';
  let lastTrigger = '';
  let focused = '';
  let scrollTop = 0;
  let expanded = false;
  let paletteKey = '';
  let roles;

  function expandPanel(overlay, toggle) {
    const panel = overlay.firstElementChild;
    const from = panel.getBoundingClientRect().top;
    expanded = !expanded;
    overlay.toggleAttribute('data-expanded', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Recolher painel' : 'Expandir painel');
    const offset = from - panel.getBoundingClientRect().top;
    if (offset) animate(panel, [{ transform: 'translateY(' + offset + 'px)' }, { transform: 'none' }], 260);
  }

  function preparePanel(overlay, type, previous) {
    overlay.dataset.purchaseLayer = type;
    overlay.toggleAttribute('data-expanded', expanded);
    const heading = overlay.querySelector('.modal-header-bar h3');
    heading.id = 'mf-purchase-heading';
    overlay.setAttribute('aria-labelledby', heading.id);
    const body = overlay.querySelector('.modal-scroll-body');
    body.id = 'mf-purchase-content';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'mf-expand-panel';
    toggle.id = 'mf-expand-panel';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-controls', body.id);
    toggle.setAttribute('aria-label', expanded ? 'Recolher painel' : 'Expandir painel');
    toggle.onclick = () => expandPanel(overlay, toggle);
    overlay.querySelector('.modal-header-bar').after(toggle);
    addProgress(overlay, type);
    if (type === 'checkout') pinCheckout(overlay, previous);
    if (type === 'montagem') layoutBuilder(overlay);
    if (type === 'acompanhamento') layoutTracker(overlay);
    synchronizeControls(overlay);
    body.addEventListener('scroll', () => { scrollTop = body.scrollTop; }, { passive: true });
    return body;
  }

  function discardExit() {
    exiting?.remove();
    exiting = null;
  }

  function exitPanel(previous) {
    if (reducedMotion.matches) return;
    discardExit();
    exiting = previous;
    const panel = previous.firstElementChild;
    const offset = exitOffset;
    opening?.cancel();
    previous.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    previous.removeAttribute('id');
    previous.setAttribute('aria-hidden', 'true');
    previous.setAttribute('data-exiting', '');
    previous.inert = true;
    applyThemeRoles(previous, roles);
    document.body.append(previous);
    const builder = previous.dataset.purchaseLayer === 'montagem' && !compact.matches;
    const finish = builder ? 'translateY(14px) scale(.985)' : compact.matches ? 'translateY(100%)' : 'translateX(100%)';
    const animation = animate(panel, [{ transform: offset, opacity: 1 }, { transform: finish, opacity: builder ? 0 : 1 }], 220);
    const cleanup = () => {
      previous.remove();
      if (exiting === previous) exiting = null;
    };
    if (animation) animation.finished.then(cleanup, cleanup);
    else cleanup();
  }

  function reconcile() {
    const root = app.querySelector('#view-root');
    if (!root) return;
    const consumer = document.body.dataset.page === 'cardapio';
    root.toggleAttribute('data-mf-consumer', consumer);
    if (consumer) {
      const primary = root.style.getPropertyValue('--color-primary').trim();
      const secondary = root.style.getPropertyValue('--color-secondary').trim();
      const key = [primary, secondary, darkMode.matches].join('/');
      if (key !== paletteKey) {
        roles = themeRoles(primary, secondary, darkMode.matches);
        applyThemeRoles(root, roles);
        paletteKey = key;
      }
    } else if (paletteKey) {
      clearThemeRoles(root);
      paletteKey = '';
    }

    const next = consumer ? root.querySelector(selector) : null;
    const menu = root.querySelector('.restaurant-site-wrapper');
    if (menu) menu.inert = Boolean(next);
    if (next === active) return;
    const previous = active;
    const sameStage = previous?.id === next?.id;
    active = next;
    if (!next) {
      document.body.removeAttribute('data-purchase-open');
      if (previous && consumer) {
        exitPanel(previous);
        requestAnimationFrame(() => {
          if (active || document.body.dataset.page !== 'cardapio') return;
          const target = (lastTrigger && root.querySelector(lastTrigger)) || root.querySelector('#btn-top-cart');
          target?.focus({ preventScroll: true });
        });
      } else discardExit();
      expanded = false;
      focused = '';
      scrollTop = 0;
      return;
    }

    discardExit();
    if (!previous) exitOffset = 'none';
    document.body.setAttribute('data-purchase-open', '');
    const previousScroll = scrollTop;
    if (!sameStage) scrollTop = 0;
    const body = preparePanel(next, types.get(next.id), previous);
    const panel = next.firstElementChild;
    if (!previous) {
      const builder = next.dataset.purchaseLayer === 'montagem' && !compact.matches;
      const from = builder ? 'translateY(14px) scale(.985)' : compact.matches ? 'translateY(100%)' : 'translateX(100%)';
      opening = animate(panel, [{ transform: from, opacity: builder ? .2 : 1 }, { transform: 'none', opacity: 1 }], builder ? 240 : 305);
    } else if (!sameStage) {
      const from = compact.matches ? 'translateY(12px)' : 'translateX(12px)';
      for (const section of panel.querySelectorAll('.modal-header-bar, .modal-scroll-body, .modal-footer-bar')) {
        animate(section, [{ opacity: .65, transform: from }, { opacity: 1, transform: 'none' }], 190);
      }
    } else body.scrollTop = previousScroll;
    const focusTarget = sameStage && focused ? next.querySelector(focused) : null;
    (focusTarget || next.querySelector('.modal-close-btn'))?.focus({ preventScroll: true });
  }

  app.addEventListener('focusin', event => {
    if (active?.contains(event.target)) {
      const key = controlKey(event.target);
      if (key && !event.target.matches('.modal-close-btn')) focused = key;
    }
  });
  app.addEventListener('click', event => {
    if (!active && document.body.dataset.page === 'cardapio') {
      lastTrigger = controlKey(event.target) || lastTrigger;
    }

    if (active && (event.target === active || event.target.closest('.modal-close-btn'))) {
      exitOffset = getComputedStyle(active.firstElementChild).transform;
    }
  }, true);
  app.addEventListener('click', event => {
    if (active && event.target.closest('#btn-tab-pix, #btn-tab-card')) synchronizeControls(active);
  });
  new MutationObserver(reconcile).observe(app, { childList: true, subtree: true });
  new MutationObserver(() => {
    const notice = document.querySelector('body > .toast-notice');
    const footer = app.querySelector(selector)?.querySelector('.modal-footer-bar');
    if (notice && footer) footer.before(notice);
  }).observe(document.body, { childList: true });
  darkMode.addEventListener('change', reconcile);
  reconcile();
}
