import { menuIcon } from '../menu-icons.js';
import { store } from '../store.js';

const sections = new Map([
  ['performance', ['Desempenho', 'clock']],
  ['branding', ['Marca e configurações', 'store']],
  ['menu', ['Catálogo', 'bag']],
  ['stock', ['Disponibilidade', 'check']],
  ['qrcode', ['QR Code e display', 'pin']]
]);

function composeAdmin(view) {
  const nav = view.querySelector('.owner-tabs-nav');
  const content = view.querySelector('.owner-card-panel, #performance-report');
  if (!nav || !content) return;
  const focusedTab = nav.contains(document.activeElement) ? document.activeElement : null;
  const shell = document.createElement('div');
  shell.className = 'p4-admin-shell';
  const work = document.createElement('div');
  work.className = 'p4-admin-work';
  const sidebar = document.createElement('aside');
  sidebar.className = 'p4-admin-sidebar';
  const brandLink = document.createElement('a');
  brandLink.href = '#/plataforma';
  brandLink.innerHTML = '<img width="32" height="32" src="/assets/mascote_flow.jpg" alt=""> MarmitaFlow';
  sidebar.append(brandLink, nav);

  const heading = view.querySelector('.admin-topbar-title h1');
  const label = document.createElement('p');
  label.className = 'p4-kicker';
  label.textContent = 'Área de gestão';
  heading.parentElement.before(label);
  const chosen = nav.querySelector('button.active');
  for (const button of nav.querySelectorAll('.owner-tab-item')) {
    const [text, icon] = sections.get(button.dataset.tab);
    button.innerHTML = menuIcon(icon) + '<span>' + text + '</span>';
  }
  nav.setAttribute('role','navigation');
  nav.setAttribute('aria-label','Ferramentas do restaurante');

  const metrics = view.querySelector('.admin-metrics-grid');
  const received = metrics.querySelectorAll('.metric-label');
  received[1].textContent = 'Total em pedidos simulados';
  const owner = store.getLoggedRestaurant();
  const tableTent = view.querySelector('#admin-table-tent');
  if (tableTent && owner) tableTent.style.setProperty('--p4-tent-accent', owner.primaryColor);
  const orders = owner ? store.getOrdersByRestaurant(owner.id) : [];
  const counts = ['recebido','preparo','pronto','entregue'].map(status => orders.filter(order => order.status === status).length);
  const status = document.createElement('section');
  status.className = 'p4-order-mix';
  status.hidden = chosen?.dataset.tab === 'performance';
  status.setAttribute('aria-label','Pedidos por etapa');
  status.innerHTML = '<h2>Pedidos por etapa</h2><div class="p4-mix-bar" aria-hidden="true"></div><ul></ul>';
  const bar = status.querySelector('.p4-mix-bar');
  const list = status.querySelector('ul');
  for (const [index, name] of ['Recebidos','Em preparo','Prontos','Entregues'].entries()) {
    if (counts[index]) {
      const segment = document.createElement('span');
      segment.style.flexGrow = counts[index];
      segment.dataset.stage = index;
      bar.append(segment);
    }
    const item = document.createElement('li');
    item.dataset.stage = index;
    item.textContent = name + ' · ' + counts[index];
    list.append(item);
  }
  const sectionTitle = document.createElement('h2');
  sectionTitle.className = 'p4-work-title';
  sectionTitle.textContent = sections.get(chosen?.dataset.tab || 'branding')[0];
  shell.append(sidebar, work);
  view.prepend(shell);
  work.append(view.querySelector('.admin-topbar'), metrics, status, view.querySelector('.restaurant-share-panel'));
  if (chosen?.dataset.tab !== 'performance') work.append(sectionTitle);
  work.append(content);
  focusedTab?.focus({ preventScroll: true });
}

function composeKitchen(view) {
  const columns = [...view.querySelectorAll('.kds-column')];
  if (!columns.length) return;
  const heading = view.querySelector('.kds-title-group h1');
  const name = heading.textContent.replace(/^Cozinha · /, '');
  heading.textContent = 'Fila da cozinha';
  const label = document.createElement('p');
  label.className = 'p4-kicker';
  label.textContent = name;
  heading.before(label);
  const controls = document.createElement('nav');
  controls.className = 'p4-kds-jumps';
  controls.setAttribute('aria-label','Ir para etapa da cozinha');
  columns.forEach((column, index) => {
    column.id = 'p4-kds-stage-' + index;
    column.dataset.stage = index;
    const header = column.querySelector('.kds-col-header');
    const heading = header.firstElementChild;
    heading.textContent = ['Recebidos','Em preparo','Prontos para expedição'][index];
    const shortcut = document.createElement('button');
    shortcut.type = 'button';
    shortcut.textContent = heading.textContent + ' · ' + header.lastElementChild.textContent.trim();
    shortcut.onclick = () => column.scrollIntoView({ block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    controls.append(shortcut);
  });
  view.querySelector('.kds-columns-grid').before(controls);
}

export function composeOperation(view, route) {
  if (route === 'admin') composeAdmin(view);
  if (route === 'cozinha') composeKitchen(view);
}
