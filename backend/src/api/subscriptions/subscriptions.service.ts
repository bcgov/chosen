import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { EntityManager } from 'typeorm'
import { DataSource, QueryFailedError } from 'typeorm'
import { Channel } from '../../common/channel.enum'
import { decodeCursor, encodeCursor } from '../../common/pagination/cursor'
import type { SubscriptionMessages } from '../../services/notify/subscription-messages'
import { SUBSCRIPTION_MESSAGES } from '../../services/notify/subscription-messages'
import { requireAddress } from '../../personal-data/address'
import { PiiCryptoService } from '../../personal-data/pii-crypto.service'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import type { Topic } from '../topics/entities/topic.entity'
import { TopicStatus } from '../topics/topic-status.enum'
import { TopicsService } from '../topics/topics.service'
import { ConsentAction, ConsentMethod } from './consent.enum'
import { ConsentEvent } from './entities/consent-event.entity'
import { Contact } from './entities/contact.entity'
import { SubscriptionFilterValue } from './entities/subscription-filter-value.entity'
import { Subscription } from './entities/subscription.entity'
import type { Filters } from './filters'
import { checkFilters, mergeFilters } from './filters'
import { filtersOf } from './subscription-presenter'
import { SubscriptionStatus } from './subscription-status.enum'
import { CreateSubscriptionDto } from './schemas/create-subscription.dto'
import { SubscriptionListQueryDto } from './schemas/subscription-list-query.dto'
import { UnsubscribeRequestDto } from './schemas/unsubscribe-request.dto'
import { UpdateSubscriptionDto } from './schemas/update-subscription.dto'

const UNIQUE_VIOLATION = '23505'
const LIVE = new Set([SubscriptionStatus.PENDING, SubscriptionStatus.ACTIVE])
const RELATIONS = { topic: true, contact: true, filterValues: { filterField: true } } as const

export interface SubscribeResult {
  subscription: Subscription
  /** False when the address was already subscribed and nothing changed. */
  created: boolean
}

