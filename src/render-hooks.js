// Ganchos pós-renderização: as telas avisam quando mudam o DOM e os módulos que
// ajustam a marcação (acessibilidade, composições, painéis de compra) se registram aqui.
// Substitui a observação global do DOM por chamadas explícitas.
const hooks = new Set();

export function onRender(callback) {
  hooks.add(callback);
}

export function notifyRender() {
  for (const callback of hooks) callback();
}
