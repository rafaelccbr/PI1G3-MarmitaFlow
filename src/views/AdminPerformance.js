import { escapeHTML } from '../ui.js';

export const PERIODS = [7, 30, 90];
const zone = 'America/Sao_Paulo';
const dayMs = 86400000;
const calendar = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, day: 'numeric', month: 'numeric', year: 'numeric' });
const dateLabel = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit' });
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const number = new Intl.NumberFormat('pt-BR');

function calendarDay(date) {
  const parts = Object.fromEntries(calendar.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function summarizePerformance(orders, period, now = new Date()) {
  const today = calendarDay(now);
  const start = today - (period - 1) * dayMs;
  const step = period === 7 ? 1 : period === 30 ? 3 : 7;
  const trend = Array.from({ length: Math.ceil(period / step) }, (_, i) => ({
    start: start + i * step * dayMs,
    end: Math.min(today, start + ((i + 1) * step - 1) * dayMs),
    orders: 0
  }));
  const products = new Map();
  let orderCount = 0;
  let cents = 0;
  for (const order of orders) {
    const timestamp = new Date(order.createdAt);
    if (!order.createdAt || !Number.isFinite(+timestamp)) continue;
    const day = calendarDay(timestamp);
    if (day < start || day > today) continue;
    orderCount++;
    cents += Math.round((order.total || 0) * 100);
    trend[Math.floor((day - start) / (dayMs * step))].orders++;
    for (const item of order.items || []) {
      const key = item.productId || item.productName;
      const existing = products.get(key);
      products.set(key, {
        name: !existing || +timestamp > existing.timestamp ? item.productName : existing.name,
        timestamp: Math.max(+timestamp, existing?.timestamp ?? 0),
        units: (existing?.units || 0) + item.qty
      });
    }
  }
  const popular = [...products.values()].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 5);
  return { start, today, orderCount, total: cents / 100, average: orderCount ? cents / (orderCount * 100) : 0, trend, popular };
}

function range(start, end) {
  return start === end ? dateLabel.format(start) : `${dateLabel.format(start)} a ${dateLabel.format(end)}`;
}

export function performancePanel(period) {
  return `<section class="performance-panel" id="performance-report" aria-labelledby="performance-title">
    <div class="performance-heading">
      <div><h2 id="performance-title">Desempenho do restaurante</h2>
      <p>Consulte a movimentação dos seus pedidos simulados.</p></div>
      <label for="performance-period">Período
        <select id="performance-period" class="form-select">
          ${PERIODS.map(days => `<option value="${days}" ${days === period ? 'selected' : ''}>Últimos ${days} dias</option>`).join('')}
        </select>
      </label>
    </div>
    <p class="performance-dates" data-performance-dates aria-live="polite"></p>
    <div data-performance-results></div>
  </section>`;
}

export function updatePerformance(panel, orders) {
  const period = Number(panel.querySelector('#performance-period').value);
  const report = summarizePerformance(orders, period);
  const peak = Math.max(1, ...report.trend.map(bucket => bucket.orders));
  const results = panel.querySelector('[data-performance-results]');
  const signature = JSON.stringify(report);
  if (results.dataset.signature === signature) return;
  results.dataset.signature = signature;
  const detailsOpen = results.querySelector('details')?.open;
  panel.querySelector('[data-performance-dates]').textContent = `${range(report.start, report.today)} · Horário de Brasília · ${number.format(report.orderCount)} pedido(s)`;
  results.innerHTML = `
    <dl class="performance-totals">
      <div><dt>Pedidos recebidos</dt><dd>${number.format(report.orderCount)}</dd></div>
      <div><dt>Total dos pedidos simulados</dt><dd>${currency.format(report.total)}</dd></div>
      <div><dt>Ticket médio simulado</dt><dd>${report.orderCount ? currency.format(report.average) : '—'}</dd></div>
    </dl>
    ${!report.orderCount ? '<p class="performance-empty">Nenhum pedido neste período.</p>' : `
    <div class="performance-breakdown">
      <section aria-labelledby="performance-trend">
        <h3 id="performance-trend">Evolução dos pedidos</h3>
        <div class="performance-chart" aria-hidden="true">
          ${report.trend.map(bucket => `<div class="performance-bar" title="${range(bucket.start, bucket.end)} · ${bucket.orders} pedidos"><span>${number.format(bucket.orders)}</span><i style="--bar-height:${Math.round(bucket.orders / peak * 100)}%"></i></div>`).join('')}
        </div>
        <div class="performance-axis" aria-hidden="true"><span>${dateLabel.format(report.start)}</span><span>${dateLabel.format(report.today)}</span></div>
        <details ${detailsOpen ? 'open' : ''}><summary>Ver contagem por intervalo</summary>
          <table><thead><tr><th scope="col">Intervalo</th><th scope="col">Pedidos</th></tr></thead>
          <tbody>${report.trend.map(bucket => `<tr><td>${range(bucket.start, bucket.end)}</td><td>${number.format(bucket.orders)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>
      <section aria-labelledby="performance-popular">
        <h3 id="performance-popular">Itens mais pedidos</h3>
        <ol class="performance-ranking">${report.popular.map(product => `<li><span>${escapeHTML(product.name)}</span><strong>${number.format(product.units)} un.</strong></li>`).join('')}</ol>
      </section>
    </div>`}
  `;
}
