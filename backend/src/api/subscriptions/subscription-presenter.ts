import { Injectable } from '@nestjs/common'
import { PiiCryptoService } from '../../personal-data/pii-crypto.service'
import type { Contact } from './entities/contact.entity'
import type { Subscription } from './entities/subscription.entity'
import type { Filters } from './filters'
import { ContactResponseDto } from './schemas/contact-response.dto'
import { SubscriptionResponseDto } from './schemas/subscription-response.dto'

/**
 * Turns stored subscriptions and contacts into API responses, decrypting the address and
 * external subject ID on the way out. The only other place that decrypts them is
 * RecipientsService, which streams too many rows to load as entities.
 */
@Injectable()
export class SubscriptionPresenter {
  constructor(private readonly crypto: PiiCryptoService) {}

  /** `subscription` needs its topic, contact and filter values (with their fields) loaded. */
  subscription(subscription: Subscription): SubscriptionResponseDto {
    const contact = this.contact(subscription.contact)
    return {
      id: subscription.id,
      topicKey: subscription.topic.key,
      contactId: contact.id,
      channel: contact.channel,
      address: contact.address,
      externalSubjectId: contact.externalSubjectId,
      status: subscription.status,
      filters: filtersOf(subscription),
      // Suppressions arrive in step 5 of the build; until then nothing is suppressed.
      suppressed: false,
      createdAt: subscription.subscribedAt.toISOString(),
      confirmedAt: subscription.confirmedAt?.toISOString() ?? null,
      unsubscribedAt: subscription.unsubscribedAt?.toISOString() ?? null,
      pendingExpiresAt: subscription.pendingExpiresAt?.toISOString() ?? null,
    }
  }

  contact(contact: Contact): ContactResponseDto {
    return {
      id: contact.id,
      channel: contact.channel,
      address: this.crypto.decrypt(contact.addressEncrypted, contact.keyVersion),
      externalSubjectId: contact.externalSubjectIdEncrypted
        ? this.crypto.decrypt(contact.externalSubjectIdEncrypted, contact.keyVersion)
        : null,
      verifiedAt: contact.verifiedAt?.toISOString() ?? null,
      suppressed: false,
      replacedBy: contact.replacedBy,
    }
  }
}

/** A subscription's filter values, grouped by field name. Needs filterValues.filterField. */
export function filtersOf(subscription: Subscription): Filters {
  const filters: Filters = {}
  for (const value of subscription.filterValues ?? []) {
    const name = value.filterField.name
    ;(filters[name] ??= []).push(value.valueText)
  }
  for (const values of Object.values(filters)) values.sort()
  return filters
}
