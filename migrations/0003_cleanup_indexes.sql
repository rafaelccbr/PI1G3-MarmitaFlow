-- Permite que a limpeza agendada (cron) remova tentativas expiradas sem varrer a tabela inteira.
-- sessions(expires_at) já tem índice desde a 0001.
CREATE INDEX IF NOT EXISTS auth_attempts_expiry ON auth_attempts(expires_at);
