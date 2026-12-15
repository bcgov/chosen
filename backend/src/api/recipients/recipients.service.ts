import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm'
import type { EntityManager, SelectQueryBuilder } from 'typeorm'
import { DataSource, Repository } from 'typeorm'
import { Channel } from '../../common/channel.enum'
import type { ProblemBody } from '../../common/problem/problem.filter'
import type { ProblemFieldErrorDto } from '../../common/schemas/problem-field-error.dto'
import { LinksService } from '../../links/links.service'
import { PiiCryptoService } from '../../personal-data/pii-crypto.service'
import { Suppression } from '../suppressions/entities/suppression.entity'
import { SubscriptionFilterValue } from '../subscriptions/entities/subscription-filter-value.entity'
import { Subscription } from '../subscriptions/entities/subscription.entity'
import type { Filters } from '../subscriptions/filters'
import { SubscriptionStatus } from '../subscriptions/subscription-status.enum'
import { Tenant } from '../admin/tenants/entities/tenant.entity'
import { TenantStatus } from '../admin/tenants/tenant-status.enum'
import type { Topic } from '../topics/entities/topic.entity'
import { TopicStatus } from '../topics/topic-status.enum'
import { TopicsService } from '../topics/topics.service'
import type { RecipientQueryDto } from './schemas/recipient-query.dto'
import type { RecipientResponseDto } from './schemas/recipient-response.dto'

/** Rows read from Postgres at a time. Memory holds one batch, however large the topic. */
export const RECIPIENT_BATCH_SIZE = 1000

/** A query that has passed every check, ready to stream. */
export interface RecipientPlan {
  manageUrl: string
  /** `null` when the tenant is suspended: its topics have no recipients. */
  topic: Topic | null
  channel: Channel
  /** The SMS number Notify will send from; `null` for email. */
  sender: string | null
  /** Filter field ID to the event's values, for the fields the event names. */
  filters: Map<string, string[]>
}

interface RecipientRow {
  id: string
  token_version: number
  channel: Channel
  address_encrypted: Buffer
  external_subject_id_encrypted: Buffer | null
  key_version: number
}

/**
 * Finds who to send to when Notify sends to a topic. `prepare` checks the request and fails
 * with an ordinary error; `recipients` then reads every match from one snapshot, in batches.
 */
@Injectable()
export class RecipientsService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly topics: TopicsService,
    private readonly crypto: PiiCryptoService,
    private readonly links: LinksService,
  ) {}

  async prepare(query: RecipientQueryDto): Promise<RecipientPlan> {
    const tenant = await this.tenants.findOneBy({ externalId: query.tenantId })
    if (!tenant) {
      throw new NotFoundException(`CHOSEN has no tenant with the ID ${query.tenantId}.`)
    }
    const topic = await this.topics.get(tenant, query.topicKey)
    const plan: RecipientPlan = {
      manageUrl: this.links.manageTopic(topic.id),
      topic: tenant.status === TenantStatus.ACTIVE ? topic : null,
      channel: query.channel,
      sender: query.channel === Channel.SMS ? (query.sender ?? null) : null,
      filters: eventFilters(topic, query.filters ?? {}),
    }
    if (topic.status === TopicStatus.ARCHIVED) {
      throw new UnprocessableEntityException(
        `The topic ${topic.key} is archived, so it has no recipients.`,
      )
    }
    if (!topic.channels.some((c) => c.channel === query.channel)) {
      throw new UnprocessableEntityException(
        `The topic ${topic.key} isn't offered by ${query.channel}.`,
      )
    }
    return plan
  }

  /**
   * Every recipient, a batch at a time, in subscription ID order. The reads share one
   * REPEATABLE READ transaction, so the whole list is one moment's view: someone who
   * unsubscribes mid-send is either in it or not. Stopping early releases the connection.
   */
  async *recipients(plan: RecipientPlan): AsyncGenerator<RecipientResponseDto[]> {
    if (!plan.topic) return
    const runner = this.dataSource.createQueryRunner()
    await runner.connect()
    try {
      await runner.startTransaction('REPEATABLE READ')
      let after: string | null = null
      for (;;) {
        const rows: RecipientRow[] = await this.matching(runner.manager, plan, after).getRawMany()
        if (rows.length > 0) yield rows.map((row) => this.recipient(row))
        if (rows.length < RECIPIENT_BATCH_SIZE) break
        after = rows.at(-1)!.id
      }
      await runner.commitTransaction()
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction()
      await runner.release()
    }
  }

  private matching(
    manager: EntityManager,
    plan: RecipientPlan,
    after: string | null,
  ): SelectQueryBuilder<Subscription> {
    const query = manager
      .createQueryBuilder(Subscription, 's')
      .select('s.id', 'id')
      .addSelect('s.token_version', 'token_version')
      .addSelect('c.channel', 'channel')
      .addSelect('c.address_encrypted', 'address_encrypted')
      .addSelect('c.external_subject_id_encrypted', 'external_subject_id_encrypted')
      .addSelect('c.key_version', 'key_version')
      .innerJoin('s.contact', 'c')
      .where('s.topic_id = :topicId', { topicId: plan.topic!.id })
      .andWhere('s.status = :active', { active: SubscriptionStatus.ACTIVE })
      .andWhere('c.channel = :channel', { channel: plan.channel })
      .orderBy('s.id', 'ASC')
      .limit(RECIPIENT_BATCH_SIZE)
    excludeSuppressed(query, plan)
    let index = 0
    for (const [fieldId, values] of plan.filters) {
      matchField(query, fieldId, values, index++)
    }
    if (after) query.andWhere('s.id > :after', { after })
    return query
  }

  private recipient(row: RecipientRow): RecipientResponseDto {
    return {
      subscriptionId: row.id,
      channel: row.channel,
      address: this.crypto.decrypt(row.address_encrypted, row.key_version),
      externalSubjectId: row.external_subject_id_encrypted
        ? this.crypto.decrypt(row.external_subject_id_encrypted, row.key_version)
        : null,
      ...this.links.unsubscribe(row.id, row.token_version),
    }
  }
}

