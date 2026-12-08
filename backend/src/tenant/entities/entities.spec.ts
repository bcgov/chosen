import { readFileSync } from 'node:fs'
import path from 'node:path'
import { getMetadataArgsStorage } from 'typeorm'
import { ApiClientSystemRoleCode } from './api-client-system-role-code.entity'
import { ApiClient } from './api-client.entity'
import { TenantStatusCode } from './tenant-status-code.entity'
import { Tenant } from './tenant.entity'

/**
 * These entities are hand-mapped onto tables Flyway owns, so a mistyped `name:` compiles, passes
 * every mocked test, and fails only against a real database. Reading the migration and comparing
 * column names catches that here instead.
 *
 * Metadata comes from `getMetadataArgsStorage()`, which the decorators fill at import time, so
 * no database connection is needed and this runs in CI.
 */
const MIGRATION = readFileSync(
  path.resolve(__dirname, '../../../../migrations/sql/V1.1.0__create_lookup_tables_and_tenant.sql'),
  'utf8',
)

/** The column names inside one `CREATE TABLE chosen.<table> ( ... );` block. */
function columnsDeclaredFor(table: string): string[] {
  const start = MIGRATION.indexOf(`CREATE TABLE\n  chosen.${table} (`)
  expect(start, `no CREATE TABLE block for ${table}`).toBeGreaterThan(-1)

  const body = MIGRATION.slice(start, MIGRATION.indexOf('\n  );', start))
  return body
    .split('\n')
    .map((line) => /^\s{4}([a-z_]+)\s/.exec(line)?.[1])
    .filter((name): name is string => name !== undefined && name !== 'CONSTRAINT')
}

function entityTable(target: NewableFunction): string {
  const table = getMetadataArgsStorage().tables.find((t) => t.target === target)
  expect(table?.name, `${target.name} has no @Entity name`).toBeDefined()
  return table?.name as string
}

/** Database column names the entity declares, excluding relation join columns. */
function entityColumns(target: NewableFunction): string[] {
  return getMetadataArgsStorage()
    .columns.filter((c) => c.target === target)
    .map((c) => c.options.name ?? c.propertyName)
}

describe('tenant entities match migration V1.1.0', () => {
  const cases: Array<[string, NewableFunction, string]> = [
    ['Tenant', Tenant, 'tenant'],
    ['TenantStatusCode', TenantStatusCode, 'tenant_status_code'],
    ['ApiClient', ApiClient, 'api_client'],
    ['ApiClientSystemRoleCode', ApiClientSystemRoleCode, 'api_client_system_role_code'],
  ]

  it.each(cases)('%s maps to the %s table', (_name, target, expectedTable) => {
    expect(entityTable(target)).toBe(expectedTable)
  })

  it.each(cases)('every %s column exists in the migration', (_name, target, table) => {
    const declared = columnsDeclaredFor(table)
    expect(declared.length).toBeGreaterThan(0)

    for (const column of entityColumns(target)) {
      expect(declared, `${table}.${column} is not in V1.1.0`).toContain(column)
    }
  })

  it.each(cases)('never leaves a %s column reflected as Object', (_name, target) => {
    // `@Column()` takes its type from `design:type` reflection when none is given. A property
    // typed `string | null` reflects as `Object`, and TypeORM then throws
    // `Data type "Object" ... is not supported` the first time the entity touches a database -
    // after tsc, eslint and every mocked test have passed. The fix is an explicit
    // `type: 'varchar'`. AGENTS.md flags this for enums; unions do it too.
    const columns = getMetadataArgsStorage().columns.filter((c) => c.target === target)
    expect(columns.length).toBeGreaterThan(0)

    for (const column of columns) {
      expect(
        column.options.type,
        `${target.name}.${column.propertyName} reflects as Object; give it an explicit type`,
      ).not.toBe(Object)
    }
  })

  it('does not hardcode a schema, so POSTGRES_SCHEMA governs', () => {
    for (const [, target] of cases) {
      const table = getMetadataArgsStorage().tables.find((t) => t.target === target)
      expect(table?.schema).toBeUndefined()
    }
  })

  it('keeps the tenant external_id out of the API id position', () => {
    // The API returns the CSTAR external_id as tenantId; the uuid primary key never leaves
    // CHOSEN. Both columns must exist and stay distinct.
    const columns = entityColumns(Tenant)
    expect(columns).toContain('id')
    expect(columns).toContain('external_id')
  })
})

describe('migration V1.1.0 guards the data model rules', () => {
  it('requires https on the tenant redirect URL', () => {
    // The hosted pages redirect only to this saved value, so a plain-http value must not be
    // storable - this is the open-redirect guard, not cosmetic.
    expect(MIGRATION).toContain('tenant_redirect_url_is_https')
    expect(MIGRATION).toContain("redirect_url LIKE 'https://%'")
  })

  it('forces an api_client to be either tenant-scoped or a system role, never both', () => {
    expect(MIGRATION).toContain('api_client_tenant_xor_system_role')
  })

  it('seeds every code the OpenAPI contract exposes', () => {
    const expected = [
      // Channel
      'EMAIL',
      'SMS',
      // Tenant status
      'SUSPENDED',
      // Topic status
      'ARCHIVED',
      // Subscription status
      'PENDING',
      'UNSUBSCRIBED',
      'EXPIRED',
      // Consent action
      'OPT_IN',
      'FILTERS_CHANGED',
      'OPT_OUT',
      'ADDRESS_CHANGED',
      // Consent method
      'WEB_FORM',
      'ASSISTED',
      'IMPORT',
      'CONFIRM_LINK',
      'SMS_REPLY',
      'UNSUBSCRIBE_LINK',
      'ONE_CLICK',
      'MANAGE_PAGE',
      'SMS_KEYWORD',
      'RESUBSCRIBE_PAGE',
      'SYSTEM',
      // Suppression reason
      'STOP',
      'BOUNCE',
      'COMPLAINT',
      'MANUAL',
      // Token purpose
      'RESUBSCRIBE',
      // Filters, phase 1 only
      'TEXT',
      'EXACT',
      // System role
      'NOTIFY',
    ]

    for (const code of expected) {
      expect(MIGRATION, `${code} is not seeded`).toContain(`'${code}'`)
    }
  })

  it('keeps seeds idempotent so a re-run cannot fail', () => {
    const inserts = MIGRATION.match(/INSERT INTO/g) ?? []
    const guards = MIGRATION.match(/ON CONFLICT \(code\) DO NOTHING/g) ?? []
    expect(inserts).toHaveLength(11)
    expect(guards).toHaveLength(inserts.length)
  })
})
