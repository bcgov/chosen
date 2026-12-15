import { GUARDS_METADATA } from '@nestjs/common/constants'
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core'
import { SwaggerModule } from '@nestjs/swagger'
import request from 'supertest'
import {
  NotifyClientGuard,
  TenantClientGuard,
} from '../src/api/api-clients/guards/service-client.guard'
import { NotifyWebhookGuard } from '../src/api/inbound/guards/notify-webhook.guard'
import { authenticatesCaller } from '../src/common/decorators/authenticates-caller.decorator'
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator'
import { ROLES_KEY } from '../src/common/decorators/roles.decorator'
import { ChosenAdminGuard } from '../src/common/guards/chosen-admin.guard'
import { TenantUserGuard } from '../src/services/cstar/tenant-user.guard'
import { buildOpenApiConfig } from '../src/docs/openapi-config'
import { CstarRole } from '../src/enum/cstar-role.enum'
import { SsoRole } from '../src/enum/sso-role.enum'
import { HealthController } from '../src/health.controller'
import { MetricsController } from '../src/metrics.controller'
import type { TestApp } from './support/app'
import { createTestApp } from './support/app'

vi.mock('jwks-rsa', async () => (await import('./support/tokens.js')).jwksRsaMock)

/** The only routes anyone may call without credentials. */
const PUBLIC_ROUTES = ['GET /api/health', 'GET /api/health/live', 'GET /api/metrics']
const PUBLIC_CONTROLLERS: unknown[] = [HealthController, MetricsController]
/** Served by SwaggerModule, outside Nest's guards: public on purpose, and nothing else may be. */
const DOCS = /^\/api\/docs(-json|-yaml|\/.*)?$/

const SSO_ROLES = new Set<string>(Object.values(SsoRole))
const CSTAR_ROLES = new Set<string>(Object.values(CstarRole))

/**
 * What each authenticating guard needs from a route before it admits anyone. A guard that
 * isn't listed fails the test, so a new one can't be added without deciding its rule here.
 */
const GUARD_RULES = new Map<unknown, (roles: string[]) => string | null>([
  [ChosenAdminGuard, (roles) => (roles.some((r) => SSO_ROLES.has(r)) ? null : 'no SsoRole')],
  [TenantUserGuard, (roles) => (roles.some((r) => CSTAR_ROLES.has(r)) ? null : 'no CstarRole')],
  // The guard itself is the role: it admits only that kind of credential.
  [TenantClientGuard, () => null],
  [NotifyClientGuard, () => null],
  [NotifyWebhookGuard, () => null],
])

type Layer = { route?: { path: string; methods: Record<string, boolean> } }

describe('route security', () => {
  let t: TestApp
  let served: string[]

  beforeAll(async () => {
    // Swagger is set up as bootstrap() does, so the docs routes are among those checked.
    t = await createTestApp(undefined, (app) =>
      SwaggerModule.setup(
        '/api/docs',
        app,
        SwaggerModule.createDocument(app, buildOpenApiConfig()),
      ),
    )
    const router = t.app.getHttpAdapter().getInstance().router as { stack: Layer[] }
    served = router.stack.flatMap((layer) => {
      const methods = Object.keys(layer.route?.methods ?? {})
      // Nest mounts middleware, such as the HTTP logger, for every method; a handler is mounted
      // for one. Middleware only passes the request on, so it isn't a route to check.
      if (methods.length !== 1) return []
      return [`${methods[0]!.toUpperCase()} ${layer.route!.path}`]
    })
  })

  afterAll(async () => {
    await t?.close()
  })

  it('serves every public route, so the checks below are not vacuous', () => {
    expect(served).toEqual(expect.arrayContaining(PUBLIC_ROUTES))
    expect(served.length).toBeGreaterThan(PUBLIC_ROUTES.length + 10)
  })

  it('refuses every other route without credentials, with 401', async () => {
    const open: string[] = []
    for (const route of served) {
      const [method, path] = route.split(' ') as [string, string]
      if (PUBLIC_ROUTES.includes(route) || DOCS.test(path)) continue
      // Any value fills a path parameter: the caller is refused before it's read.
      const url = path.replace(/:\w+/g, '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31')
      const response = await request(t.app.getHttpServer())[
        method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'
      ](url)
      if (response.status !== 401) open.push(`${route} answered ${response.status}`)
    }
    expect(open).toEqual([])
  })

  it('answers the public routes without credentials', async () => {
    for (const route of PUBLIC_ROUTES) {
      const path = route.split(' ')[1]!
      await request(t.app.getHttpServer()).get(path).expect(200)
    }
    await request(t.app.getHttpServer()).get('/api/docs-json').expect(200)
  })

  it('no longer serves the old root route', async () => {
    await request(t.app.getHttpServer()).get('/api').expect(404)
  })

  it('marks only health and metrics @Public, and gives every other handler an authenticating guard with its roles', () => {
    const reflector = t.app.get(Reflector)
    const scanner = new MetadataScanner()
    const wrappers = [...t.app.get(ModulesContainer, { strict: false }).values()].flatMap(
      (module) => [...module.controllers.values()],
    )
    expect(wrappers.length).toBeGreaterThan(5)
    const problems: string[] = []
    for (const wrapper of wrappers) {
      const controller = wrapper.metatype as (new (...args: never[]) => object) | null
      if (!controller) continue
      for (const name of scanner.getAllMethodNames(controller.prototype)) {
        const handler = (controller.prototype as Record<string, () => unknown>)[name]!
        const where = `${controller.name}.${name}`
        const targets = [handler, controller]
        if (reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
          if (!PUBLIC_CONTROLLERS.includes(controller)) problems.push(`${where} is @Public`)
          continue
        }
        const guards = reflector
          .getAllAndMerge<unknown[]>(GUARDS_METADATA, targets)
          .filter(authenticatesCaller)
          .map((guard) => (typeof guard === 'function' ? guard : (guard as object).constructor))
        if (guards.length === 0) problems.push(`${where} has no authenticating guard`)
        const roles = reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, targets) ?? []
        for (const guard of guards) {
          const rule = GUARD_RULES.get(guard)
          const problem = rule
            ? rule(roles)
            : `uses ${(guard as { name: string }).name}, which has no rule here`
          if (problem) problems.push(`${where}: ${problem}`)
        }
      }
    }
    expect(problems).toEqual([])
  })
})