/**
 * Leaves out addresses with a suppression in force: the tenant's own, for every sender or for
 * this one, and shared ones (email hard bounces).
 */
function excludeSuppressed(query: SelectQueryBuilder<Subscription>, plan: RecipientPlan): void {
  const suppressed = query
    .subQuery()
    .select('1')
    .from(Suppression, 'sp')
    .where('sp.address_hash = c.address_hash')
    .andWhere('sp.channel = c.channel')
    .andWhere('sp.lifted_at IS NULL')
    .andWhere('(sp.tenant_id = :tenantId OR sp.tenant_id IS NULL)')
    .andWhere('(sp.sender IS NULL OR sp.sender = :sender)')
    .getQuery()
  query.andWhere(`NOT EXISTS ${suppressed}`, {
    tenantId: plan.topic!.tenantId,
    sender: plan.sender,
  })
}

/**
 * A subscriber matches a field if they chose no values for it, or chose at least one of the
 * event's. With no event values, only the first can hold.
 */
function matchField(
  query: SelectQueryBuilder<Subscription>,
  fieldId: string,
  values: string[],
  index: number,
): void {
  const chose = (withValues: boolean) => {
    const sub = query
      .subQuery()
      .select('1')
      .from(SubscriptionFilterValue, `v${index}`)
      .where(`v${index}.subscription_id = s.id`)
      .andWhere(`v${index}.filter_field_id = :field${index}`)
    if (withValues) sub.andWhere(`v${index}.value_text IN (:...values${index})`)
    return sub.getQuery()
  }
  const anyValue = values.length > 0 ? ` OR EXISTS ${chose(true)}` : ''
  query.andWhere(`(NOT EXISTS ${chose(false)}${anyValue})`, {
    [`field${index}`]: fieldId,
    ...(values.length > 0 && { [`values${index}`]: [...new Set(values)] }),
  })
}

/** The event's filters keyed by field ID; a name the topic doesn't have is a `422`. */
function eventFilters(topic: Topic, filters: Filters): Map<string, string[]> {
  const byName = new Map(topic.filterFields.map((field) => [field.name, field.id]))
  const errors: ProblemFieldErrorDto[] = []
  const result = new Map<string, string[]>()
  for (const [name, values] of Object.entries(filters)) {
    const fieldId = byName.get(name)
    if (fieldId) {
      result.set(fieldId, values)
    } else {
      errors.push({
        field: `filters.${name}`,
        message: `the topic doesn't have a filter field named ${name}`,
      })
    }
  }
  if (errors.length > 0) {
    const body: ProblemBody = {
      detail: `The topic ${topic.key} doesn't have ${errors.length === 1 ? 'a filter field' : 'these filter fields'} named ${[...Object.keys(filters)].filter((n) => !byName.has(n)).join(', ')}.`,
      errors,
    }
    throw new UnprocessableEntityException(body)
  }
  return result
}
