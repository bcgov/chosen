import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiClient } from './entities/api-client.entity'

/**
 * Import this in any module whose controllers use TenantClientGuard or NotifyClientGuard:
 * Nest builds a route's guards in the controller's module, and they need this repository.
 */
@Module({
  imports: [TypeOrmModule.forFeature([ApiClient])],
  exports: [TypeOrmModule],
})
export class ApiClientsModule {}
