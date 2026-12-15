-- Suppressions: addresses that must not be sent to, whatever their subscriptions say. See
-- docs/data-model.md (Opt-outs and consent).
--
-- An email hard bounce suppresses the address for every tenant (tenant_id is null). A spam
-- complaint suppresses it for the tenant whose email was reported, and a tenant can suppress an
-- address by hand, for every sender or, for SMS, one sender number. An SMS STOP isn't a
-- suppression: it unsubscribes the number's subscriptions.
--
-- The address is encrypted like a contact's, with its lookup hash for matching, so a suppression
-- can show its address even when the tenant has no contact for it.
--
-- Names aren't schema-qualified: Flyway's default schema is chosen, so these land there.
BEGIN;

CREATE TABLE suppression_reason_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE suppression_reason_code IS 'Code table for why an address is suppressed.';
COMMENT ON COLUMN suppression_reason_code.code IS 'The reason, as stored in suppression.reason, e.g. BOUNCE.';
COMMENT ON COLUMN suppression_reason_code.description IS 'What the reason means, and who it applies to.';
COMMENT ON COLUMN suppression_reason_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN suppression_reason_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN suppression_reason_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN suppression_reason_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO suppression_reason_code (code, description, created_by, updated_by)
VALUES
  ('BOUNCE', 'The email address doesn''t exist (a hard bounce); applies to every tenant', 'system', 'system'),
  ('COMPLAINT', 'The person marked the tenant''s email as spam; applies to that tenant', 'system', 'system'),
  ('MANUAL', 'Suppressed by the tenant', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE suppression (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenant (id),
  channel VARCHAR(20) NOT NULL REFERENCES channel_code (code),
  address_encrypted BYTEA NOT NULL,
  address_hash VARCHAR(64) NOT NULL,
  key_version SMALLINT NOT NULL,
  sender VARCHAR(20),
  reason VARCHAR(20) NOT NULL REFERENCES suppression_reason_code (code),
  note VARCHAR(500),
  notify_event_id VARCHAR(200),
  suppressed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lifted_at TIMESTAMPTZ,
  created_by VARCHAR(200),
  lifted_by VARCHAR(200),
  CONSTRAINT uq_suppression_notify_event UNIQUE (notify_event_id),
  -- Only a hard bounce applies to every tenant, and a hard bounce always does.
  CONSTRAINT chk_suppression_shared CHECK ((tenant_id IS NULL) = (reason = 'BOUNCE')),
  CONSTRAINT chk_suppression_email_reasons CHECK (reason = 'MANUAL' OR channel = 'EMAIL'),
  CONSTRAINT chk_suppression_sender_sms CHECK (sender IS NULL OR channel = 'SMS'),
  CONSTRAINT chk_suppression_lifted CHECK ((lifted_at IS NULL) = (lifted_by IS NULL))
);

-- One active suppression per tenant (or shared), address and sender: suppressing again returns
-- the one in force.
CREATE UNIQUE INDEX uq_suppression_active ON suppression (tenant_id, channel, address_hash, sender)
  NULLS NOT DISTINCT WHERE lifted_at IS NULL;
-- get_recipients and the suppressed flag look up active suppressions by address.
CREATE INDEX idx_suppression_active_address ON suppression (address_hash, channel)
  WHERE lifted_at IS NULL;
CREATE INDEX idx_suppression_tenant ON suppression (tenant_id, suppressed_at, id);

COMMENT ON TABLE suppression IS 'An address that must not be sent to, without deleting its subscriptions. Rows are never deleted; lifting sets lifted_at.';
COMMENT ON COLUMN suppression.id IS 'CHOSEN''s ID for the suppression, returned by the API.';
COMMENT ON COLUMN suppression.tenant_id IS 'The tenant the suppression applies to; null for a hard bounce, which applies to every tenant.';
COMMENT ON COLUMN suppression.channel IS 'Whether an email address or a phone number is suppressed.';
COMMENT ON COLUMN suppression.address_encrypted IS 'The address, normalised and encrypted with AES-256-GCM: nonce, then tag, then ciphertext.';
COMMENT ON COLUMN suppression.address_hash IS 'HMAC-SHA256 of the normalised address, hex. Matches contact.address_hash.';
COMMENT ON COLUMN suppression.key_version IS 'Which encryption key address_encrypted was written with.';
COMMENT ON COLUMN suppression.sender IS 'SMS only: the sender number the suppression is limited to, in E.164. Null means every sender.';
COMMENT ON COLUMN suppression.reason IS 'Why: BOUNCE, COMPLAINT or MANUAL.';
COMMENT ON COLUMN suppression.note IS 'The tenant''s note on why it suppressed the address. Never shown to the person.';
COMMENT ON COLUMN suppression.notify_event_id IS 'Notify''s ID for the delivery event that caused it, so a webhook delivered twice is processed once. Null for manual suppressions.';
COMMENT ON COLUMN suppression.suppressed_at IS 'When the suppression started.';
COMMENT ON COLUMN suppression.lifted_at IS 'When it was lifted; null while it''s in force.';
COMMENT ON COLUMN suppression.created_by IS 'Who suppressed it: the actor the tenant named, else the calling client''s ID; for a delivery event, Notify''s client ID.';
COMMENT ON COLUMN suppression.lifted_by IS 'Who lifted it: the calling client''s ID.';

COMMIT;
