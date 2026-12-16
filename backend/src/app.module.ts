import type { MiddlewareConsumer } from '@nestjs/common'
import { Module, RequestMethod } from '@nestjs/common'
import { HTTPLoggerMiddleware } from './middleware/req.res.logger'
import { DatabaseModule } from './database.module'
import { ConfigModule } from '@nestjs/config'
import { MetricsController } from './metrics.controller'
import { TerminusModule } from '@nestjs/terminus'
import { HealthController } from './health.controller'
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core'
import { ExplicitAuthGuard } from './common/guards/explicit-auth.guard'
import { AuthModule } from './auth/auth.module'
import { ProblemFilter } from './common/problem/problem.filter'
import { createValidationPipe } from './common/validation/validation.pipe'
import { ApiClientsModule } from './api/api-clients/api-clients.module'
import { TenantsModule } from './api/admin/tenants/tenants.module'
import { TenantSettingsModule } from './api/tenant-settings/tenant-settings.module'
import { TopicsModule } from './api/topics/topics.module'
import { SubscriptionsModule } from './api/subscriptions/subscriptions.module'
import { PersonalDataModule } from './personal-data/personal-data.module'
import { RecipientsModule } from './api/recipients/recipients.module'
import { SuppressionsModule } from './api/suppressions/suppressions.module'
import { InboundModule } from './api/inbound/inbound.module'

@Module({
  imports: [
    ConfigModule.forRoot({ ignoreEnvFile: true, isGlobal: true }),
    TerminusModule,
    DatabaseModule,
    AuthModule,
    ApiClientsModule,
    PersonalDataModule,
    TenantsModule,
    TenantSettingsModule,
    TopicsModule,
    SubscriptionsModule,
    RecipientsModule,
    SuppressionsModule,
    InboundModule,
  ],
  controllers: [MetricsController, HealthController],
  // Registered here rather than in bootstrap() so every app built from AppModule, tests
  // included, fails closed, validates and reports errors the same way.
  providers: [
    { provide: APP_GUARD, useClass: ExplicitAuthGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
export class AppModule {
  // let's add a middleware on all routes
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(HTTPLoggerMiddleware)
      .exclude(
        { path: 'metrics', method: RequestMethod.ALL },
        { path: 'health', method: RequestMethod.ALL },
      )
      .forRoutes('*')
  }
}
