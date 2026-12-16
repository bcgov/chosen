-- A short-lived cache of CSTAR's answers about tenant staff, so a burst of page loads in CHOSEN's
-- UI doesn't become a burst of CSTAR calls and hit its rate limit. See docs/data-model.md
-- (CSTAR role cache).
--
-- UNLOGGED: it skips the write-ahead log, so it's cheaper to write and comes back empty after a
-- crash, which only means a fresh CSTAR call. One row per staff member and tenant, overwritten
-- on each lookup, so it stays the size of the staff list and needs no cleanup.
--
-- Names aren't schema-qualified: Flyway's default schema is chosen, so these land there.
BEGIN;

CREATE UNLOGGED TABLE cstar_role_cache (
  tenant_external_id VARCHAR(64) NOT NULL,
  sso_user_id VARCHAR(128) NOT NULL,
  roles TEXT[] NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT pk_cstar_role_cache PRIMARY KEY (tenant_external_id, sso_user_id)
);

COMMENT ON TABLE cstar_role_cache IS 'CSTAR''s answer to "what are this staff member''s CHOSEN roles in this tenant?", kept briefly so repeated checks don''t each call CSTAR. Only answers for members are kept; "not a member" is always asked again.';
COMMENT ON COLUMN cstar_role_cache.tenant_external_id IS 'The CSTAR tenant ID the roles are for. Not a foreign key: CSTAR is asked about tenants before CHOSEN checks it has them.';
COMMENT ON COLUMN cstar_role_cache.sso_user_id IS 'The staff member''s IDIR user GUID, from their SSO token.';
COMMENT ON COLUMN cstar_role_cache.roles IS 'The CHOSEN role names CSTAR returned, which may be none.';
COMMENT ON COLUMN cstar_role_cache.expires_at IS 'When to stop trusting the row and ask CSTAR again. A role taken away in CSTAR still works until then.';

COMMIT;
