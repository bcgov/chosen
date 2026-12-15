import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  NotFoundException,
  Post,
  Req,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { ApiNoContentResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger'
import { Repository } from 'typeorm'
import { Channel } from '../../common/channel.enum'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import { requireAddress } from '../../personal-data/address'
import { Tenant } from '../admin/tenants/entities/tenant.entity'
import { clientActor } from '../api-clients/decorators/caller.decorator'
import type { ServiceRequest } from '../api-clients/guards/service-client.guard'
import { SuppressionReason } from '../suppressions/suppression-reason.enum'
import { SuppressionsService } from '../suppressions/suppressions.service'
import { NotifyWebhookGuard } from './guards/notify-webhook.guard'
import { DeliveryEventDto, DeliveryEventType } from './schemas/delivery-event.dto'

const DESCRIPTION = `Notify reports a delivery outcome that changes who can be contacted.

| \`type\` | What CHOSEN does |
|---|---|
| \`EMAIL_HARD_BOUNCE\` | Suppresses the address for every tenant. |
| \`EMAIL_COMPLAINT\` | Suppresses the address for \`tenantId\` only. |
| \`SMS_OPTED_OUT\` | Not handled yet: refused with \`422\`, so Notify keeps it. Once inbound texts are built, it's treated as a \`STOP\` from the number to \`sender\`, with no reply. |

Idempotent on \`eventId\`, and an event for an address already suppressed the same way changes nothing. Signed: \`X-Webhook-Signature: sha256=<hex>\`, the HMAC-SHA256 of the raw body with the secret CHOSEN and Notify share, as Notify signs its webhooks.`

@ApiTags('Inbound')
@ApiSecurity('notifyAuth')
@ApiSecurity('webhookSignature')
@UseGuards(NotifyWebhookGuard)
@Controller({ path: 'inbound/delivery-events', version: '1' })
export class DeliveryEventsController {
  constructor(
    private readonly suppressions: SuppressionsService,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
  ) {}

  @Post()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'receiveDeliveryEvent',
    summary: 'A delivery outcome from Notify that affects who can be contacted',
    description: DESCRIPTION,
  })
  @ApiNoContentResponse({ description: 'The event was processed, or had been already.' })
  @ApiProblemResponses(
    400,
    401,
    [403, "The credentials aren't Notify's."],
    [404, 'CHOSEN has no tenant with that ID.'],
    [422, "The event's type and channel don't match, or CHOSEN doesn't handle the type yet."],
  )
  async receive(@Body() event: DeliveryEventDto, @Req() request: ServiceRequest): Promise<void> {
    if (event.type === DeliveryEventType.SMS_OPTED_OUT) {
      throw new UnprocessableEntityException(
        "CHOSEN doesn't handle SMS_OPTED_OUT yet; it arrives with inbound texts.",
      )
    }
    if (event.channel !== Channel.EMAIL) {
      throw new UnprocessableEntityException(
        `${event.type} is an email event, but channel is ${event.channel}.`,
      )
    }
    const tenantId =
      event.type === DeliveryEventType.EMAIL_COMPLAINT ? await this.complaintTenant(event) : null
    await this.suppressions.recordDelivery({
      notifyEventId: event.eventId,
      tenantId,
      reason:
        event.type === DeliveryEventType.EMAIL_COMPLAINT
          ? SuppressionReason.COMPLAINT
          : SuppressionReason.BOUNCE,
      address: requireAddress(Channel.EMAIL, event.address),
      occurredAt: new Date(event.occurredAt),
      createdBy: clientActor(request),
    })
  }

  /** A complaint suppresses the address only for the tenant whose email was reported. */
  private async complaintTenant(event: DeliveryEventDto): Promise<string> {
    if (!event.tenantId) {
      throw new BadRequestException({
        detail: 'An EMAIL_COMPLAINT needs the tenantId whose email was reported.',
        errors: [{ field: 'tenantId', message: 'tenantId is required for EMAIL_COMPLAINT' }],
      })
    }
    const tenant = await this.tenants.findOneBy({ externalId: event.tenantId })
    if (!tenant) throw new NotFoundException(`CHOSEN has no tenant with the ID ${event.tenantId}.`)
    return tenant.id
  }
}
