import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Tenant } from '../admin/tenants/entities/tenant.entity'
import { ApiClientsModule } from '../api-clients/api-clients.module'
import { SuppressionsModule } from '../suppressions/suppressions.module'
import { DeliveryEventsController } from './delivery-events.controller'

/** Notify's webhooks. Inbound texts arrive here too, once CHOSEN can reply through Notify. */
@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), ApiClientsModule, SuppressionsModule],
  controllers: [DeliveryEventsController],
})
export class InboundModule {}
