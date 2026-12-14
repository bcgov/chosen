-- Contacts (the addresses a tenant's subscribers use), their subscriptions to topics, the filter
-- values they chose, and the consent history behind every change. See docs/data-model.md
-- (Contacts and subscriptions; Opt-outs and consent; Encryption).
--
-- Addresses are personal information. They're encrypted by the application (AES-256-GCM) before
-- they're written, with an HMAC-SHA256 lookup hash of the normalised value for matching. The
-- database never holds them in plain text.
--
-- Names aren't schema-qualified: Flyway's default schema is chosen, so these land there.
BEGIN;

CREATE TABLE subscription_status_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE subscription_status_code IS 'Code table for subscription statuses.';
COMMENT ON COLUMN subscription_status_code.code IS 'The status, as stored in subscription.status and returned by the API, e.g. ACTIVE.';
COMMENT ON COLUMN subscription_status_code.description IS 'What the status means for the subscription.';
COMMENT ON COLUMN subscription_status_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN subscription_status_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN subscription_status_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN subscription_status_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO subscription_status_code (code, description, created_by, updated_by)
VALUES
  ('PENDING', 'Waiting for the person to confirm', 'system', 'system'),
  ('ACTIVE', 'Receiving messages, unless the address is suppressed', 'system', 'system'),
  ('UNSUBSCRIBED', 'Stopped by the person or the tenant, including by texting STOP', 'system', 'system'),
  ('EXPIRED', 'Never confirmed in time; nothing was ever sent to it', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE consent_action_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE consent_action_code IS 'Code table for what a consent event records.';
COMMENT ON COLUMN consent_action_code.code IS 'The action, as stored in consent_event.action, e.g. OPT_IN.';
COMMENT ON COLUMN consent_action_code.description IS 'What happened to the subscription.';
COMMENT ON COLUMN consent_action_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN consent_action_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN consent_action_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN consent_action_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO consent_action_code (code, description, created_by, updated_by)
VALUES
  ('OPT_IN', 'The person subscribed, or subscribed again', 'system', 'system'),
  ('CONFIRM', 'The person confirmed a pending subscription', 'system', 'system'),
  ('EXPIRE', 'A pending subscription wasn''t confirmed in time', 'system', 'system'),
  ('FILTERS_CHANGED', 'The filter values changed', 'system', 'system'),
  ('OPT_OUT', 'The subscription was ended', 'system', 'system'),
  ('ADDRESS_CHANGED', 'The subscription moved to a new address', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE consent_method_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE consent_method_code IS 'Code table for how a consent event came about.';
COMMENT ON COLUMN consent_method_code.code IS 'The method, as stored in consent_event.method, e.g. WEB_FORM.';
COMMENT ON COLUMN consent_method_code.description IS 'How the change was made.';
COMMENT ON COLUMN consent_method_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN consent_method_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN consent_method_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN consent_method_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO consent_method_code (code, description, created_by, updated_by)
VALUES
  ('WEB_FORM', 'The person submitted the tenant''s form', 'system', 'system'),
  ('ASSISTED', 'Tenant staff acted for the person, e.g. by phone', 'system', 'system'),
  ('API', 'Another system acted through the API', 'system', 'system'),
  ('IMPORT', 'Moved from an older list', 'system', 'system'),
  ('CONFIRM_LINK', 'The confirmation link', 'system', 'system'),
  ('SMS_REPLY', 'A YES reply to a text', 'system', 'system'),
  ('UNSUBSCRIBE_LINK', 'The unsubscribe link', 'system', 'system'),
  ('ONE_CLICK', 'A mail client''s one-click unsubscribe', 'system', 'system'),
  ('MANAGE_PAGE', 'CHOSEN''s manage-subscriptions page', 'system', 'system'),
  ('SMS_KEYWORD', 'A topic keyword reply, e.g. ROADS OFF', 'system', 'system'),
  ('SMS_STOP', 'A STOP text', 'system', 'system'),
  ('SMS_START', 'A START text', 'system', 'system'),
  ('RESUBSCRIBE_PAGE', 'The page linked from CHOSEN''s STOP reply', 'system', 'system'),
  ('SYSTEM', 'CHOSEN itself, e.g. expiring a pending subscription', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE contact (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenant (id),
  channel VARCHAR(20) NOT NULL REFERENCES channel_code (code),
  address_encrypted BYTEA NOT NULL,
  address_hash VARCHAR(64) NOT NULL,
  external_subject_id_encrypted BYTEA,
  external_subject_id_hash VARCHAR(64),
  key_version SMALLINT NOT NULL,
  verified_at TIMESTAMPTZ,
  replaced_by UUID REFERENCES contact (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  CONSTRAINT uq_contact_address UNIQUE (tenant_id, channel, address_hash),
  CONSTRAINT chk_contact_external_subject_id CHECK ((external_subject_id_encrypted IS NULL) = (external_subject_id_hash IS NULL))
);

CREATE INDEX idx_contact_external_subject ON contact (tenant_id, external_subject_id_hash)
  WHERE external_subject_id_hash IS NOT NULL;
-- Cross-tenant lookups by address, such as applying an SMS STOP to every tenant.
CREATE INDEX idx_contact_address_hash ON contact (address_hash);

COMMENT ON TABLE contact IS 'One email address or phone number belonging to one tenant. The same address used with two tenants is two contacts. Personal information: encrypted.';
COMMENT ON COLUMN contact.id IS 'CHOSEN''s ID for the contact.';
COMMENT ON COLUMN contact.tenant_id IS 'The tenant the contact belongs to.';
COMMENT ON COLUMN contact.channel IS 'EMAIL or SMS (channel_code): whether the address is an email address or a phone number.';
COMMENT ON COLUMN contact.address_encrypted IS 'The normalised address (E.164 phone, or trimmed lower-case email), encrypted with AES-256-GCM: a 12-byte nonce, 16-byte tag, then the ciphertext.';
COMMENT ON COLUMN contact.address_hash IS 'HMAC-SHA256 (hex) of the normalised address, for matching and uniqueness without decrypting.';
COMMENT ON COLUMN contact.external_subject_id_encrypted IS 'The tenant''s own ID for the person, e.g. a BCSC GUID, encrypted like the address. Optional; never resolved.';
COMMENT ON COLUMN contact.external_subject_id_hash IS 'HMAC-SHA256 (hex) of the external subject ID, for lookups. Set exactly when the ID is.';
COMMENT ON COLUMN contact.key_version IS 'Which encryption key encrypted this row''s values, so keys can be rotated gradually.';
COMMENT ON COLUMN contact.verified_at IS 'When the person first confirmed this address. Null until they do.';
COMMENT ON COLUMN contact.replaced_by IS 'Set when the address was changed: the contact that took over the subscriptions.';
COMMENT ON COLUMN contact.created_at IS 'When the contact was created, at its first subscription.';
COMMENT ON COLUMN contact.created_by IS 'Who created the contact: the client ID of the tenant''s credentials, or a staff user name.';
COMMENT ON COLUMN contact.updated_at IS 'When the contact last changed.';
COMMENT ON COLUMN contact.updated_by IS 'Who last changed the contact.';

CREATE TABLE subscription (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES topic (id),
  contact_id UUID NOT NULL REFERENCES contact (id),
  status VARCHAR(20) NOT NULL REFERENCES subscription_status_code (code),
  token_version INTEGER NOT NULL DEFAULT 1,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  pending_expires_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  unsubscribed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  CONSTRAINT uq_subscription_topic_contact UNIQUE (topic_id, contact_id),
  CONSTRAINT chk_subscription_pending_expiry CHECK ((status = 'PENDING') = (pending_expires_at IS NOT NULL))
);

-- get_recipients looks up a topic's active subscriptions.
CREATE INDEX idx_subscription_topic_status ON subscription (topic_id, status);
CREATE INDEX idx_subscription_contact ON subscription (contact_id);

COMMENT ON TABLE subscription IS 'One contact subscribed to one topic, at most once. The channel comes from the contact.';
COMMENT ON COLUMN subscription.id IS 'CHOSEN''s ID for the subscription.';
COMMENT ON COLUMN subscription.topic_id IS 'The topic subscribed to.';
COMMENT ON COLUMN subscription.contact_id IS 'The contact that''s subscribed.';
COMMENT ON COLUMN subscription.status IS 'PENDING, ACTIVE, UNSUBSCRIBED or EXPIRED (subscription_status_code).';
COMMENT ON COLUMN subscription.token_version IS 'Goes into every unsubscribe link CHOSEN signs. Increasing it cancels all of the subscription''s earlier links.';
COMMENT ON COLUMN subscription.subscribed_at IS 'When the person subscribed, or last subscribed again. Returned by the API as createdAt.';
COMMENT ON COLUMN subscription.pending_expires_at IS 'When a pending subscription expires if not confirmed. Set exactly while the status is PENDING.';
COMMENT ON COLUMN subscription.confirmed_at IS 'When the person confirmed, or the subscription became ACTIVE without confirmation. Null while pending.';
COMMENT ON COLUMN subscription.unsubscribed_at IS 'When the subscription was last unsubscribed. Cleared when the person subscribes again.';
COMMENT ON COLUMN subscription.created_at IS 'When the row was first created.';
COMMENT ON COLUMN subscription.created_by IS 'Who created the row: the client ID of the tenant''s credentials, or a staff user name.';
COMMENT ON COLUMN subscription.updated_at IS 'When the subscription last changed.';
COMMENT ON COLUMN subscription.updated_by IS 'Who last changed the subscription.';

CREATE TABLE subscription_filter_value (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES subscription (id) ON DELETE CASCADE,
  filter_field_id UUID NOT NULL REFERENCES filter_field (id),
  value_text VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  CONSTRAINT uq_subscription_filter_value UNIQUE (subscription_id, filter_field_id, value_text)
);

-- Recipient matching looks up subscriptions by field and value.
CREATE INDEX idx_subscription_filter_value_match ON subscription_filter_value (filter_field_id, value_text);

COMMENT ON TABLE subscription_filter_value IS 'One filter value a subscriber chose, e.g. region = victoria. A field with no rows matches anything. Rows are replaced, never edited; consent_event keeps the history. Not encrypted: values describe preferences, not the person, and matching needs the index.';
COMMENT ON COLUMN subscription_filter_value.id IS 'CHOSEN''s ID for the row.';
COMMENT ON COLUMN subscription_filter_value.subscription_id IS 'The subscription the value belongs to.';
COMMENT ON COLUMN subscription_filter_value.filter_field_id IS 'The topic''s filter field the value is for.';
COMMENT ON COLUMN subscription_filter_value.value_text IS 'The value chosen, for a TEXT field. Phase 2 adds value_numeric for NUMBER fields.';
COMMENT ON COLUMN subscription_filter_value.created_at IS 'When the value was chosen.';
COMMENT ON COLUMN subscription_filter_value.created_by IS 'Who recorded the value.';

CREATE TABLE consent_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES subscription (id),
  action VARCHAR(20) NOT NULL REFERENCES consent_action_code (code),
  method VARCHAR(20) NOT NULL REFERENCES consent_method_code (code),
  consent_text TEXT,
  actor VARCHAR(200),
  source_ip INET,
  user_agent VARCHAR(500),
  filters JSONB,
  reason VARCHAR(500),
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200)
);

CREATE INDEX idx_consent_event_subscription ON consent_event (subscription_id, occurred_at, id);

COMMENT ON TABLE consent_event IS 'Append-only proof of every change to a subscription: who, how, what they were shown, when and from where. Never edited or deleted; a trigger refuses both.';
COMMENT ON COLUMN consent_event.id IS 'CHOSEN''s ID for the event.';
COMMENT ON COLUMN consent_event.subscription_id IS 'The subscription that changed.';
COMMENT ON COLUMN consent_event.action IS 'What happened (consent_action_code), e.g. OPT_IN or FILTERS_CHANGED.';
COMMENT ON COLUMN consent_event.method IS 'How it happened (consent_method_code), e.g. WEB_FORM or SMS_KEYWORD.';
COMMENT ON COLUMN consent_event.consent_text IS 'The wording the person was shown. For OPT_IN, what the tenant sent, if it did; for CONFIRM, the message CHOSEN sent.';
COMMENT ON COLUMN consent_event.actor IS 'Who acted, if not the person themselves, e.g. a staff user ID, as the tenant recorded it.';
COMMENT ON COLUMN consent_event.source_ip IS 'The IP address the change came from, if known.';
COMMENT ON COLUMN consent_event.user_agent IS 'The browser user agent the change came from, if known.';
COMMENT ON COLUMN consent_event.filters IS 'The subscription''s filters after the change, as a JSON object of field name to values. Set for OPT_IN and FILTERS_CHANGED.';
COMMENT ON COLUMN consent_event.reason IS 'Why the subscription was ended, if the person or tenant said. Set for OPT_OUT.';
COMMENT ON COLUMN consent_event.occurred_at IS 'When it happened. For an opt-in, when the person agreed, which the tenant may give.';
COMMENT ON COLUMN consent_event.created_at IS 'When CHOSEN recorded the event.';
COMMENT ON COLUMN consent_event.created_by IS 'Who recorded the event: the client ID of the tenant''s credentials, a staff user name, or system.';

CREATE FUNCTION consent_event_is_append_only() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'consent_event is append-only: % is not allowed', TG_OP;
END;
$$;

COMMENT ON FUNCTION consent_event_is_append_only() IS 'Refuses any change to consent_event once written: it''s the evidence of consent.';

CREATE TRIGGER trg_consent_event_append_only
  BEFORE UPDATE OR DELETE ON consent_event
  FOR EACH ROW EXECUTE FUNCTION consent_event_is_append_only();

COMMIT;
