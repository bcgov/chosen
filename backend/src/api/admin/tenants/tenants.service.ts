import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { MoreThan, QueryFailedError, Repository } from 'typeorm'
import { definedFields } from '../../../common/defined-fields'
import { decodeCursor, toPage } from '../../../common/pagination/cursor'
import { Tenant } from './entities/tenant.entity'
import { CreateTenantDto } from './schemas/create-tenant.dto'
import { UpdateTenantDto } from './schemas/update-tenant.dto'

const UNIQUE_VIOLATION = '23505'

const CONFLICT_DETAIL: Record<string, (input: CreateTenantDto) => string> = {
  uq_tenant_slug: (input) => `A tenant with the slug ${input.slug} is already registered.`,
  uq_tenant_external_id: (input) =>
    `A tenant with the CSTAR ID ${input.externalId} is already registered.`,
}

@Injectable()
export class TenantsService {
  constructor(@InjectRepository(Tenant) private readonly tenants: Repository<Tenant>) {}

  /** Tenants in slug order, which is unique and stable, so it doubles as the cursor. */
  async list(limit: number, cursor?: string) {
    const after = decodeCursor(cursor)
    const rows = await this.tenants.find({
      where: after === undefined ? {} : { slug: MoreThan(after) },
      order: { slug: 'ASC' },
      take: limit + 1,
    })
    return toPage(rows, limit, (tenant) => tenant.slug)
  }

  async create(input: CreateTenantDto, actor: string): Promise<Tenant> {
    try {
      return await this.tenants.save(
        this.tenants.create({ ...input, createdBy: actor, updatedBy: actor }),
      )
    } catch (error) {
      throw conflictFor(error, input) ?? error
    }
  }

  async update(id: string, changes: UpdateTenantDto, actor: string): Promise<Tenant> {
    const tenant = await this.tenants.findOneBy({ id })
    if (!tenant) {
      throw new NotFoundException(`No tenant has the ID ${id}.`)
    }
    const sent = definedFields({ name: changes.name, status: changes.status })
    if (Object.keys(sent).length === 0) {
      return tenant
    }
    // Audit events for tenant changes arrive with the audit_event table (step 8 of the build).
    return this.tenants.save(Object.assign(tenant, sent, { updatedBy: actor }))
  }
}

function conflictFor(error: unknown, input: CreateTenantDto): ConflictException | undefined {
  if (!(error instanceof QueryFailedError)) return undefined
  const { code, constraint } = error.driverError as { code?: string; constraint?: string }
  const detail = code === UNIQUE_VIOLATION && constraint ? CONFLICT_DETAIL[constraint] : undefined
  return detail && new ConflictException(detail(input))
}
