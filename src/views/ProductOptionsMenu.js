import { escapeHTML } from '../ui.js';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function productOptionsMarkup(groups, selection) {
  return groups.map(group => {
    const selected = selection.find(item => item.groupId === group.id)?.optionIds || [];
    const rule = group.min === group.max ? `Escolha ${group.max}`
      : group.min ? `Escolha de ${group.min} a ${group.max}` : `Opcional · até ${group.max}`;
    return `<fieldset class="cust-step-box order-option-group" data-option-group="${group.id}">
      <legend class="cust-step-title">${escapeHTML(group.label)}</legend>
      <p class="order-option-rule" id="rule-${group.id}">${rule}</p>
      <div class="cust-options-list">
        ${group.options.map(option => `<label class="cust-option-item ${selected.includes(option.id) ? 'selected' : ''}">
          <input type="${group.min === 1 && group.max === 1 ? 'radio' : 'checkbox'}" name="option-${group.id}"
            value="${option.id}" aria-describedby="rule-${group.id}" ${selected.includes(option.id) ? 'checked' : ''}>
          <span class="cust-option-name">${escapeHTML(option.label)}</span>
          <span class="cust-option-price">${option.price ? '+ ' + money.format(option.price) : 'Incluído'}</span>
        </label>`).join('')}
      </div>
    </fieldset>`;
  }).join('');
}

export function readOptionSelection(dialog) {
  return [...dialog.querySelectorAll('[data-option-group]')].map(group => ({
    groupId: group.dataset.optionGroup,
    optionIds: [...group.querySelectorAll('input:checked')].map(option => option.value)
  }));
}

export function optionSummaryMarkup(summary, className) {
  return (summary || []).map(group =>
    `<div class="${className}"><strong>${escapeHTML(group.label)}:</strong> ${escapeHTML(group.options.join(', '))}</div>`
  ).join('');
}