/** What a change to a subscription records about who made it. */
export interface ChangeContext {
  /** created_by and updated_by: the calling client. */
  recordedBy: string
  /** The person who acted, as the tenant recorded them. */
  actor?: string
  reason?: string
}

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly topics: TopicsService,
    private readonly crypto: PiiCryptoService,
    @Inject(SUBSCRIPTION_MESSAGES) private readonly messages: SubscriptionMessages,
  ) {}

  async subscribe(
    tenant: Tenant,
    topicKey: string,
    input: CreateSubscriptionDto,
    recordedBy: string,
  ): Promise<SubscribeResult> {
    const topic = await this.topics.get(tenant, topicKey)
    if (topic.status === TopicStatus.ARCHIVED) {
      throw new UnprocessableEntityException(
        `The topic ${topic.key} is archived, so it can't be subscribed to.`,
      )
    }
    if (!topic.channels.some((c) => c.channel === input.channel)) {
      throw new UnprocessableEntityException(
        `The topic ${topic.key} isn't offered by ${input.channel}.`,
      )
    }
    const address = requireAddress(input.channel, input.address)
    const filters = checkFilters(topic.filterFields, input.filters ?? {})

    // Two requests for the same new address can race to create its contact or subscription. The
    // loser hits a unique constraint; trying once more finds what the winner created.
    const attempt = () =>
      this.dataSource.transaction((manager) =>
        this.subscribeIn(manager, tenant, topic, input, address, filters, recordedBy),
      )
    let result: SubscribeResult
    try {
      result = await attempt()
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      result = await attempt()
    }

    if (result.created) {
      await this.announce(result.subscription)
    }
    return { subscription: await this.load(result.subscription.id), created: result.created }
  }

  /** A subscription to one of the tenant's topics. Another tenant's is 404. */
  async get(tenant: Tenant, id: string): Promise<Subscription> {
    const subscription = await this.dataSource.getRepository(Subscription).findOne({
      where: { id, topic: { tenantId: tenant.id } },
      relations: RELATIONS,
    })
    if (!subscription) {
      throw new NotFoundException(`The tenant has no subscription with the ID ${id}.`)
    }
    return subscription
  }

  /** A topic's subscriptions, in ID order, which is stable, so it doubles as the cursor. */
  async list(tenant: Tenant, topicKey: string, query: SubscriptionListQueryDto) {
    const topic = await this.topics.get(tenant, topicKey)
    const after = decodeCursor(query.cursor)
    const rows = this.dataSource
      .getRepository(Subscription)
      .createQueryBuilder('subscription')
      .innerJoinAndSelect('subscription.topic', 'topic')
      .innerJoinAndSelect('subscription.contact', 'contact')
      .leftJoinAndSelect('subscription.filterValues', 'filterValue')
      .leftJoinAndSelect('filterValue.filterField', 'filterField')
      .where('subscription.topic_id = :topicId', { topicId: topic.id })
    if (query.status) rows.andWhere('subscription.status = :status', { status: query.status })
    if (query.channel) rows.andWhere('contact.channel = :channel', { channel: query.channel })
    if (query.address) {
      const channel = query.channel ?? guessChannel(query.address)
      rows.andWhere('contact.address_hash = :addressHash', {
        addressHash: this.crypto.hash(requireAddress(channel, query.address)),
      })
    }
    if (query.externalSubjectId) {
      rows.andWhere('contact.external_subject_id_hash = :subjectHash', {
        subjectHash: this.crypto.hash(query.externalSubjectId),
      })
    }
    if (after) rows.andWhere('subscription.id > :after', { after })

    // Page on subscription IDs first: limiting the joined rows would cut a subscription's
    // filter values short.
    const ids = await rows
      .clone()
      .select('subscription.id', 'id')
      .orderBy('subscription.id')
      .limit(query.limit + 1)
      .getRawMany<{ id: string }>()
    const pageIds = ids.slice(0, query.limit).map((row) => row.id)
    const items =
      pageIds.length === 0
        ? []
        : await rows.andWhereInIds(pageIds).orderBy('subscription.id').getMany()
    const last = pageIds.at(-1)
    return { items, nextCursor: ids.length > query.limit && last ? encodeCursor(last) : null }
  }

  async updateFilters(
    tenant: Tenant,
    id: string,
    input: UpdateSubscriptionDto,
    recordedBy: string,
  ): Promise<Subscription> {
    const subscription = await this.get(tenant, id)
    if (!LIVE.has(subscription.status)) {
      throw new ConflictException(
        `The subscription is ${subscription.status.toLowerCase()}, so its filters can't be changed.`,
      )
    }
    const topic = await this.topics.get(tenant, subscription.topic.key)
    const filters = checkFilters(
      topic.filterFields,
      mergeFilters(filtersOf(subscription), input.filters),
    )
    await this.dataSource.transaction(async (manager) => {
      await replaceFilterValues(manager, subscription.id, topic, filters, recordedBy)
      await manager.update(Subscription, { id: subscription.id }, { updatedBy: recordedBy })
      await recordConsent(
        manager,
        subscription.id,
        ConsentAction.FILTERS_CHANGED,
        ConsentMethod.API,
        {
          recordedBy,
          actor: input.actor,
          filters,
        },
      )
    })
    return this.load(subscription.id)
  }

  /** Ends a pending or active subscription. Any other is returned unchanged. */
  async unsubscribe(
    tenant: Tenant,
    id: string,
    input: UnsubscribeRequestDto,
    recordedBy: string,
  ): Promise<Subscription> {
    const subscription = await this.get(tenant, id)
    if (LIVE.has(subscription.status)) {
      await this.dataSource.transaction((manager) =>
        endSubscription(manager, subscription, {
          recordedBy,
          actor: input.actor,
          reason: input.reason,
        }),
      )
    }
    return this.load(subscription.id)
  }

  /** Ends every pending or active subscription the contact has. */
  async unsubscribeAll(subscriptions: Subscription[], context: ChangeContext): Promise<void> {
    const live = subscriptions.filter((s) => LIVE.has(s.status))
    if (live.length === 0) return
    await this.dataSource.transaction(async (manager) => {
      for (const subscription of live) {
        await endSubscription(manager, subscription, context)
      }
    })
  }

  /** The tenant's subscription's consent history, oldest first. */
  async consentEvents(tenant: Tenant, id: string, limit: number, cursor?: string) {
    await this.get(tenant, id)
    const after = decodeCursor(cursor)
    const query = this.dataSource
      .getRepository(ConsentEvent)
      .createQueryBuilder('event')
      .where('event.subscription_id = :id', { id })
      .orderBy('event.occurred_at', 'ASC')
      .addOrderBy('event.id', 'ASC')
      .take(limit + 1)
    if (after) {
      const [occurredAt, eventId] = after.split('|')
      query.andWhere('(event.occurred_at, event.id) > (:occurredAt, :eventId)', {
        occurredAt,
        eventId,
      })
    }
    const rows = await query.getMany()
    const items = rows.slice(0, limit)
    const last = items.at(-1)
    const nextCursor =
      rows.length > limit && last
        ? encodeCursor(`${last.occurredAt.toISOString()}|${last.id}`)
        : null
    return { items, nextCursor }
  }

  async load(id: string): Promise<Subscription> {
    return this.dataSource
      .getRepository(Subscription)
      .findOneOrFail({ where: { id }, relations: RELATIONS })
  }

  private async subscribeIn(
    manager: EntityManager,
    tenant: Tenant,
    topic: Topic,
    input: CreateSubscriptionDto,
    address: string,
    filters: Filters,
    recordedBy: string,
  ): Promise<SubscribeResult> {
    const contact = await this.findOrCreateContact(manager, tenant, input, address, recordedBy)
    const existing = await manager.findOneBy(Subscription, {
      topicId: topic.id,
      contactId: contact.id,
    })
    if (existing && LIVE.has(existing.status)) {
      return { subscription: existing, created: false }
    }

    const now = new Date()
    const pending = topic.confirmationRequired
    const expiryMinutes = topic.pendingExpiryMinutes ?? tenant.defaultPendingExpiryMinutes
    const subscription = await manager.save(
      Object.assign(
        existing ??
          manager.create(Subscription, {
            topicId: topic.id,
            contactId: contact.id,
            createdBy: recordedBy,
          }),
        {
          status: pending ? SubscriptionStatus.PENDING : SubscriptionStatus.ACTIVE,
          subscribedAt: now,
          pendingExpiresAt: pending ? new Date(now.getTime() + expiryMinutes * 60_000) : null,
          confirmedAt: pending ? null : now,
          unsubscribedAt: null,
          // Subscribing again starts afresh: links sent for the earlier subscription stop working.
          tokenVersion: existing ? existing.tokenVersion + 1 : 1,
          updatedBy: recordedBy,
        },
      ),
    )
    await replaceFilterValues(manager, subscription.id, topic, filters, recordedBy)
    await recordConsent(
      manager,
      subscription.id,
      ConsentAction.OPT_IN,
      input.consent.method as ConsentMethod,
      {
        recordedBy,
        actor: input.consent.actor,
        filters,
        text: input.consent.text,
        sourceIp: input.consent.sourceIp,
        userAgent: input.consent.userAgent,
        occurredAt: input.consent.capturedAt ? new Date(input.consent.capturedAt) : now,
      },
    )
    return { subscription, created: true }
  }

  private async findOrCreateContact(
    manager: EntityManager,
    tenant: Tenant,
    input: CreateSubscriptionDto,
    address: string,
    recordedBy: string,
  ): Promise<Contact> {
    const addressHash = this.crypto.hash(address)
    const existing = await manager.findOneBy(Contact, {
      tenantId: tenant.id,
      channel: input.channel,
      addressHash,
    })
    const subjectHash = input.externalSubjectId ? this.crypto.hash(input.externalSubjectId) : null
    if (existing && (!subjectHash || subjectHash === existing.externalSubjectIdHash)) {
      return existing
    }
    // A row's values share one key version, so both are encrypted again with the current key.
    const encryptedAddress = this.crypto.encrypt(address)
    const encryptedSubject = input.externalSubjectId
      ? this.crypto.encrypt(input.externalSubjectId)
      : null
    return manager.save(
      Object.assign(
        existing ??
          manager.create(Contact, {
            tenantId: tenant.id,
            channel: input.channel,
            createdBy: recordedBy,
          }),
        {
          addressEncrypted: encryptedAddress.value,
          addressHash,
          keyVersion: encryptedAddress.keyVersion,
          ...(encryptedSubject && {
            externalSubjectIdEncrypted: encryptedSubject.value,
            externalSubjectIdHash: subjectHash,
          }),
          updatedBy: recordedBy,
        },
      ),
    )
  }

  private async announce(subscription: Subscription): Promise<void> {
    if (subscription.status === SubscriptionStatus.PENDING) {
      await this.messages.confirmationNeeded(subscription.id)
    } else {
      await this.messages.subscribed(subscription.id)
    }
  }
}

