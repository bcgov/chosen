import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm'
import type { EntityManager } from 'typeorm'
import { DataSource, MoreThan, QueryFailedError, Repository } from 'typeorm'
import { Channel } from '../../common/channel.enum'
import { definedFields } from '../../common/defined-fields'
import { decodeCursor, toPage } from '../../common/pagination/cursor'
import type { ProblemBody } from '../../common/problem/problem.filter'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { FilterField } from './entities/filter-field.entity'
import { TopicChannel } from './entities/topic-channel.entity'
import { Topic } from './entities/topic.entity'
import { SubscriptionFilterValue } from '../subscriptions/entities/subscription-filter-value.entity'
import { Subscription } from '../subscriptions/entities/subscription.entity'
import { SubscriptionStatus } from '../subscriptions/subscription-status.enum'
import { RESERVED_SMS_KEYWORDS } from './templates'
import type { TopicStatus } from './topic-status.enum'
import { ProblemFieldErrorDto } from '../../common/schemas/problem-field-error.dto'
import { ChannelSettings } from './schemas/channel-union'
import { CreateTopicDto } from './schemas/create-topic.dto'
import { EmailChannelDto } from './schemas/email-channel.dto'
import { CreateFilterFieldDto } from './schemas/create-filter-field.dto'
import { SmsChannelDto } from './schemas/sms-channel.dto'
import { UpdateFilterFieldDto } from './schemas/update-filter-field.dto'
import { UpdateTopicDto } from './schemas/update-topic.dto'
import { toStored } from './templates'

const UNIQUE_VIOLATION = '23505'
const RELATIONS = { tenant: true, channels: true, filterFields: true } as const

/** Field errors for a 400, named by their path in the request. */
function invalid(detail: string, errors: ProblemFieldErrorDto[]): BadRequestException {
  const body: ProblemBody = { detail, errors }
  return new BadRequestException(body)
}

