// Cálculo do relatório de desempenho, compartilhado pelo Worker (que o executa) e pelo modo local da loja.
export const PERIODS = [7, 30, 90];
const zone = 'America/Sao_Paulo';
const dayMs = 86400000;
const calendar = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, day: 'numeric', month: 'numeric', year: 'numeric' });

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
    if (order.status === 'cancelado' || !order.createdAt || !Number.isFinite(+timestamp)) continue;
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
