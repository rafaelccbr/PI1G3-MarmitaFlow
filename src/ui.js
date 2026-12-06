import { BRAND_DEFAULT, SUPPORT_DEFAULT } from './design/tema.js';
import { onRender, notifyRender } from './render-hooks.js';

export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

export function showToast(message, { type = 'status', duration = type === 'error' ? 6000 : 3000 } = {}) {
  document.querySelector('body > .toast-notice')?.remove();
  const toast = document.createElement('div');
  toast.className = `toast-notice toast-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Fechar aviso');
  close.textContent = '×';
  const dismiss = () => {
    clearTimeout(timer);
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 200);
  };
  close.addEventListener('click', dismiss);
  toast.append(text, close);
  document.body.appendChild(toast);
  notifyRender();
  const timer = setTimeout(dismiss, duration);
}

export function showActionError(message) {
  showToast(message, { type: 'error' });
}

export function asyncAction(action) {
  return async event => {
    if (event.type === 'submit') event.preventDefault();
    const target = event.currentTarget;
    const control = target.matches('form') ? target.querySelector('[type="submit"]') : target;
    if (control?.disabled) return;
    if (control) control.disabled = true;
    try { await action(event); }
    catch (error) { showActionError(error.message || 'Não foi possível salvar. Tente novamente.'); }
    finally { if (control?.isConnected) control.disabled = false; }
  };
}

const themeProperties = ['--color-primary', '--color-primary-light', '--color-primary-dark', '--color-primary-hover', '--color-accent', '--color-secondary'];

export function clearRestaurantTheme(container) {
  themeProperties.forEach(property => container.style.removeProperty(property));
}

export function applyRestaurantTheme(container, restaurant, color = restaurant.primaryColor) {
  const primary = /^#[\da-f]{6}$/i.test(color || '') ? color : BRAND_DEFAULT;
  container.style.setProperty('--color-primary', primary);
  container.style.setProperty('--color-primary-dark', primary);
  container.style.setProperty('--color-primary-hover', primary);
  container.style.setProperty('--color-accent', primary);
  container.style.setProperty('--color-primary-light', `color-mix(in srgb, ${primary} 18%, var(--bg-surface))`);
  container.style.setProperty('--color-secondary', restaurant.secondaryColor || SUPPORT_DEFAULT);
}

export function restaurantMenuUrl(slug) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = `/cardapio/${encodeURIComponent(slug)}`;
  return url.href;
}

// Existing views replace their markup; keep names and dialog behavior consistent after each render.
export function setupAccessibility(root) {
  let dialogId = null;
  let previousFocus = null;
  let focusedControl = null;
  root.addEventListener('focusin', event => {
    const control = event.target;
    focusedControl = { id: control.id, name: control.name };
  });
  const focusable = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';
  const enhance = () => {
    root.querySelectorAll('.form-group, .control-group').forEach(group => {
      const label = group.querySelector('label');
      const input = group.querySelector('input:not([type="hidden"]), select, textarea');
      if (label && input?.id) label.htmlFor = input.id;
    });
    root.querySelectorAll('input, textarea, select').forEach(input => {
      if (!input.labels?.length && !input.hasAttribute('aria-label')) {
        const label = input.closest('label, .cust-option-item')?.textContent.trim();
        input.setAttribute('aria-label', label || input.placeholder || input.id || 'Selecionar opção');
      }
    });
    root.querySelectorAll('.modal-close-btn, .btn-clear-search').forEach(button => button.setAttribute('aria-label', button.classList.contains('btn-clear-search') ? 'Limpar busca' : 'Fechar janela'));
    root.querySelectorAll('.segment-btn, .stage-nav-item, .showcase-tab-btn, .cat-nav-btn, .owner-tab-item, .color-swatch-btn').forEach(button => {
      button.setAttribute('aria-pressed', String(button.classList.contains('active')));
      if (button.title) button.setAttribute('aria-label', button.title);
    });
    const dialog = root.querySelector('.modal-overlay');
    if (dialog) {
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', dialog.querySelector('h3, h2')?.textContent || 'Detalhes do pedido');
      if (dialog.id !== dialogId) {
        if (!dialogId) previousFocus = document.activeElement;
        dialogId = dialog.id;
        dialog.querySelector(focusable)?.focus({ preventScroll: true });
      } else if (document.activeElement === document.body) {
        const control = focusedControl?.id ? dialog.querySelector(`#${CSS.escape(focusedControl.id)}`)
          : focusedControl?.name ? dialog.querySelector(`[name="${CSS.escape(focusedControl.name)}"]:checked`) : null;
        (control || dialog.querySelector(focusable))?.focus({ preventScroll: true });
      }
    } else if (dialogId) {
      dialogId = null;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    }
    document.body.classList.toggle('has-dialog', Boolean(dialog));
  };
  onRender(enhance);
  root.addEventListener('keydown', event => {
    const dialog = root.querySelector('.modal-overlay');
    if (!dialog) return;
    if (event.key === 'Escape') dialog.querySelector('.modal-close-btn')?.click();
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll(focusable)].filter(element => element.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  enhance();
}

// Bibliotecas pesadas carregadas só quando a tela precisa delas (ficam em arquivos separados no build).
export async function drawQrCode(canvas, text, width) {
  try {
    const { default: QRCode } = await import('qrcode');
    if (canvas.isConnected) await QRCode.toCanvas(canvas, text, { width, margin: 1, color: { dark: '#0F172A', light: '#FFFFFF' } });
  } catch (error) {
    console.error(error);
  }
}

export function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  import('canvas-confetti')
    .then(({ default: confetti }) => confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } }))
    .catch(() => {});
}

// Fotos da pasta assets com variantes WebP (160/400/800 e, no hero, 1200 px de largura).
const RESPONSIVE_ASSETS = { brownie: 800, feijoada_flow: 800, frango_grelhado: 800, marmita_custom: 800, mascote_flow: 800, platform_hero: 1200, refrigerante: 800, salmao_orange: 800, suco_laranja: 800 };

// Atributos de uma <img>: WebP responsivo para as fotos locais, a URL original para as demais.
// width/height dão a proporção (evitam o salto de layout); sizes diz a largura exibida.
export function imageAttrs(src, { alt = '', width, height = width, sizes = `${width}px`, eager = false, className = '' } = {}) {
  const match = /^\/assets\/([a-z_]+)\.jpg$/.exec(src || '');
  const max = match && RESPONSIVE_ASSETS[match[1]];
  const source = max
    ? `src="/assets/${match[1]}-400.webp" srcset="${[160, 400, 800, 1200].filter(w => w <= max).map(w => `/assets/${match[1]}-${w}.webp ${w}w`).join(', ')}" sizes="${sizes}"`
    : `src="${escapeHTML(src)}"`;
  return `${source} alt="${escapeHTML(alt)}" width="${width}" height="${height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"${className ? ` class="${className}"` : ''}`;
}
