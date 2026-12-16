-- Topics: what people can subscribe to, the channels each is offered on, and the filter fields
-- that narrow it. See docs/data-model.md (Tenants and topics).
--
-- Names aren't schema-qualified: Flyway's default schema is chosen, so these land there.
BEGIN;

CREATE TABLE topic_status_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE topic_status_code IS 'Code table for topic statuses.';
COMMENT ON COLUMN topic_status_code.code IS 'The status, as stored in topic.status and returned by the API, e.g. ACTIVE.';
COMMENT ON COLUMN topic_status_code.description IS 'What the status means for the topic.';
COMMENT ON COLUMN topic_status_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN topic_status_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN topic_status_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN topic_status_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO topic_status_code (code, description, created_by, updated_by)
VALUES
  ('ACTIVE', 'Offered to subscribers and returned by recipient queries', 'system', 'system'),
  ('ARCHIVED', 'No longer offered and returns no recipients; its subscriptions and history are kept', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE channel_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE channel_code IS 'Code table for how a message is delivered.';
COMMENT ON COLUMN channel_code.code IS 'The channel, as stored and returned by the API: EMAIL or SMS.';
COMMENT ON COLUMN channel_code.description IS 'What the channel is.';
COMMENT ON COLUMN channel_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN channel_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN channel_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN channel_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO channel_code (code, description, created_by, updated_by)
VALUES
  ('EMAIL', 'Email', 'system', 'system'),
  ('SMS', 'Text message', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE filter_data_type_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE filter_data_type_code IS 'Code table for the kinds of value a filter field holds. Phase 2 adds NUMBER.';
COMMENT ON COLUMN filter_data_type_code.code IS 'The data type, as stored in filter_field.data_type, e.g. TEXT.';
COMMENT ON COLUMN filter_data_type_code.description IS 'What values of this type are.';
COMMENT ON COLUMN filter_data_type_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN filter_data_type_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN filter_data_type_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN filter_data_type_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO filter_data_type_code (code, description, created_by, updated_by)
VALUES ('TEXT', 'Text values, compared exactly', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE filter_match_type_code (
  code VARCHAR(20) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200)
);

COMMENT ON TABLE filter_match_type_code IS 'Code table for how a subscriber''s filter values are compared with an event''s. Phase 2 adds MIN and MAX.';
COMMENT ON COLUMN filter_match_type_code.code IS 'The match type, as stored in filter_field.match_type, e.g. EXACT.';
COMMENT ON COLUMN filter_match_type_code.description IS 'How values are compared.';
COMMENT ON COLUMN filter_match_type_code.created_at IS 'When the code was created.';
COMMENT ON COLUMN filter_match_type_code.created_by IS 'Who created the code: a user name, or system for rows seeded by a migration.';
COMMENT ON COLUMN filter_match_type_code.updated_at IS 'When the code last changed.';
COMMENT ON COLUMN filter_match_type_code.updated_by IS 'Who last changed the code: a user name, or system for rows seeded by a migration.';

INSERT INTO filter_match_type_code (code, description, created_by, updated_by)
VALUES ('EXACT', 'The event''s value must equal one of the values the subscriber chose', 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE topic (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenant (id),
  key VARCHAR(64) NOT NULL,
  name VARCHAR(200) NOT NULL,
  description VARCHAR(2000),
  confirmation_required BOOLEAN NOT NULL DEFAULT TRUE,
  pending_expiry_minutes INTEGER,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' REFERENCES topic_status_code (code),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  CONSTRAINT uq_topic_tenant_key UNIQUE (tenant_id, key),
  -- Notify's rule for event short names, so a topic sent for an event can take its code as key.
  CONSTRAINT chk_topic_key CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT chk_topic_name CHECK (btrim(name) <> ''),
  CONSTRAINT chk_topic_pending_expiry CHECK (pending_expiry_minutes IS NULL OR pending_expiry_minutes BETWEEN 5 AND 10080)
);

COMMENT ON TABLE topic IS 'Something people can subscribe to, such as road closure alerts. Belongs to one tenant.';
COMMENT ON COLUMN topic.id IS 'CHOSEN''s ID for the topic. The fixed manage-subscriptions link uses it.';
COMMENT ON COLUMN topic.tenant_id IS 'The tenant that owns the topic, set from the caller''s credentials when it''s created. Never changes.';
COMMENT ON COLUMN topic.key IS 'The tenant''s own name for the topic, unique within the tenant, used in URLs and by Notify. A topic sent for a Notify event uses the event''s short name. Never changes.';
COMMENT ON COLUMN topic.name IS 'The topic''s name as subscribers see it.';
COMMENT ON COLUMN topic.description IS 'What subscribers will get, shown on the hosted pages. Optional.';
COMMENT ON COLUMN topic.confirmation_required IS 'Double opt-in, for every channel: new subscriptions stay PENDING until confirmed. Affects only new subscriptions.';
COMMENT ON COLUMN topic.pending_expiry_minutes IS 'Minutes a person has to confirm. Null uses the tenant''s default_pending_expiry_minutes. 5 to 10080.';
COMMENT ON COLUMN topic.status IS 'ACTIVE or ARCHIVED (topic_status_code). An archived topic isn''t offered and returns no recipients.';
COMMENT ON COLUMN topic.created_at IS 'When the topic was created.';
COMMENT ON COLUMN topic.created_by IS 'Who created the topic: the client ID of the tenant''s credentials, or a staff user name.';
COMMENT ON COLUMN topic.updated_at IS 'When the topic, its channels or its filter fields last changed.';
COMMENT ON COLUMN topic.updated_by IS 'Who last changed the topic, its channels or its filter fields.';

CREATE TABLE topic_channel (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES topic (id),
  channel VARCHAR(20) NOT NULL REFERENCES channel_code (code),
  confirmation_template_id VARCHAR(100),
  confirmation_template_inline JSONB,
  welcome_template_id VARCHAR(100),
  welcome_template_inline JSONB,
  opt_out_reply_template_id VARCHAR(100),
  opt_out_reply_template_inline JSONB,
  sms_keyword VARCHAR(10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  CONSTRAINT uq_topic_channel UNIQUE (topic_id, channel),
  -- Keywords are unique across CHOSEN, so a text can be matched to a topic without knowing
  -- which tenant it's for. Postgres treats nulls as distinct, so email channels don't clash.
  CONSTRAINT uq_topic_channel_sms_keyword UNIQUE (sms_keyword),
  CONSTRAINT chk_topic_channel_sms_keyword CHECK ((channel = 'SMS') = (sms_keyword IS NOT NULL)),
  CONSTRAINT chk_topic_channel_sms_keyword_format CHECK (sms_keyword ~ '^[A-Z0-9]{2,10}$'),
  CONSTRAINT chk_topic_channel_confirmation CHECK (NOT (confirmation_template_id IS NOT NULL AND confirmation_template_inline IS NOT NULL)),
  CONSTRAINT chk_topic_channel_welcome CHECK (NOT (welcome_template_id IS NOT NULL AND welcome_template_inline IS NOT NULL)),
  CONSTRAINT chk_topic_channel_opt_out_reply CHECK (NOT (opt_out_reply_template_id IS NOT NULL AND opt_out_reply_template_inline IS NOT NULL)),
  CONSTRAINT chk_topic_channel_opt_out_reply_sms CHECK (channel = 'SMS' OR (opt_out_reply_template_id IS NULL AND opt_out_reply_template_inline IS NULL))
);

COMMENT ON TABLE topic_channel IS 'A channel a topic is offered on, with its settings. At most one row per topic and channel. Each template is either a Notify template ID or inline content, never both.';
COMMENT ON COLUMN topic_channel.id IS 'CHOSEN''s ID for the channel row.';
COMMENT ON COLUMN topic_channel.topic_id IS 'The topic offered on this channel.';
COMMENT ON COLUMN topic_channel.channel IS 'EMAIL or SMS (channel_code).';
COMMENT ON COLUMN topic_channel.confirmation_template_id IS 'Notify template for the message asking the person to confirm. Required, or its inline form, when the topic requires confirmation.';
COMMENT ON COLUMN topic_channel.confirmation_template_inline IS 'The confirmation message itself, as {"subject","body"} for email or {"body"} for SMS. An email body includes ((confirmUrl)).';
COMMENT ON COLUMN topic_channel.welcome_template_id IS 'Notify template sent when a subscription becomes ACTIVE. Optional.';
COMMENT ON COLUMN topic_channel.welcome_template_inline IS 'The welcome message itself, as {"subject","body"} for email or {"body"} for SMS. Optional.';
COMMENT ON COLUMN topic_channel.opt_out_reply_template_id IS 'SMS only: Notify template for the reply to <keyword> OFF. Optional; CHOSEN''s default is used without one.';
COMMENT ON COLUMN topic_channel.opt_out_reply_template_inline IS 'SMS only: the reply to <keyword> OFF itself, as {"body"}. Optional.';
COMMENT ON COLUMN topic_channel.sms_keyword IS 'SMS only, and required there: the topic''s keyword, e.g. ROADS, unique across CHOSEN. Used in <keyword> YES and <keyword> OFF.';
COMMENT ON COLUMN topic_channel.created_at IS 'When the channel was added.';
COMMENT ON COLUMN topic_channel.created_by IS 'Who added the channel.';
COMMENT ON COLUMN topic_channel.updated_at IS 'When the channel''s settings last changed.';
COMMENT ON COLUMN topic_channel.updated_by IS 'Who last changed the channel''s settings.';

CREATE TABLE filter_field (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES topic (id),
  name VARCHAR(63) NOT NULL,
  label VARCHAR(200),
  data_type VARCHAR(20) NOT NULL DEFAULT 'TEXT' REFERENCES filter_data_type_code (code),
  match_type VARCHAR(20) NOT NULL DEFAULT 'EXACT' REFERENCES filter_match_type_code (code),
  allow_multiple BOOLEAN NOT NULL DEFAULT TRUE,
  required BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_values JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(200),
  CONSTRAINT uq_filter_field_topic_name UNIQUE (topic_id, name),
  CONSTRAINT chk_filter_field_name CHECK (name ~ '^[a-z][a-z0-9_]{0,62}$'),
  CONSTRAINT chk_filter_field_allowed_values CHECK (allowed_values IS NULL OR jsonb_typeof(allowed_values) = 'array')
);

COMMENT ON TABLE filter_field IS 'One way subscribers can narrow a topic, such as by region. Keeps the model generic: each topic declares its own.';
COMMENT ON COLUMN filter_field.id IS 'CHOSEN''s ID for the filter field.';
COMMENT ON COLUMN filter_field.topic_id IS 'The topic the field belongs to.';
COMMENT ON COLUMN filter_field.name IS 'The field''s key in a subscription''s filters, e.g. region. Unique within the topic. Never changes.';
COMMENT ON COLUMN filter_field.label IS 'The field''s name as people see it on the manage page, e.g. Region. Optional.';
COMMENT ON COLUMN filter_field.data_type IS 'What kind of values the field holds (filter_data_type_code). Only TEXT in phase 1.';
COMMENT ON COLUMN filter_field.match_type IS 'How a subscriber''s values are compared with an event''s (filter_match_type_code). Only EXACT in phase 1.';
COMMENT ON COLUMN filter_field.allow_multiple IS 'Whether a subscriber can choose more than one value.';
COMMENT ON COLUMN filter_field.required IS 'Whether a subscriber must choose at least one value. If false, choosing none matches every value.';
COMMENT ON COLUMN filter_field.allowed_values IS 'A JSON array of the values subscribers can choose from. Null accepts any text.';
COMMENT ON COLUMN filter_field.created_at IS 'When the field was added.';
COMMENT ON COLUMN filter_field.created_by IS 'Who added the field.';
COMMENT ON COLUMN filter_field.updated_at IS 'When the field last changed.';
COMMENT ON COLUMN filter_field.updated_by IS 'Who last changed the field.';

COMMIT;
