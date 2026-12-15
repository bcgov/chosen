import type { INestApplication } from '@nestjs/common'
import { VersioningType } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type { OpenAPIObject } from '@nestjs/swagger'
import { SwaggerModule } from '@nestjs/swagger'
import { buildOpenApiConfig } from '../src/docs/openapi-config'
import { createTestSchema, dropTestSchema } from './support/database'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

type Operation = {
  operationId?: string
  summary?: string
  tags?: string[]
  security?: unknown[]
  responses: Record<string, { description?: string }>
}
type Schema = {
  description?: string
  properties?: Record<string, { description?: string; $ref?: string; allOf?: unknown[] }>
}

/**
 * The generated document is becoming the API's contract, so it has to carry the documentation
 * docs/openapi.yaml does. These checks keep a route or DTO from going in undocumented.
 */
describe('generated API document', () => {
  let app: INestApplication
  let schema: string
  let document: OpenAPIObject

  beforeAll(async () => {
    schema = await createTestSchema()
    process.env.POSTGRES_SCHEMA = schema
    const { AppModule } = await import('../src/app.module.js')
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    app.setGlobalPrefix('api')
    app.enableVersioning({ type: VersioningType.URI, prefix: 'v' })
    await app.init()
    document = SwaggerModule.createDocument(app, buildOpenApiConfig())
  })

  afterAll(async () => {
    await app?.close()
    await dropTestSchema(schema)
  })

  // Every versioned route: the domain API, as opposed to health, metrics and the root.
  const apiOperations = () =>
    Object.entries(document.paths)
      .filter(([route]) => route.startsWith('/api/v1/'))
      .flatMap(([route, item]) =>
        Object.entries(item as Record<string, Operation>).map(([method, operation]) => ({
          name: `${method.toUpperCase()} ${route}`,
          operation,
        })),
      )

  it('has the tenant admin operations, under the operation IDs the design uses', () => {
    const ids = apiOperations().map(({ operation }) => operation.operationId)
    expect(ids).toEqual(expect.arrayContaining(['listTenants', 'createTenant', 'updateTenant']))
  })

  it('gives every operation an ID, summary, tag and security, and every response a description', () => {
    for (const { name, operation } of apiOperations()) {
      expect(operation.operationId, name).toBeTruthy()
      expect(operation.summary, name).toBeTruthy()
      expect(operation.tags?.length, name).toBeGreaterThan(0)
      expect(operation.security?.length, name).toBeGreaterThan(0)
      for (const [status, response] of Object.entries(operation.responses)) {
        expect(response.description, `${name} ${status}`).toBeTruthy()
      }
    }
  })

  it('describes every property of every schema', () => {
    const schemas = document.components?.schemas as Record<string, Schema>
    for (const [schemaName, definition] of Object.entries(schemas)) {
      for (const [property, value] of Object.entries(definition.properties ?? {})) {
        // A property that only refers to another schema takes its description from that one.
        if (value.$ref) continue
        expect(value.description, `${schemaName}.${property}`).toBeTruthy()
      }
    }
  })

  it('names schemas as the design does, not after the DTO classes', () => {
    const names = Object.keys(document.components?.schemas ?? {})
    expect(names).toEqual(
      expect.arrayContaining(['Tenant', 'TenantPage', 'TenantCreate', 'TenantUpdate', 'Problem']),
    )
    expect(names.filter((name) => name.endsWith('Dto'))).toEqual([])
  })

  it('declares the security schemes callers use', () => {
    expect(Object.keys(document.components?.securitySchemes ?? {}).sort()).toEqual([
      'adminAuth',
      'notifyAuth',
      'tenantAuth',
      'tenantUserAuth',
      'webhookSignature',
    ])
  })
})
