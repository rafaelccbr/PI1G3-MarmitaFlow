import { menuIcon } from '../menu-icons.js';
import { contrastRatio, themeRoles } from './tema.js';

export function composeColorPicker(grid) {
  const native = grid.querySelector('input[type="color"]');
  if (!native) return;

  const title = document.createElement('p');
  title.className = 'p4-color-title';
  title.id = `${native.id}-title`;
  title.textContent = 'Cor principal da marca';
  grid.previousElementSibling.replaceWith(title);
  grid.className = 'p4-color-picker';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-labelledby', title.id);

  const presets = [...grid.querySelectorAll('.color-swatch-btn')];
  const hexId = `${native.id}-hex`;
  const hintId = `${native.id}-hint`;
  grid.innerHTML = `
    <div class="p4-color-controls">
      <div class="p4-color-swatches" role="group" aria-label="Cores sugeridas"></div>
      <div class="p4-color-fields">
        <label class="p4-color-native"><span>Cor personalizada</span></label>
        <label class="p4-color-hex" for="${hexId}">Código HEX
          <input type="text" id="${hexId}" pattern="#?[0-9A-Fa-f]{6}" maxlength="7" required
            spellcheck="false" autocomplete="off" autocapitalize="characters" aria-describedby="${hintId}">
        </label>
      </div>
      <p class="p4-color-hint" id="${hintId}" role="status" hidden></p>
    </div>
    <div class="p4-color-preview" role="group" aria-label="Prévia no cardápio">
      <p>Prévia no cardápio</p>
      <span class="p4-color-sample">${menuIcon('bag')} Adicionar à sacola</span>
    </div>`;

  grid.querySelector('.p4-color-native').prepend(native);
  native.setAttribute('aria-label', 'Cor personalizada');
  const hex = grid.querySelector(`#${hexId}`);
  const hint = grid.querySelector(`#${hintId}`);
  const preview = grid.querySelector('.p4-color-preview');
  const swatches = grid.querySelector('.p4-color-swatches');

  function updatePreview() {
    const roles = themeRoles(native.value);
    preview.style.setProperty('--p4-sample-bg', roles['brand-action']);
    preview.style.setProperty('--p4-sample-text', roles['brand-on-action']);
    for (const preset of presets) {
      preset.setAttribute('aria-pressed', String(preset.dataset.hex.toLowerCase() === native.value));
    }
  }

  function showError(invalid) {
    const message = invalid ? 'Use seis dígitos HEX, como #FF6B00.' : '';
    hex.setCustomValidity(message);
    hex.setAttribute('aria-invalid', String(invalid));
    hint.hidden = !invalid;
    if (hint.textContent !== message) hint.textContent = message;
  }

  function syncHex() {
    hex.value = native.value.toUpperCase();
    showError(false);
    updatePreview();
  }

  for (const preset of presets) {
    const color = preset.dataset.hex;
    preset.style.setProperty('--p4-swatch', color);
    preset.style.setProperty('--p4-on-swatch', contrastRatio(color, '#000000') >= 4.6 ? '#000' : '#fff');
    preset.style.removeProperty('background');
    preset.innerHTML = menuIcon('check');
    preset.addEventListener('click', syncHex);
    swatches.append(preset);
  }

  native.addEventListener('input', () => {
    if (document.activeElement === hex && hex.value.replace(/^#/, '').toLowerCase() === native.value.slice(1)) {
      showError(false);
      updatePreview();
    } else syncHex();
  });
  hex.addEventListener('input', () => {
    const value = hex.value.replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(value)) {
      showError(true);
      return;
    }
    native.value = `#${value}`;
    native.dispatchEvent(new Event('input', { bubbles: true }));
  });
  hex.addEventListener('blur', () => {
    if (hex.validity.valid) syncHex();
  });
  hex.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !hex.validity.valid) {
      event.preventDefault();
      syncHex();
    }
  });
  syncHex();
}
