// Compartilhado entre o Worker e a sacola: os dois precisam chegar ao mesmo total, centavo por centavo.
export const COUPON_PERCENT_MAX = 90;

export function normalizeCouponCode(value) {
  return String(value ?? '').trim().toUpperCase();
}

export function isValidCouponCode(code) {
  return /^[A-Z0-9]{3,20}$/.test(code);
}

// Calcula em centavos: com reais (ponto flutuante), 23,50 com 15% vira 19,974999… e diverge do servidor.
export function discountedCents(subtotalCents, percent) {
  return Math.round(subtotalCents * (100 - percent) / 100);
}
