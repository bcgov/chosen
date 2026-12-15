import type { INestApplication } from '@nestjs/common'
import { VersioningType } from '@nestjs/common'
import type { TestingModuleBuilder } from '@nestjs/testing'
import { Test } from '@nestjs/testing'
import { createTestSchema, dropTestSchema, sql } from './database'
import { signToken } from './tokens'

export interface TestApp {
  app: INestApplication
  schema: string
  close(): Promise<void>
}

/**
 * The whole app, as bootstrap() builds it, on a freshly migrated schema of its own. Test files
 * must mock jwks-rsa themselves (see tokens.ts), because vi.mock only applies to the file it's in.
 */
export async function createTestApp(
  customise: (builder: TestingModuleBuilder) => TestingModuleBuilder = (builder) => builder,
  /** Runs before init(), as bootstrap() sets up Swagger before the app listens. */
  beforeInit: (app: INestApplication) => void = () => undefined,
): Promise<TestApp> {
  const schema = await createTestSchema()
  // DatabaseModule reads the schema when it's first imported, so set it before importing.
  process.env.POSTGRES_SCHEMA = schema
  const { AppModule } = await import('../../src/app.module.js')
  const moduleRef = await customise(Test.createTestingModule({ imports: [AppModule] })).compile()
  const app = moduleRef.createNestApplication({ logger: false, rawBody: true })
  app.setGlobalPrefix('api')
  app.enableVersioning({ type: VersioningType.URI, prefix: 'v' })
  beforeInit(app)
  await app.init()
  return {
    app,
    schema,
    close: async () => {
      await app.close()
      await dropTestSchema(schema)
    },
  }
}

export interface TestTenant {
  id: string
  externalId: string
  /** A bearer token for the tenant's app credentials. */
  token: string
}

/**
 * A tenant with one set of app credentials, written straight to the database: issuing
 * credentials through the API arrives in a later step.
 */
export async function createTenantWithClient(schema: string, slug: string): Promise<TestTenant> {
  const externalId = `cstar-${slug}`
  const { rows } = await sql(
    schema,
    'INSERT INTO tenant (external_id, name, slug) VALUES ($1, $2, $3) RETURNING id',
    [externalId, `${slug} service`, slug],
  )
  const id = rows[0].id as string
  const clientId = `TEST-${slug.toUpperCase()}`
  await sql(
    schema,
    "INSERT INTO api_client (client_id, tenant_id, label) VALUES ($1, $2, 'test app')",
    [clientId, id],
  )
  return { id, externalId, token: serviceToken(clientId) }
}

/** A client-credentials token from the apigw realm, for the given client ID. */
export function serviceToken(clientId: string): string {
  return signToken({
    iss: process.env.APIGW_ISSUER,
    aud: process.env.APIGW_AUDIENCE,
    azp: clientId,
    sub: `service-account-${clientId}`,
  })
}
