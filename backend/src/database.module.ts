import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiClient } from './api/api-clients/entities/api-client.entity'
import { Tenant } from './api/admin/tenants/entities/tenant.entity'
import { Topic } from './api/topics/entities/topic.entity'
import { TopicChannel } from './api/topics/entities/topic-channel.entity'
import { FilterField } from './api/topics/entities/filter-field.entity'
import { Contact } from './api/subscriptions/entities/contact.entity'
import { Subscription } from './api/subscriptions/entities/subscription.entity'
import { SubscriptionFilterValue } from './api/subscriptions/entities/subscription-filter-value.entity'
import { ConsentEvent } from './api/subscriptions/entities/consent-event.entity'
import { CstarRoleCache } from './services/cstar/entities/cstar-role-cache.entity'
import { Suppression } from './api/suppressions/entities/suppression.entity'

const dbHost = process.env.POSTGRES_HOST || 'localhost'
const dbUser = process.env.POSTGRES_USER || 'postgres'
const dbPassword = process.env.POSTGRES_PASSWORD || 'default'
const dbPort = Number.parseInt(process.env.POSTGRES_PORT || '5432', 10)
const dbName = process.env.POSTGRES_DATABASE || 'postgres'
const dbSchema = process.env.POSTGRES_SCHEMA || 'chosen'

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: dbHost,
      port: dbPort,
      username: dbUser,
      password: dbPassword,
      database: dbName,
      schema: dbSchema,
      // Add each entity as it's written.
      entities: [
        Tenant,
        ApiClient,
        Topic,
        TopicChannel,
        FilterField,
        Contact,
        Subscription,
        SubscriptionFilterValue,
        ConsentEvent,
        CstarRoleCache,
        Suppression,
      ],
      synchronize: false, // Flyway owns the schema (migrations/sql)
      logging: process.env.NODE_ENV !== 'production' ? ['query', 'error'] : ['error'],
      maxQueryExecutionTime: 1000,
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
