import { OPTION_LIMITS } from '../product-options.js';
import { escapeHTML } from '../ui.js';
import { notifyRender } from '../render-hooks.js';

const newOption = () => ({ id: crypto.randomUUID(), label: '', price: 0 });
const newGroup = () => ({ id: crypto.randomUUID(), label: '', min: 1, max: 1, options: [newOption()] });

function optionMarkup(option) {
  return `<div class="product-option-row" data-option-id="${escapeHTML(option.id)}">
    <label>Opção<input class="form-input" data-option-name maxlength="${OPTION_LIMITS.label}" value="${escapeHTML(option.label)}" required placeholder="Ex.: Ao ponto"></label>
    <label>Acréscimo (R$)<input class="form-input" data-option-price type="number" min="0" max="100000" step="0.01" value="${option.price}" required></label>
    <button class="btn-secondary" type="button" data-remove-option>Remover opção</button>
  </div>`;
}

function groupMarkup(group) {
  return `<fieldset class="product-option-group" data-group-id="${escapeHTML(group.id)}">
    <legend>Grupo de opções</legend>
    <label>Nome do grupo<input class="form-input" data-group-name maxlength="${OPTION_LIMITS.label}" value="${escapeHTML(group.label)}" required placeholder="Ex.: Ponto da carne"></label>
    <div class="product-option-limits">
      <label>Mínimo de escolhas<input class="form-input" data-group-min type="number" min="0" step="1" value="${group.min}" required></label>
      <label>Máximo de escolhas<input class="form-input" data-group-max type="number" min="1" step="1" value="${group.max}" required></label>
    </div>
    <div data-options>${group.options.map(optionMarkup).join('')}</div>
    <div class="product-option-actions">
      <button class="btn-secondary" type="button" data-add-option>Adicionar opção</button>
      <button class="link-btn" type="button" data-remove-group>Remover grupo</button>
    </div>
  </fieldset>`;
}

export function productOptionsEditor(groups = []) {
  return `<fieldset id="product-options-editor" hidden disabled>
    <legend>Opções para o cliente</legend>
    <p>Use mínimo 0 para grupos opcionais. Os acréscimos somam ao preço do item.</p>
    <div data-groups>${groups.map(groupMarkup).join('')}</div>
    <button class="btn-secondary" type="button" data-add-group>Adicionar grupo</button>
  </fieldset>`;
}

export function attachProductOptionsEditor(form) {
  const type = form.querySelector('#m-prod-customizable');
  const editor = form.querySelector('#product-options-editor');
  const groups = editor.querySelector('[data-groups]');
  const addGroup = editor.querySelector('[data-add-group]');

  function appendGroup() {
    groups.insertAdjacentHTML('beforeend', groupMarkup(newGroup()));
    return groups.lastElementChild;
  }

  function updateLimits() {
    addGroup.disabled = groups.children.length >= OPTION_LIMITS.groups;
    for (const group of groups.children) {
      const options = group.querySelector('[data-options]');
      const count = options.children.length;
      const min = group.querySelector('[data-group-min]');
      const max = group.querySelector('[data-group-max]');
      min.max = count;
      max.max = count;
      max.setCustomValidity(Number(max.value) < Number(min.value) ? 'O máximo precisa ser igual ou maior que o mínimo.' : '');
      group.querySelector('[data-add-option]').disabled = count >= OPTION_LIMITS.choices;
      group.querySelector('[data-remove-group]').disabled = groups.children.length === 1;
      for (const remove of options.querySelectorAll('[data-remove-option]')) remove.disabled = count === 1;
    }
  }

  function updateType() {
    editor.hidden = type.value !== 'custom';
    editor.disabled = editor.hidden;
    if (!editor.hidden && !groups.children.length) appendGroup();
    updateLimits();
  }

  type.addEventListener('change', updateType);
  editor.addEventListener('input', updateLimits);
  editor.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const group = button.closest('[data-group-id]');
    let focus;
    if (button.matches('[data-add-group]')) focus = appendGroup().querySelector('[data-group-name]');
    if (button.matches('[data-remove-group]')) {
      focus = (group.nextElementSibling || group.previousElementSibling)?.querySelector('[data-group-name]') || addGroup;
      group.remove();
    }
    if (button.matches('[data-add-option]')) {
      const options = group.querySelector('[data-options]');
      options.insertAdjacentHTML('beforeend', optionMarkup(newOption()));
      focus = options.lastElementChild.querySelector('[data-option-name]');
    }
    if (button.matches('[data-remove-option]')) {
      focus = group.querySelector('[data-add-option]');
      button.closest('[data-option-id]').remove();
      const count = group.querySelector('[data-options]').children.length;
      for (const input of group.querySelectorAll('[data-group-min], [data-group-max]')) input.value = Math.min(Number(input.value), count);
    }
    updateLimits();
    notifyRender();
    focus?.focus();
  });
  updateType();
}

export function readProductOptions(form) {
  return [...form.querySelectorAll('[data-group-id]')].map(group => ({
    id: group.dataset.groupId,
    label: group.querySelector('[data-group-name]').value,
    min: group.querySelector('[data-group-min]').valueAsNumber,
    max: group.querySelector('[data-group-max]').valueAsNumber,
    options: [...group.querySelectorAll('[data-option-id]')].map(option => ({
      id: option.dataset.optionId,
      label: option.querySelector('[data-option-name]').value,
      price: option.querySelector('[data-option-price]').valueAsNumber
    }))
  }));
}
