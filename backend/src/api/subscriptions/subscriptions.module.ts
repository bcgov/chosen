import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiClientsModule } from '../api-clients/api-clients.module'
import {
  NotYetSentSubscriptionMessages,
  SUBSCRIPTION_MESSAGES,
} from '../../services/notify/subscription-messages'
import { TopicsModule } from '../topics/topics.module'
import { SuppressionsModule } from '../suppressions/suppressions.module'
import { ConsentEventsController } from './consent-events.controller'
import { ContactsController } from './contacts.controller'
import { ContactsService } from './contacts.service'
import { ConsentEvent } from './entities/consent-event.entity'
import { Contact } from './entities/contact.entity'
import { SubscriptionFilterValue } from './entities/subscription-filter-value.entity'
import { Subscription } from './entities/subscription.entity'
import { SubscriptionPresenter } from './subscription-presenter'
import { SubscriptionsController } from './subscriptions.controller'
import { SubscriptionsService } from './subscriptions.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([Contact, Subscription, SubscriptionFilterValue, ConsentEvent]),
    ApiClientsModule,
    TopicsModule,
    SuppressionsModule,
  ],
  controllers: [SubscriptionsController, ContactsController, ConsentEventsController],
  providers: [
    SubscriptionsService,
    ContactsService,
    SubscriptionPresenter,
    { provide: SUBSCRIPTION_MESSAGES, useClass: NotYetSentSubscriptionMessages },
  ],
})
export class SubscriptionsModule {}
