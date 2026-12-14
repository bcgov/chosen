import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AdminTenantsController } from './admin-tenants.controller'
import { Tenant } from './entities/tenant.entity'
import { TenantsService } from './tenants.service'

@Module({
  imports: [TypeOrmModule.forFeature([Tenant])],
  controllers: [AdminTenantsController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