@Injectable()
export class TopicsService {
  constructor(
    @InjectRepository(Topic) private readonly topics: Repository<Topic>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /** A topic of the caller's tenant, with its channels and filter fields. Another tenant's is 404. */
  async get(tenant: Tenant, key: string): Promise<Topic> {
    const topic = await this.topics.findOne({
      where: { tenantId: tenant.id, key },
      relations: RELATIONS,
    })
    if (!topic) {
      throw new NotFoundException(`The tenant has no topic with the key ${key}.`)
    }
    return topic
  }

  /** In key order, which is unique within the tenant, so it doubles as the cursor. */
  async list(tenant: Tenant, limit: number, cursor?: string, status?: TopicStatus) {
    const after = decodeCursor(cursor)
    const rows = await this.topics.find({
      where: {
        tenantId: tenant.id,
        ...(status && { status }),
        ...(after !== undefined && { key: MoreThan(after) }),
      },
      relations: RELATIONS,
      order: { key: 'ASC' },
      take: limit + 1,
    })
    return toPage(rows, limit, (topic) => topic.key)
  }

  async create(tenant: Tenant, input: CreateTopicDto, actor: string): Promise<Topic> {
    const confirmationRequired = input.confirmationRequired ?? true
    const errors = [
      ...duplicateErrors(
        input.channels.map((c) => c.channel),
        'channels',
        'channel',
      ),
      ...duplicateErrors(
        (input.filterFields ?? []).map((f) => f.name),
        'filterFields',
        'name',
      ),
      ...input.channels.flatMap((channel, i) =>
        channelErrors(channel, `channels[${i}]`, confirmationRequired),
      ),
    ]
    if (errors.length > 0) {
      throw invalid("The topic isn't valid.", errors)
    }

    const id = await this.saving(input, () =>
      this.dataSource.transaction(async (manager) => {
        const topic = await manager.save(
          manager.create(Topic, {
            tenantId: tenant.id,
            key: input.key,
            name: input.name,
            description: input.description ?? null,
            confirmationRequired,
            pendingExpiryMinutes: input.pendingExpiryMinutes ?? null,
            createdBy: actor,
            updatedBy: actor,
          }),
        )
        for (const channel of input.channels) {
          await manager.save(channelRow(manager, topic.id, channel.channel, channel, actor))
        }
        for (const field of input.filterFields ?? []) {
          await manager.save(fieldRow(manager, topic.id, field, actor))
        }
        return topic.id
      }),
    )
    return this.reload(id)
  }

  async update(
    tenant: Tenant,
    key: string,
    changes: UpdateTopicDto,
    actor: string,
  ): Promise<Topic> {
    const topic = await this.get(tenant, key)
    if (changes.confirmationRequired === true) {
      const missing = topic.channels.filter(
        (c) => !c.confirmationTemplateId && !c.confirmationTemplateInline,
      )
      if (missing.length > 0) {
        throw invalid(
          'Every channel needs a confirmationTemplate before the topic can require confirmation.',
          [
            {
              field: 'confirmationRequired',
              message: `add a confirmationTemplate to ${missing.map((c) => c.channel).join(' and ')} first`,
            },
          ],
        )
      }
    }
    const sent = definedFields({
      name: changes.name,
      description: changes.description,
      confirmationRequired: changes.confirmationRequired,
      pendingExpiryMinutes: changes.pendingExpiryMinutes,
      status: changes.status,
    })
    if (Object.keys(sent).length > 0) {
      await this.topics.update({ id: topic.id }, { ...sent, updatedBy: actor })
    }
    return this.reload(topic.id)
  }

  /** Adds the channel, or replaces all of its settings. */
  async putChannel(
    tenant: Tenant,
    key: string,
    channel: Channel,
    settings: ChannelSettings,
    actor: string,
  ): Promise<Topic> {
    const topic = await this.get(tenant, key)
    const errors = channelErrors(
      { ...settings, channel } as EmailChannelDto | SmsChannelDto,
      '',
      topic.confirmationRequired,
    )
    if (errors.length > 0) {
      throw invalid("The channel's settings aren't valid.", errors)
    }
    await this.saving(settings, () =>
      this.dataSource.transaction(async (manager) => {
        const existing = topic.channels.find((c) => c.channel === channel)
        const row = channelRow(manager, topic.id, channel, settings, actor)
        await manager.save(
          existing ? Object.assign(row, { id: existing.id, createdBy: existing.createdBy }) : row,
        )
        await touch(manager, topic.id, actor)
      }),
    )
    return this.reload(topic.id)
  }

  async deleteChannel(tenant: Tenant, key: string, channel: Channel, actor: string): Promise<void> {
    const topic = await this.get(tenant, key)
    const row = topic.channels.find((c) => c.channel === channel)
    if (!row) {
      throw new NotFoundException(`The topic ${key} isn't offered by ${channel}.`)
    }
    if (topic.channels.length === 1) {
      throw new ConflictException(
        `The topic needs at least one channel, so ${channel} can't be removed.`,
      )
    }
    const inUse = await this.dataSource
      .getRepository(Subscription)
      .createQueryBuilder('subscription')
      .innerJoin('subscription.contact', 'contact')
      .where('subscription.topic_id = :topicId', { topicId: topic.id })
      .andWhere('contact.channel = :channel', { channel })
      .andWhere('subscription.status IN (:...live)', {
        live: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PENDING],
      })
      .getCount()
    if (inUse > 0) {
      throw new ConflictException(
        `${inUse} active or pending subscriptions still use the ${channel} channel.`,
      )
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(TopicChannel, { id: row.id })
      await touch(manager, topic.id, actor)
    })
  }

  async addFilterField(
    tenant: Tenant,
    key: string,
    field: CreateFilterFieldDto,
    actor: string,
  ): Promise<Topic> {
    const topic = await this.get(tenant, key)
    if (topic.filterFields.some((f) => f.name === field.name)) {
      throw new ConflictException(`The topic already has a filter field named ${field.name}.`)
    }
    if (field.required) {
      const subscriptions = await this.dataSource
        .getRepository(Subscription)
        .countBy({ topicId: topic.id })
      if (subscriptions > 0) {
        throw new ConflictException(
          `The topic has ${subscriptions} subscriptions with no value for ${field.name}, so it can't be required.`,
        )
      }
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.save(fieldRow(manager, topic.id, field, actor))
      await touch(manager, topic.id, actor)
    })
    return this.reload(topic.id)
  }

  async updateFilterField(
    tenant: Tenant,
    key: string,
    name: string,
    changes: UpdateFilterFieldDto,
    actor: string,
  ): Promise<Topic> {
    const topic = await this.get(tenant, key)
    const field = this.field(topic, name)
    if (changes.allowedValues) {
      const kept = new Set(changes.allowedValues)
      const used = await this.dataSource
        .getRepository(SubscriptionFilterValue)
        .createQueryBuilder('value')
        .select('DISTINCT value.value_text', 'value')
        .where('value.filter_field_id = :fieldId', { fieldId: field.id })
        .orderBy('value')
        .getRawMany<{ value: string }>()
      const removed = used.map((row) => row.value).filter((value) => !kept.has(value))
      if (removed.length > 0) {
        throw new ConflictException(
          `Subscriptions still use the value${removed.length > 1 ? 's' : ''} ${removed.join(', ')}, so ${removed.length > 1 ? 'they' : 'it'} can't be removed.`,
        )
      }
    }
    const sent = definedFields({ label: changes.label, allowedValues: changes.allowedValues })
    if (Object.keys(sent).length > 0) {
      await this.dataSource.transaction(async (manager) => {
        await manager.update(FilterField, { id: field.id }, { ...sent, updatedBy: actor })
        await touch(manager, topic.id, actor)
      })
    }
    return this.reload(topic.id)
  }

  async deleteFilterField(tenant: Tenant, key: string, name: string, actor: string): Promise<void> {
    const topic = await this.get(tenant, key)
    const field = this.field(topic, name)
    const row = await this.dataSource
      .getRepository(SubscriptionFilterValue)
      .createQueryBuilder('value')
      .select('COUNT(DISTINCT value.subscription_id)', 'count')
      .where('value.filter_field_id = :fieldId', { fieldId: field.id })
      .getRawOne<{ count: string }>()
    const subscriptions = Number(row?.count ?? 0)
    if (subscriptions > 0) {
      throw new ConflictException(`${subscriptions} subscriptions still have values for ${name}.`)
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(FilterField, { id: field.id })
      await touch(manager, topic.id, actor)
    })
  }

  private field(topic: Topic, name: string): FilterField {
    const field = topic.filterFields.find((f) => f.name === name)
    if (!field) {
      throw new NotFoundException(`The topic ${topic.key} has no filter field named ${name}.`)
    }
    return field
  }

  private async reload(id: string): Promise<Topic> {
    return this.topics.findOneOrFail({ where: { id }, relations: RELATIONS })
  }

  /** Runs a write, turning the unique violations a caller can cause into 409s. */
  private async saving<T>(input: object, write: () => Promise<T>): Promise<T> {
    try {
      return await write()
    } catch (error) {
      throw conflictFor(error, input) ?? error
    }
  }
}

