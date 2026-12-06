// Limites por IP em janela fixa. Pedidos aceitam mais tentativas porque clientes na mesma rede (Wi-Fi do campus) compartilham o IP.
export const LIMITS = {
  login: { max: 30, minutes: 15, message: 'Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.' },
  // Cada tentativa conta, certa ou errada: impede adivinhar a senha atual com uma sessão roubada.
  password: { max: 10, minutes: 15, message: 'Muitas tentativas de troca de senha. Aguarde 15 minutos antes de tentar novamente.' },
  register: { max: 10, minutes: 60, message: 'Muitos cadastros feitos desta rede. Aguarde uma hora antes de tentar novamente.' },
  order: { max: 40, minutes: 15, message: 'Muitos pedidos em pouco tempo. Aguarde alguns minutos antes de tentar novamente.' },
  // Evita descobrir cupons por tentativa e erro.
  coupon: { max: 30, minutes: 15, message: 'Muitas tentativas de cupom. Aguarde alguns minutos antes de tentar novamente.' }
};
export const MAX_PRODUCTS_PER_RESTAURANT = 200;
export const MAX_COUPONS_PER_RESTAURANT = 50;
// O /api/state leva os pedidos em andamento e só os últimos concluídos; contagens e totais vêm agregados em orderStats.
export const RECENT_ORDERS = 30;
export const CUSTOMER_ORDERS = 20;
