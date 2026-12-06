-- As contas de demonstração têm senha pública: marcá-las permite ao servidor bloquear alterações de cadastro e cardápio.
ALTER TABLE restaurants ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
UPDATE restaurants SET is_demo=1 WHERE id IN ('rest-marmita-flow', 'rest-cantina-nona');