function conflictFor(error: unknown, input: object): ConflictException | undefined {
  if (!(error instanceof QueryFailedError)) return undefined
  const { code, constraint, detail } = error.driverError as {
    code?: string
    constraint?: string
    detail?: string
  }
  if (code !== UNIQUE_VIOLATION) return undefined
  if (constraint === 'uq_topic_tenant_key') {
    return new ConflictException(
      `The tenant already has a topic with the key ${(input as CreateTopicDto).key}.`,
    )
  }
  if (constraint === 'uq_topic_channel_sms_keyword') {
    // Postgres names the clashing value: Key (sms_keyword)=(ROADS) already exists.
    const keyword = /=\(([^)]*)\)/.exec(detail ?? '')?.[1] ?? 'chosen'
    return new ConflictException(`The SMS keyword ${keyword} is already used by another topic.`)
  }
  return undefined
}

/** Errors for one channel's settings that the DTO can't check on its own. */
function channelErrors(
  channel: EmailChannelDto | SmsChannelDto,
  path: string,
  confirmationRequired: boolean,
): ProblemFieldErrorDto[] {
  const at = (field: string) => (path ? `${path}.${field}` : field)
  const errors: ProblemFieldErrorDto[] = []
  if (confirmationRequired && !channel.confirmationTemplate) {
    errors.push({
      field: at('confirmationTemplate'),
      message: 'is required while the topic requires confirmation',
    })
  }
  if (channel.channel === Channel.SMS && RESERVED_SMS_KEYWORDS.has(channel.smsKeyword)) {
    errors.push({ field: at('smsKeyword'), message: `${channel.smsKeyword} is a reserved keyword` })
  }
  return errors
}

function duplicateErrors(values: string[], list: string, property: string): ProblemFieldErrorDto[] {
  return values.flatMap((value, i) =>
    values.indexOf(value) === i
      ? []
      : [{ field: `${list}[${i}].${property}`, message: `${value} appears more than once` }],
  )
}

function channelRow(
  manager: EntityManager,
  topicId: string,
  channel: Channel,
  settings: ChannelSettings,
  actor: string,
): TopicChannel {
  const sms = channel === Channel.SMS ? (settings as SmsChannelDto) : undefined
  const confirmation = toStored(settings.confirmationTemplate)
  const welcome = toStored(settings.welcomeTemplate)
  const optOutReply = toStored(sms?.optOutReplyTemplate)
  return manager.create(TopicChannel, {
    topicId,
    channel,
    confirmationTemplateId: confirmation.notifyTemplateId,
    confirmationTemplateInline: confirmation.inline,
    welcomeTemplateId: welcome.notifyTemplateId,
    welcomeTemplateInline: welcome.inline,
    optOutReplyTemplateId: optOutReply.notifyTemplateId,
    optOutReplyTemplateInline: optOutReply.inline,
    smsKeyword: sms?.smsKeyword ?? null,
    createdBy: actor,
    updatedBy: actor,
  })
}

function fieldRow(
  manager: EntityManager,
  topicId: string,
  field: CreateFilterFieldDto,
  actor: string,
): FilterField {
  return manager.create(FilterField, {
    topicId,
    name: field.name,
    label: field.label ?? null,
    dataType: field.dataType,
    matchType: field.matchType,
    allowMultiple: field.allowMultiple ?? true,
    required: field.required ?? false,
    allowedValues: field.allowedValues ?? null,
    createdBy: actor,
    updatedBy: actor,
  })
}

/** A change to a channel or filter field counts as a change to the topic. */
async function touch(manager: EntityManager, topicId: string, actor: string): Promise<void> {
  await manager.update(Topic, { id: topicId }, { updatedBy: actor })
}
