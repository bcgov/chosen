import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { FindOptionsWhere } from 'typeorm'
import { Repository } from 'typeorm'
import type { ProblemBody } from '../../common/problem/problem.filter'
import { guessChannel, requireAddress } from '../../personal-data/address'
import { PiiCryptoService } from '../../personal-data/pii-crypto.service'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { Contact } from './entities/contact.entity'
import type { ChangeContext } from './subscriptions.service'
import { SubscriptionsService } from './subscriptions.service'
import { ContactQueryDto } from './schemas/contact-query.dto'

@Injectable()
export class ContactsService {
  constructor(
    @InjectRepository(Contact) private readonly contacts: Repository<Contact>,
    private readonly crypto: PiiCryptoService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  /** Exact matches only, by hash: addresses are encrypted, so nothing else is possible. */
  async find(tenant: Tenant, query: ContactQueryDto): Promise<Contact[]> {
    if (!query.address && !query.externalSubjectId) {
      const body: ProblemBody = {
        detail: 'Give an address or an externalSubjectId to look for.',
        errors: [{ field: 'address', message: 'address or externalSubjectId is required' }],
      }
      throw new BadRequestException(body)
    }
    const where: FindOptionsWhere<Contact> = { tenantId: tenant.id }
    if (query.channel) where.channel = query.channel
    if (query.address) {
      where.addressHash = this.crypto.hash(
        requireAddress(query.channel ?? guessChannel(query.address), query.address),
      )
    }
    if (query.externalSubjectId)
      where.externalSubjectIdHash = this.crypto.hash(query.externalSubjectId)
    return this.contacts.find({ where, order: { createdAt: 'ASC' } })
  }

  /** A contact of the tenant, with all of its subscriptions. Another tenant's is 404. */
  async get(tenant: Tenant, id: string): Promise<Contact> {
    const contact = await this.contacts.findOne({
      where: { id, tenantId: tenant.id },
      relations: { subscriptions: { topic: true, filterValues: { filterField: true } } },
      order: { subscriptions: { subscribedAt: 'ASC' } },
    })
    if (!contact) {
      throw new NotFoundException(`The tenant has no contact with the ID ${id}.`)
    }
    for (const subscription of contact.subscriptions) subscription.contact = contact
    return contact
  }

  async unsubscribeAll(tenant: Tenant, id: string, context: ChangeContext): Promise<Contact> {
    const contact = await this.get(tenant, id)
    await this.subscriptions.unsubscribeAll(contact.subscriptions, context)
    return this.get(tenant, id)
  }
}
