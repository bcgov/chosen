-- Tenants, and the client credentials that call CHOSEN as a tenant or as a system such as Notify.
-- See docs/data-model.md (Tenants and topics).
--
-- Names aren't schema-qualified: Flyway's default schema is chosen, so these land there. Tests
-- run the same files into a throwaway schema of their own.
BEGIN;

CREATE TABLE tenant_status_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE tenant_status_code IS 'Code table for tenant statuses.';
COMMENT ON COLUMN tenant_status_code.code IS 'The status, as stored in tenant.status and returned by the API, e.g. ACTIVE.';
COMMENT ON COLUMN tenant_status_code.description IS 'What the status means for the tenant.';
COMMENT ON COLUMN tenant_status_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN tenant_status_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN tenant_status_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN tenant_status_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO tenant_status_code (code, description, created_by, updated_by)
VALUES
  ('ACTIVE', 'The tenant can call CHOSEN, and its topics return recipients', 'system', 'system'),
  ('SUSPENDED', 'The tenant''s API calls are refused and its topics return no recipients', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE api_client_system_role_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE api_client_system_role_code IS 'Code table for the roles a client that belongs to no tenant can hold.';
COMMENT ON COLUMN api_client_system_role_code.code IS 'The role, as stored in api_client.system_role, e.g. NOTIFY.';
COMMENT ON COLUMN api_client_system_role_code.description IS 'What a client with the role may do.';
COMMENT ON COLUMN api_client_system_role_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN api_client_system_role_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN api_client_system_role_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN api_client_system_role_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO api_client_system_role_code (code, description, created_by, updated_by)
VALUES
  ('NOTIFY', 'Notify: queries recipients for any tenant and sends inbound webhooks', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE tenant (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id VARCHAR(64) NOT NULL,
  name VARCHAR(200) NOT NULL,
  slug VARCHAR(63) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' REFERENCES tenant_status_code (code),
  redirect_url VARCHAR(2000),
  default_pending_expiry_minutes INTEGER NOT NULL DEFAULT 1440,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  CONSTRAINT uq_tenant_external_id UNIQUE (external_id),
  CONSTRAINT uq_tenant_slug UNIQUE (slug),
  CONSTRAINT chk_tenant_name CHECK (btrim(name) <> ''),
  CONSTRAINT chk_tenant_slug CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  -- The hosted pages redirect only to this saved value, so it must never be another scheme.
  CONSTRAINT chk_tenant_redirect_url CHECK (redirect_url IS NULL OR redirect_url LIKE 'https://%'),
  CONSTRAINT chk_tenant_default_pending_expiry CHECK (default_pending_expiry_minutes BETWEEN 5 AND 10080)
);

COMMENT ON TABLE tenant IS 'A service that uses CHOSEN. Each tenant sees only its own data.';
COMMENT ON COLUMN tenant.id IS 'CHOSEN''s ID for the tenant.';
COMMENT ON COLUMN tenant.external_id IS 'The CSTAR tenant ID, the same one Notify uses. Unique.';
COMMENT ON COLUMN tenant.name IS 'The service''s name, shown to subscribers on the hosted pages.';
COMMENT ON COLUMN tenant.slug IS 'Short, URL-safe name, unique across CHOSEN.';
COMMENT ON COLUMN tenant.status IS 'ACTIVE or SUSPENDED (tenant_status_code). A suspended tenant''s API calls are refused and its topics return no recipients.';
COMMENT ON COLUMN tenant.redirect_url IS 'Where the hosted pages send people after they confirm or unsubscribe, for every topic; must be https. Null shows CHOSEN''s own page.';
COMMENT ON COLUMN tenant.default_pending_expiry_minutes IS 'Minutes a person has to confirm, for topics that don''t set their own. 5 to 10080.';
COMMENT ON COLUMN tenant.created_at IS 'When the tenant was created.';
COMMENT ON COLUMN tenant.created_by IS 'Who created the tenant: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN tenant.updated_at IS 'When the tenant last changed.';
COMMENT ON COLUMN tenant.updated_by IS 'Who last changed the tenant: a user name, or system for rows seeded by a migration.';

CREATE TABLE api_client (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id VARCHAR(255) NOT NULL,
  tenant_id UUID REFERENCES tenant (id),
  system_role VARCHAR(20) REFERENCES api_client_system_role_code (code),
  label VARCHAR(200) NOT NULL,
  flow VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  rotated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by VARCHAR(200),
  CONSTRAINT uq_api_client_client_id UNIQUE (client_id),
  -- A client calls as exactly one tenant or as one system, never both and never neither.
  CONSTRAINT chk_api_client_owner CHECK ((tenant_id IS NULL) <> (system_role IS NULL)),
  CONSTRAINT chk_api_client_revoked_by CHECK (revoked_at IS NOT NULL OR revoked_by IS NULL)
);

CREATE INDEX idx_api_client_tenant ON api_client (tenant_id) WHERE tenant_id IS NOT NULL;

COMMENT ON TABLE api_client IS 'Client credentials issued through the API Services Portal, and who each calls as. The secret is never stored. Rows are never deleted.';
COMMENT ON COLUMN api_client.id IS 'CHOSEN''s ID for the credentials.';
COMMENT ON COLUMN api_client.client_id IS 'The client ID from the portal, which arrives as the token''s azp claim. Unique.';
COMMENT ON COLUMN api_client.tenant_id IS 'The tenant the client calls as. Null for a system client; exactly one of tenant_id and system_role is set.';
COMMENT ON COLUMN api_client.system_role IS 'The system role a client that belongs to no tenant holds, e.g. NOTIFY (api_client_system_role_code). Null for a tenant client.';
COMMENT ON COLUMN api_client.label IS 'Tells a tenant''s credentials apart, e.g. the app or environment that uses them.';
COMMENT ON COLUMN api_client.flow IS 'The gateway flow the portal reported when it issued the credentials, e.g. client-credentials.';
COMMENT ON COLUMN api_client.created_at IS 'When the credentials were issued.';
COMMENT ON COLUMN api_client.created_by IS 'Who issued the credentials.';
COMMENT ON COLUMN api_client.updated_at IS 'When the row last changed.';
COMMENT ON COLUMN api_client.updated_by IS 'Who last changed the row.';
COMMENT ON COLUMN api_client.rotated_at IS 'When the secret was last rotated. The client ID stays the same.';
COMMENT ON COLUMN api_client.revoked_at IS 'When the credentials were revoked; the client is refused from then on. Null while in use.';
COMMENT ON COLUMN api_client.revoked_by IS 'Who revoked the credentials. Set only with revoked_at.';

COMMIT;
