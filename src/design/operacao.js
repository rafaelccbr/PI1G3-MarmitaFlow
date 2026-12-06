import { menuIcon } from '../menu-icons.js';
import { store } from '../store.js';
import { imageAttrs } from '../ui.js';

const sections = new Map([
  ['performance', ['Desempenho', 'clock']],
  ['branding', ['Marca e configurações', 'store']],
  ['menu', ['Catálogo', 'bag']],
  ['stock', ['Disponibilidade', 'check']],
  ['qrcode', ['QR Code e display', 'pin']]
]);

function composeAdmin(view) {
  const nav = view.querySelector('.owner-tabs-nav');
  // Uma aba pode ter mais de um card (ex.: Marca e cupons); todos vão para a área de trabalho.
  const content = view.querySelectorAll('.owner-card-panel, #performance-report');
  if (!nav || !content.length) return;
  const focusedTab = nav.contains(document.activeElement) ? document.activeElement : null;
  const shell = document.createElement('div');
  shell.className = 'p4-admin-shell';
  const work = document.createElement('div');
  work.className = 'p4-admin-work';
  const sidebar = document.createElement('aside');
  sidebar.className = 'p4-admin-sidebar';
  const brandLink = document.createElement('a');
  brandLink.href = '#/plataforma';
  brandLink.innerHTML = `<img ${imageAttrs('/assets/mascote_flow.jpg', { width: 32, eager: true })}> MarmitaFlow`;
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
  const stats = owner ? store.getOrderStats(owner.id).counts : {};
  const counts = ['recebido','preparo','pronto','entregue'].map(status => stats[status] || 0);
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
  work.append(...content);
  focusedTab?.focus({ preventScroll: true });
}

export function composeOperation(view, route) {
  if (route === 'admin') composeAdmin(view);
}
