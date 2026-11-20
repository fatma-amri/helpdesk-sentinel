-- HelpDesk Sentinel — schéma PostgreSQL (v2-secured)
-- Idempotent : peut être rejoué sans erreur.

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  email           TEXT NOT NULL,
  phone           TEXT,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'agent', 'admin')),
  status          TEXT NOT NULL DEFAULT 'actif' CHECK (status IN ('actif', 'bloqué')),
  mfa             BOOLEAN NOT NULL DEFAULT FALSE,
  notify_email    BOOLEAN NOT NULL DEFAULT TRUE,
  is_honeytoken   BOOLEAN NOT NULL DEFAULT FALSE,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  token_version   INT NOT NULL DEFAULT 0,
  last_login_at   TIMESTAMPTZ,
  last_login_ip   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower ON users (lower(email));

CREATE TABLE IF NOT EXISTS tickets (
  id                    SERIAL PRIMARY KEY,
  title                 TEXT NOT NULL CHECK (length(title) BETWEEN 5 AND 120),
  status                TEXT NOT NULL DEFAULT 'nouveau' CHECK (status IN ('nouveau', 'en_cours', 'en_attente', 'resolu')),
  priority              TEXT NOT NULL CHECK (priority IN ('basse', 'moyenne', 'haute')),
  category              TEXT NOT NULL CHECK (category IN ('Facturation', 'Compte', 'Sécurité', 'Technique', 'Notifications')),
  contains_personal_data BOOLEAN NOT NULL DEFAULT FALSE,
  client_id             INT NOT NULL REFERENCES users(id),
  assignee_id           INT REFERENCES users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  sla_due_at            TIMESTAMPTZ NOT NULL,
  resolved_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tickets_client ON tickets (client_id);
CREATE INDEX IF NOT EXISTS tickets_status ON tickets (status);

CREATE TABLE IF NOT EXISTS messages (
  id         SERIAL PRIMARY KEY,
  ticket_id  INT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id  INT NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
  internal   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_ticket ON messages (ticket_id);

CREATE TABLE IF NOT EXISTS attachments (
  id            SERIAL PRIMARY KEY,
  message_id    INT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  stored_name   TEXT NOT NULL UNIQUE,   -- nom aléatoire : jamais dérivé de l'entrée utilisateur
  mime          TEXT NOT NULL,
  size_bytes    INT NOT NULL,
  verified      BOOLEAN NOT NULL DEFAULT FALSE
);

-- Journal d'audit : insertion seulement
CREATE TABLE IF NOT EXISTS audit_log (
  id             BIGSERIAL PRIMARY KEY,
  at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_id       INT,
  actor_name     TEXT NOT NULL,
  actor_role     TEXT NOT NULL,
  action         TEXT NOT NULL,
  target         TEXT NOT NULL,
  ip             TEXT NOT NULL,
  correlation_id TEXT NOT NULL
);

CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log est en insertion seule';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON audit_log;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

-- Événements de sécurité détectés par l'application (alimentent le Security Center)
CREATE TABLE IF NOT EXISTS security_events (
  id             BIGSERIAL PRIMARY KEY,
  at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  type           TEXT NOT NULL,
  path           TEXT NOT NULL,
  action         TEXT NOT NULL,
  alert          BOOLEAN NOT NULL DEFAULT FALSE,
  ip             TEXT NOT NULL,
  user_id        INT,
  correlation_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS security_events_at ON security_events (at DESC);

-- Incidents (plan de réponse : détecter, contenir, éradiquer, rétablir, apprendre)
CREATE TABLE IF NOT EXISTS incidents (
  id           SERIAL PRIMARY KEY,
  title        TEXT NOT NULL,
  severity     TEXT NOT NULL DEFAULT 'critique',
  current_step INT NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 0 AND 5),
  notes        JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_ip    TEXT,
  opened_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at    TIMESTAMPTZ
);