async function endSubscription(
  manager: EntityManager,
  subscription: Subscription,
  context: ChangeContext,
): Promise<void> {
  await manager.update(
    Subscription,
    { id: subscription.id },
    {
      status: SubscriptionStatus.UNSUBSCRIBED,
      unsubscribedAt: new Date(),
      pendingExpiresAt: null,
      // Cancels every unsubscribe link sent so far.
      tokenVersion: subscription.tokenVersion + 1,
      updatedBy: context.recordedBy,
    },
  )
  await recordConsent(manager, subscription.id, ConsentAction.OPT_OUT, ConsentMethod.API, context)
}

async function replaceFilterValues(
  manager: EntityManager,
  subscriptionId: string,
  topic: Topic,
  filters: Filters,
  recordedBy: string,
): Promise<void> {
  await manager.delete(SubscriptionFilterValue, { subscriptionId })
  const fieldIds = new Map(topic.filterFields.map((field) => [field.name, field.id]))
  const rows = Object.entries(filters).flatMap(([name, values]) =>
    values.map((valueText) =>
      manager.create(SubscriptionFilterValue, {
        subscriptionId,
        filterFieldId: fieldIds.get(name),
        valueText,
        createdBy: recordedBy,
      }),
    ),
  )
  if (rows.length > 0) await manager.save(rows)
}

interface ConsentDetails extends ChangeContext {
  filters?: Filters
  text?: string
  sourceIp?: string
  userAgent?: string
  occurredAt?: Date
}

async function recordConsent(
  manager: EntityManager,
  subscriptionId: string,
  action: ConsentAction,
  method: ConsentMethod,
  details: ConsentDetails,
): Promise<void> {
  await manager.insert(ConsentEvent, {
    subscriptionId,
    action,
    method,
    consentText: details.text ?? null,
    actor: details.actor ?? null,
    sourceIp: details.sourceIp ?? null,
    userAgent: details.userAgent ?? null,
    filters: details.filters ?? null,
    reason: details.reason ?? null,
    occurredAt: details.occurredAt ?? new Date(),
    createdBy: details.recordedBy,
  })
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
  )
}

/** For lookups by address without a channel: email addresses have an @, phone numbers don't. */
export function guessChannel(address: string): Channel {
  return address.includes('@') ? Channel.EMAIL : Channel.SMS
}
