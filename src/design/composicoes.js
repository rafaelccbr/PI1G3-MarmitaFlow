import { menuIcon } from '../menu-icons.js';

import { composeColorPicker } from './seletor-cor.js';

function composeHome(home, previous) {
  const board = home.querySelector('.platform-board');
  const intro = board.querySelector('.platform-intro');
  const preview = board.querySelector('.platform-preview-tile');
  const proof = document.createElement('div');
  proof.className = 'p4-home-proofs';
  proof.append(board.querySelector('.platform-brand-tile'), board.querySelector('.platform-link-tile'));
  board.after(proof);
  proof.firstElementChild.querySelector('h2').textContent = 'Sua marca no cardápio';
  proof.lastElementChild.querySelector('h2').textContent = 'Pedidos por link e QR Code';
  board.dataset.enter = '';
  intro.querySelector('h1').innerHTML = 'Do cardápio<br><em>à cozinha.</em>';
  intro.querySelector('p').textContent = 'Publique o cardápio com a sua marca, receba pedidos e organize o preparo em um só lugar.';
  const category = document.createElement('p');
  category.className = 'p4-kicker';
  category.textContent = 'Plataforma de pedidos para restaurantes';
  intro.prepend(category);

  const stage = document.createElement('div');
  stage.className = 'p4-stage';
  stage.innerHTML = '<div class="p4-stage-tabs" role="group" aria-label="Prévia do produto">' +
    '<button type="button" aria-pressed="true" data-show="menu">Cardápio</button>' +
    '<button type="button" aria-pressed="false" data-show="kitchen">Cozinha</button></div>' +
    '<div class="p4-stage-views"></div>';
  preview.before(stage);
  const views = stage.querySelector('.p4-stage-views');
  const activeDemo = previous?.querySelector('[data-show][aria-pressed="true"]')?.dataset.show || 'menu';
  const name = previous?.querySelector('#preview-restaurant-name')?.value || '';
  if (name) {
    const input = preview.querySelector('#preview-restaurant-name');
    input.value = name;
    input.dispatchEvent(new Event('input'));
  }
  preview.dataset.demo = 'menu';
  views.append(preview);

  const previewKitchen = document.createElement('div');
  previewKitchen.className = 'p4-kitchen-demo';
  previewKitchen.dataset.demo = 'kitchen';
  previewKitchen.hidden = true;
  previewKitchen.innerHTML = '<div class="p4-demo-kds-head"><strong>Quadro de comandas</strong><span>Prévia de operação</span></div>' +
    '<ol><li><span>Recebido</span><b>#104</b><p>1 × Frango com legumes</p><small>Retirada no balcão</small></li>' +
    '<li><span>Em preparo</span><b>#103</b><p>2 × Feijoada completa</p><small>Entrega</small></li>' +
    '<li><span>Pronto</span><b>#102</b><p>1 × Marmita personalizada</p><small>Conferência para saída</small></li></ol>';
  views.append(previewKitchen);
  for (const tab of stage.querySelectorAll('[data-show]')) tab.setAttribute('aria-pressed', String(tab.dataset.show === activeDemo));
  for (const view of views.children) view.hidden = view.dataset.demo !== activeDemo;
  stage.addEventListener('click', event => {
    const button = event.target.closest('[data-show]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    for (const tab of stage.querySelectorAll('[data-show]')) tab.setAttribute('aria-pressed', String(tab === button));
    for (const view of views.children) view.hidden = view.dataset.demo !== button.dataset.show;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      views.querySelector(':scope > :not([hidden])').animate(
        [{ opacity: .65, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
        { duration: 175, easing: 'ease-out' }
      );
    }
  });

  home.querySelector('#platform-demo-title').textContent = 'Experimente o cardápio de demonstração';
  const operation = home.querySelector('.platform-operation');
  operation.querySelector('h2').textContent = 'Cada pedido encontra o próximo passo.';
  const list = operation.querySelector('.platform-feature-list');
  ['store','bag','check'].forEach((name, index) => list.children[index].insertAdjacentHTML('afterbegin', menuIcon(name)));
}

function composeMenu(menu) {
  const canvas = menu.querySelector('.site-cardapio-container');
  const search = canvas.querySelector('.restaurant-toolbar-sticky');
  const catalogue = canvas.querySelector('.menu-content-area');
  if (!search || !catalogue) return;
  const focused = document.activeElement;
  const bannerImage = canvas.querySelector('.restaurant-banner-image');
  if (bannerImage) {
    const media = document.createElement('div');
    media.className = 'p4-banner-media';
    bannerImage.before(media);
    media.append(bannerImage);
  }
  const layout = document.createElement('div');
  layout.className = 'p4-catalog-layout';
  search.before(layout);
  layout.append(search, catalogue);
  const title = document.createElement('h2');
  title.className = 'p4-categories-heading';
  title.textContent = 'Categorias';
  search.querySelector('nav').before(title);

  const masthead = canvas.querySelector('.menu-masthead');
  masthead.append(search.querySelector('#btn-top-cart'));
  if (menu.contains(focused) && focused !== document.activeElement) focused.focus({ preventScroll: true });
}

export function installCompositions(app) {
  const rendered = new WeakSet();
  const searchSelections = new WeakMap();
  let staff;
  let previousHome;

  // The shared views replace the current markup when filtering or switching sections.
  app.addEventListener('input', event => {
    const input = event.target;
    if (input.id === 'search-dishes-input') {
      searchSelections.set(event, [input.selectionStart, input.selectionEnd, input.selectionDirection]);
    }
  }, true);
  app.addEventListener('input', event => {
    const selection = searchSelections.get(event);
    if (selection) app.querySelector('#search-dishes-input')?.setSelectionRange(...selection);
  });
  app.addEventListener('click', event => {
    if (event.detail !== 0) return;
    const button = event.target.closest('.owner-tab-item, .cat-nav-btn, #btn-clear-search, #btn-reset-filters');
    if (!button) return;
    const { tab, cat } = button.dataset;
    const selector = tab ? `.owner-tab-item[data-tab="${CSS.escape(tab)}"]`
      : cat ? `.cat-nav-btn[data-cat="${CSS.escape(cat)}"]` : '#search-dishes-input';
    requestAnimationFrame(() => {
      if (!button.isConnected && document.activeElement === document.body) {
        app.querySelector(selector)?.focus({ preventScroll: true });
      }
    });
  }, true);

  function refresh() {
    const root = app.querySelector('#view-root');
    const view = root?.firstElementChild;
    if (!view || rendered.has(view)) return;
    const route = document.body.dataset.page;
    rendered.add(view);
    const colorPicker = view.querySelector('.color-picker-grid');
    if (colorPicker) composeColorPicker(colorPicker);
    if (route === 'plataforma' && view.matches('.platform-home')) {
      composeHome(view, previousHome);
      previousHome = view;
    } else previousHome = null;
    if (route === 'cardapio' && view.matches('.restaurant-site-wrapper')) composeMenu(view);
    if (route === 'admin' || route === 'cozinha') {
      staff ??= import('./operacao.js');
      staff.then(({ composeOperation }) => {
        if (view.isConnected) composeOperation(view, route);
      });
    }
  }
  new MutationObserver(refresh).observe(app, { childList: true, subtree: true });
  refresh();
}
