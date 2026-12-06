-- Cupons passam a pertencer a cada restaurante (antes, MARMITA10 era fixo no código e valia em todos).
CREATE TABLE coupons (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  code TEXT NOT NULL,
  percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 90),
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(restaurant_id, code)
);
-- Mantém o cupom do roteiro de apresentação nas duas contas de demonstração.
INSERT INTO coupons(id, restaurant_id, code, percent) VALUES
  ('cup-marmita10-mf', 'rest-marmita-flow', 'MARMITA10', 10),
  ('cup-marmita10-nona', 'rest-cantina-nona', 'MARMITA10', 10);
