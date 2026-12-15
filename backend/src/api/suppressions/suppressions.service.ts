import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { SelectQueryBuilder } from 'typeorm'
import { Brackets, IsNull, Repository } from 'typeorm'
import { Channel } from '../../common/channel.enum'
import { decodeCursor, toPage } from '../../common/pagination/cursor'
import { guessChannel, requireAddress } from '../../personal-data/address'
import { PiiCryptoService } from '../../personal-data/pii-crypto.service'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { Contact } from '../subscriptions/entities/contact.entity'
import { Suppression } from './entities/suppression.entity'
import type { CreateSuppressionDto } from './schemas/create-suppression.dto'
import type { SuppressionListQueryDto } from './schemas/suppression-list-query.dto'
import type { SuppressionResponseDto } from './schemas/suppression-response.dto'
import { SuppressionScope } from './schemas/suppression-response.dto'
import { SuppressionReason } from './suppression-reason.enum'

/** An address as suppressions and contacts match it. */
export interface AddressKey {
  channel: Channel
  addressHash: string
}

/** A delivery event's suppression: shared for a hard bounce, the tenant's for a complaint. */
export interface DeliverySuppression {
  notifyEventId: string
  tenantId: string | null
  reason: SuppressionReason.BOUNCE | SuppressionReason.COMPLAINT
  address: string
  occurredAt: Date
  createdBy: string
}

/**
 * Suppressions: addresses that mustn't be sent to, whatever their subscriptions say. A tenant
 * sees and manages its own; a shared one (an email hard bounce) applies to every tenant, and a
 * tenant sees it only when it matches one of its contacts, without the reason.
 */
@Injectable()
export class SuppressionsService {
  constructor(
    @InjectRepository(Suppression) private readonly suppressions: Repository<Suppression>,
    private readonly crypto: PiiCryptoService,
  ) {}

  /** Newest first. */
  async list(tenant: Tenant, query: SuppressionListQueryDto) {
    const qb = this.visibleTo(tenant)
    if (query.channel) qb.andWhere('s.channel = :channel', { channel: query.channel })
    if (query.address) {
      const channel = query.channel ?? guessChannel(query.address)
      qb.andWhere('s.channel = :addressChannel', { addressChannel: channel })
      qb.andWhere('s.address_hash = :hash', {
        hash: this.crypto.hash(requireAddress(channel, query.address)),
      })
    }
    if (query.active) qb.andWhere('s.lifted_at IS NULL')
    const after = decodeCursor(query.cursor)
    if (after) {
      const [at, id] = after.split('|')
      qb.andWhere('(s.suppressed_at, s.id) < (:at, :id)', { at, id })
    }
    const rows = await qb
      .orderBy('s.suppressed_at', 'DESC')
      .addOrderBy('s.id', 'DESC')
      .take(query.limit + 1)
      .getMany()
    const page = toPage(rows, query.limit, (s) => `${s.suppressedAt.toISOString()}|${s.id}`)
    return {
      items: page.items.map((s) => this.present(s)),
      nextCursor: page.nextCursor,
    }
  }

  /** Suppresses an address for the tenant, or returns the suppression already in force. */
  async create(
    tenant: Tenant,
    input: CreateSuppressionDto,
    clientId: string,
  ): Promise<{ suppression: SuppressionResponseDto; created: boolean }> {
    if (input.sender && input.channel !== Channel.SMS) {
      throw new BadRequestException({
        detail: 'Only an SMS suppression can be limited to a sender number.',
        errors: [{ field: 'sender', message: 'sender is only for SMS' }],
      })
    }
    const address = requireAddress(input.channel, input.address)
    const encrypted = this.crypto.encrypt(address)
    const addressHash = this.crypto.hash(address)
    const inserted = await this.suppressions
      .createQueryBuilder()
      .insert()
      .values({
        tenantId: tenant.id,
        channel: input.channel,
        addressEncrypted: encrypted.value,
        addressHash,
        keyVersion: encrypted.keyVersion,
        sender: input.sender ?? null,
        reason: SuppressionReason.MANUAL,
        note: input.note ?? null,
        createdBy: input.actor ?? clientId,
      })
      .orIgnore()
      .returning('id')
      .execute()
    const id = (inserted.raw as { id: string }[])[0]?.id
    const suppression = id
      ? await this.suppressions.findOneByOrFail({ id })
      : await this.suppressions.findOneByOrFail({
          tenantId: tenant.id,
          channel: input.channel,
          addressHash,
          sender: input.sender ?? IsNull(),
          liftedAt: IsNull(),
        })
    return { suppression: this.present(suppression), created: Boolean(id) }
  }

