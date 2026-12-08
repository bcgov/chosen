import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiClientSystemRoleCode } from './tenant/entities/api-client-system-role-code.entity'
import { ApiClient } from './tenant/entities/api-client.entity'
import { TenantStatusCode } from './tenant/entities/tenant-status-code.entity'
import { Tenant } from './tenant/entities/tenant.entity'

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
      // Add each entity as it's written. The nine remaining *_code tables from V1.1.0 get
      // entities with the modules that read them.
      entities: [Tenant, TenantStatusCode, ApiClient, ApiClientSystemRoleCode],
      synchronize: false, // Flyway owns the schema (migrations/sql)
      logging: process.env.NODE_ENV !== 'production' ? ['query', 'error'] : ['error'],
      maxQueryExecutionTime: 1000,
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
