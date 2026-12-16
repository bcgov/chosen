import { Injectable } from '@nestjs/common'
import { PiiCryptoService } from '../../personal-data/pii-crypto.service'
import { SuppressionsService } from '../suppressions/suppressions.service'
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
  constructor(
    private readonly crypto: PiiCryptoService,
    private readonly suppressions: SuppressionsService,
  ) {}

  /** Each needs its topic, contact and filter values (with their fields) loaded. */
  async subscriptions(subscriptions: Subscription[]): Promise<SubscriptionResponseDto[]> {
    const suppressed = await this.suppressedOf(subscriptions.map((s) => s.contact))
    return subscriptions.map((subscription) => {
      const contact = this.present(subscription.contact, suppressed)
      return {
        id: subscription.id,
        topicKey: subscription.topic.key,
        contactId: contact.id,
        channel: contact.channel,
        address: contact.address,
        externalSubjectId: contact.externalSubjectId,
        status: subscription.status,
        filters: filtersOf(subscription),
        suppressed: contact.suppressed,
        createdAt: subscription.subscribedAt.toISOString(),
        confirmedAt: subscription.confirmedAt?.toISOString() ?? null,
        unsubscribedAt: subscription.unsubscribedAt?.toISOString() ?? null,
        pendingExpiresAt: subscription.pendingExpiresAt?.toISOString() ?? null,
      }
    })
  }

  async subscription(subscription: Subscription): Promise<SubscriptionResponseDto> {
    const [presented] = await this.subscriptions([subscription])
    return presented!
  }

  async contacts(contacts: Contact[]): Promise<ContactResponseDto[]> {
    const suppressed = await this.suppressedOf(contacts)
    return contacts.map((contact) => this.present(contact, suppressed))
  }

  async contact(contact: Contact): Promise<ContactResponseDto> {
    const [presented] = await this.contacts([contact])
    return presented!
  }

  /** Every contact here belongs to one tenant: the caller's. */
  private async suppressedOf(contacts: Contact[]): Promise<Set<string>> {
    const tenantId = contacts[0]?.tenantId
    return tenantId ? this.suppressions.suppressedKeys(tenantId, contacts) : new Set()
  }

  private present(contact: Contact, suppressed: Set<string>): ContactResponseDto {
    return {
      id: contact.id,
      channel: contact.channel,
      address: this.crypto.decrypt(contact.addressEncrypted, contact.keyVersion),
      externalSubjectId: contact.externalSubjectIdEncrypted
        ? this.crypto.decrypt(contact.externalSubjectIdEncrypted, contact.keyVersion)
        : null,
      verifiedAt: contact.verifiedAt?.toISOString() ?? null,
      suppressed: suppressed.has(`${contact.channel}:${contact.addressHash}`),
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