  /** Lifts one of the tenant's own suppressions. Lifting one that's already lifted changes nothing. */
  async lift(tenant: Tenant, id: string, clientId: string): Promise<SuppressionResponseDto> {
    const suppression = await this.visibleTo(tenant).andWhere('s.id = :id', { id }).getOne()
    if (!suppression) {
      throw new NotFoundException(`The tenant has no suppression with the ID ${id}.`)
    }
    if (suppression.tenantId === null) {
      throw new ForbiddenException(
        "A hard bounce applies to every tenant and can't be lifted by one tenant.",
      )
    }
    if (!suppression.liftedAt) {
      suppression.liftedAt = new Date()
      suppression.liftedBy = clientId
      await this.suppressions.save(suppression)
    }
    return this.present(suppression)
  }

  /**
   * Records a suppression from one of Notify's delivery events. Does nothing if the event was
   * already processed, or the address is already suppressed the same way.
   */
  async recordDelivery(event: DeliverySuppression): Promise<void> {
    const encrypted = this.crypto.encrypt(event.address)
    await this.suppressions
      .createQueryBuilder()
      .insert()
      .values({
        tenantId: event.tenantId,
        channel: Channel.EMAIL,
        addressEncrypted: encrypted.value,
        addressHash: this.crypto.hash(event.address),
        keyVersion: encrypted.keyVersion,
        sender: null,
        reason: event.reason,
        notifyEventId: event.notifyEventId,
        suppressedAt: event.occurredAt,
        createdBy: event.createdBy,
      })
      .orIgnore()
      .execute()
  }

  /**
   * Which of these addresses have a suppression in force for the tenant, for any sender, as
   * `channel:hash` keys. One query, however many addresses.
   */
  async suppressedKeys(tenantId: string, addresses: AddressKey[]): Promise<Set<string>> {
    if (addresses.length === 0) return new Set()
    const rows = await this.suppressions
      .createQueryBuilder('s')
      .select(['s.channel', 's.addressHash'])
      .where('s.address_hash IN (:...hashes)', {
        hashes: [...new Set(addresses.map((a) => a.addressHash))],
      })
      .andWhere('s.lifted_at IS NULL')
      .andWhere('(s.tenant_id = :tenantId OR s.tenant_id IS NULL)', { tenantId })
      .getMany()
    return new Set(rows.map((s) => `${s.channel}:${s.addressHash}`))
  }

  /** The tenant's own suppressions, and shared ones matching one of its contacts. */
  private visibleTo(tenant: Tenant): SelectQueryBuilder<Suppression> {
    const qb = this.suppressions.createQueryBuilder('s')
    const ownContact = qb
      .subQuery()
      .select('1')
      .from(Contact, 'c')
      .where('c.tenant_id = :tenantId')
      .andWhere('c.channel = s.channel')
      .andWhere('c.address_hash = s.address_hash')
      .getQuery()
    return qb.where(
      new Brackets((w) =>
        w
          .where('s.tenant_id = :tenantId', { tenantId: tenant.id })
          .orWhere(`(s.tenant_id IS NULL AND EXISTS ${ownContact})`),
      ),
    )
  }

  private present(s: Suppression): SuppressionResponseDto {
    const shared = s.tenantId === null
    return {
      id: s.id,
      channel: s.channel,
      address: this.crypto.decrypt(s.addressEncrypted, s.keyVersion),
      sender: s.sender,
      scope: shared ? SuppressionScope.SHARED : SuppressionScope.TENANT,
      reason: shared ? null : s.reason,
      note: shared ? null : s.note,
      suppressedAt: s.suppressedAt.toISOString(),
      liftedAt: s.liftedAt?.toISOString() ?? null,
    }
  }
}
