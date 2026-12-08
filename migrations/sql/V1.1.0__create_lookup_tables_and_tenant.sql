-- Lookup tables, plus the two tables every other CHOSEN table hangs off: tenant and api_client.
--
-- Every *_code table has the same shape, so the columns are described here once instead of on
-- all eleven:
--   code         the value stored in referencing columns, e.g. tenant.status
--   description  what the code means, for developers and API docs
--   display_name sentence case, for the UI. Notify had to retrofit this (its V17), so it is
--                here from the start
--   sort_order   display order; 999 keeps unranked codes last
--   created_*/updated_* who wrote the row and when
--
-- The codes themselves come from docs/data-model.md and the enums in docs/openapi.yaml. Adding
-- a code is a new migration, not an edit to this one.
--
-- These tables are created before the tables that reference them (topic, subscription,
-- suppression, consent_event, action_token), so those foreign keys are declared in the
-- migrations that add those tables.
BEGIN;

-- ---------------------------------------------------------------- lookup tables

CREATE TABLE
  chosen.channel_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.channel_code IS 'How a notification reaches a person. Used by topic_channel, contact and suppression.';

INSERT INTO
  chosen.channel_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('EMAIL', 'Email address', 'Email', 1, 'system', 'system'),
  ('SMS', 'Mobile phone number, texted', 'Text message', 2, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.tenant_status_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.tenant_status_code IS 'Whether a tenant may use CHOSEN. A SUSPENDED tenant keeps its data but its API clients are refused.';

INSERT INTO
  chosen.tenant_status_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('ACTIVE', 'In use; API calls are accepted', 'Active', 1, 'system', 'system'),
  ('SUSPENDED', 'Data kept, API calls refused', 'Suspended', 2, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.api_client_system_role_code (
    code VARCHAR(30) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.api_client_system_role_code IS 'What a system API client is allowed to do. A system client acts across tenants, so it has a role instead of a tenant.';

INSERT INTO
  chosen.api_client_system_role_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  (
    'NOTIFY',
    'Notify calling get_recipients and forwarding inbound messages and delivery events',
    'Notify',
    1,
    'system',
    'system'
  )
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.topic_status_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.topic_status_code IS 'Whether a topic accepts new subscriptions. An ARCHIVED topic keeps its subscriptions and history.';

INSERT INTO
  chosen.topic_status_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('ACTIVE', 'Accepting subscriptions and sends', 'Active', 1, 'system', 'system'),
  ('ARCHIVED', 'Closed to new subscriptions; history kept', 'Archived', 2, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.subscription_status_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.subscription_status_code IS 'Where a subscription is in its life. Only ACTIVE subscriptions receive sends.';

INSERT INTO
  chosen.subscription_status_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('PENDING', 'Waiting for the person to confirm (double opt-in)', 'Pending', 1, 'system', 'system'),
  ('ACTIVE', 'Confirmed; receives sends', 'Active', 2, 'system', 'system'),
  ('UNSUBSCRIBED', 'The person opted out', 'Unsubscribed', 3, 'system', 'system'),
  ('EXPIRED', 'Never confirmed within the topic window', 'Expired', 4, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.filter_data_type_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.filter_data_type_code IS 'The type of a topic filter field value. NUMBER arrives in phase 2.';

INSERT INTO
  chosen.filter_data_type_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('TEXT', 'Compared as text', 'Text', 1, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.filter_match_type_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.filter_match_type_code IS 'How a subscriber value is matched against the values a send carries. MIN and MAX arrive in phase 2.';

INSERT INTO
  chosen.filter_match_type_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('EXACT', 'The send value must equal one the subscriber chose', 'Exact match', 1, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.suppression_reason_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.suppression_reason_code IS 'Why an address is suppressed. STOP and BOUNCE apply to every tenant; the API hides the reason on those, so tenants see only their own MANUAL and COMPLAINT rows.';

INSERT INTO
  chosen.suppression_reason_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('STOP', 'The person texted STOP to a sender number', 'Texted STOP', 1, 'system', 'system'),
  ('BOUNCE', 'Email hard bounce; the address does not exist', 'Hard bounce', 2, 'system', 'system'),
  ('COMPLAINT', 'The person reported an email as spam', 'Spam complaint', 3, 'system', 'system'),
  ('MANUAL', 'A tenant admin suppressed the address', 'Added by an admin', 4, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.consent_action_code (
    code VARCHAR(30) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.consent_action_code IS 'What happened to a subscription, recorded in consent_event. This is the evidence trail if anyone asks for proof of consent.';

INSERT INTO
  chosen.consent_action_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('OPT_IN', 'The person subscribed', 'Subscribed', 1, 'system', 'system'),
  ('CONFIRM', 'The person confirmed a pending subscription', 'Confirmed', 2, 'system', 'system'),
  ('EXPIRE', 'A pending subscription was never confirmed', 'Expired', 3, 'system', 'system'),
  ('FILTERS_CHANGED', 'The person changed which values they receive', 'Filters changed', 4, 'system', 'system'),
  ('OPT_OUT', 'The person unsubscribed', 'Unsubscribed', 5, 'system', 'system'),
  ('ADDRESS_CHANGED', 'The subscription moved to a new address', 'Address changed', 6, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.consent_method_code (
    code VARCHAR(30) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.consent_method_code IS 'How a consent change reached CHOSEN, recorded in consent_event alongside the action.';

INSERT INTO
  chosen.consent_method_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('WEB_FORM', 'A form the person filled in themselves', 'Web form', 1, 'system', 'system'),
  ('ASSISTED', 'Entered by staff on the person''s behalf', 'Assisted by staff', 2, 'system', 'system'),
  ('API', 'A tenant service called the API', 'API', 3, 'system', 'system'),
  ('IMPORT', 'Loaded from an existing list', 'Bulk import', 4, 'system', 'system'),
  ('CONFIRM_LINK', 'The confirmation link in an email', 'Confirmation link', 5, 'system', 'system'),
  ('SMS_REPLY', 'A YES reply to a confirmation text', 'Replied YES', 6, 'system', 'system'),
  ('UNSUBSCRIBE_LINK', 'The unsubscribe link in a message', 'Unsubscribe link', 7, 'system', 'system'),
  ('ONE_CLICK', 'The mail client''s one-click unsubscribe', 'One-click unsubscribe', 8, 'system', 'system'),
  ('MANAGE_PAGE', 'CHOSEN''s manage-subscriptions page', 'Manage page', 9, 'system', 'system'),
  ('SMS_KEYWORD', 'A keyword text such as ROADS OFF', 'Texted a keyword', 10, 'system', 'system'),
  ('RESUBSCRIBE_PAGE', 'The page linked from CHOSEN''s STOP reply', 'Re-subscribe page', 11, 'system', 'system'),
  ('SYSTEM', 'CHOSEN itself, with no person acting', 'System', 12, 'system', 'system')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE
  chosen.token_purpose_code (
    code VARCHAR(20) PRIMARY KEY,
    description VARCHAR(255) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 999,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200)
  );

COMMENT ON TABLE chosen.token_purpose_code IS 'What an action_token lets someone do. Tokens are stored only as a hash.';

INSERT INTO
  chosen.token_purpose_code (code, description, display_name, sort_order, created_by, updated_by)
VALUES
  ('CONFIRM', 'Confirm one pending subscription; single use', 'Confirm', 1, 'system', 'system'),
  ('MANAGE', 'Sign in to the manage page; reusable for 30 minutes', 'Manage', 2, 'system', 'system'),
  (
    'RESUBSCRIBE',
    'Lift a STOP from the page linked in CHOSEN''s reply; single use, belongs to a suppression',
    'Re-subscribe',
    3,
    'system',
    'system'
  )
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------- tenant

CREATE TABLE
  chosen.tenant (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid (),
    external_id VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL REFERENCES chosen.tenant_status_code (code),
    redirect_url VARCHAR(2048),
    default_pending_expiry_minutes INT NOT NULL DEFAULT 1440,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200),
    -- The hosted pages only ever redirect to this saved value, never to a URL carried in a
    -- link. Requiring https here means a plain-http value cannot be saved at all, so the
    -- open-redirect guard does not depend on validation alone.
    CONSTRAINT tenant_redirect_url_is_https CHECK (
      redirect_url IS NULL
      OR redirect_url LIKE 'https://%'
    ),
    CONSTRAINT tenant_default_pending_expiry_positive CHECK (default_pending_expiry_minutes > 0)
  );

COMMENT ON TABLE chosen.tenant IS 'A service that uses CHOSEN. Its own services call as one of its api_client rows and see only its own data.';

COMMENT ON COLUMN chosen.tenant.external_id IS 'The CSTAR tenant ID, the same one Notify uses, so the two systems agree on who a tenant is. Returned by the API as tenantId.';

COMMENT ON COLUMN chosen.tenant.slug IS 'Short name used in CHOSEN''s own URLs.';

COMMENT ON COLUMN chosen.tenant.redirect_url IS 'Where the hosted pages send the person after they confirm or unsubscribe, for every topic; CHOSEN adds topic and result to the query string. Empty means CHOSEN shows its own page.';

COMMENT ON COLUMN chosen.tenant.default_pending_expiry_minutes IS 'Confirmation window for topics that do not set their own.';

-- A CSTAR tenant maps to exactly one CHOSEN tenant; two rows for the same external_id would
-- split one service's data in two.
CREATE UNIQUE INDEX tenant_external_id_key ON chosen.tenant (external_id);

CREATE UNIQUE INDEX tenant_slug_key ON chosen.tenant (slug);

-- ---------------------------------------------------------------- api_client

CREATE TABLE
  chosen.api_client (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid (),
    client_id VARCHAR(255) NOT NULL,
    tenant_id UUID REFERENCES chosen.tenant (id),
    system_role VARCHAR(30) REFERENCES chosen.api_client_system_role_code (code),
    label VARCHAR(255) NOT NULL,
    flow VARCHAR(50),
    issued_by VARCHAR(200),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    rotated_at TIMESTAMPTZ,
    revoked_by VARCHAR(200),
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    created_by VARCHAR(200),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW (),
    updated_by VARCHAR(200),
    -- A client acts either for one tenant or across tenants in a system role, never both and
    -- never neither: with both unset there would be nothing to scope its queries by.
    CONSTRAINT api_client_tenant_xor_system_role CHECK (
      (
        tenant_id IS NOT NULL
        AND system_role IS NULL
      )
      OR (
        tenant_id IS NULL
        AND system_role IS NOT NULL
      )
    )
  );

COMMENT ON TABLE chosen.api_client IS 'A set of client credentials that may call CHOSEN''s API, and who it calls as. The client secret is returned once when issued and is never stored.';

COMMENT ON COLUMN chosen.api_client.client_id IS 'The client ID from the API Services Portal. Matched against the azp claim on an incoming token.';

COMMENT ON COLUMN chosen.api_client.tenant_id IS 'The tenant this client calls as. Empty for a system client.';

COMMENT ON COLUMN chosen.api_client.system_role IS 'What a cross-tenant client may do, e.g. NOTIFY. Empty for a tenant client.';

COMMENT ON COLUMN chosen.api_client.flow IS 'The OAuth flow the portal reported for these credentials.';

COMMENT ON COLUMN chosen.api_client.revoked_at IS 'When the credentials were revoked. A revoked client is refused; rows are never deleted.';

CREATE UNIQUE INDEX api_client_client_id_key ON chosen.api_client (client_id);

-- Every authenticated request looks a client up by its azp claim and must then scope queries by
-- tenant, so both lookups are indexed.
CREATE INDEX api_client_tenant_id_idx ON chosen.api_client (tenant_id);

COMMIT;
