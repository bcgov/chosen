import type { ExecutionContext } from '@nestjs/common'
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { Repository } from 'typeorm'
import { ApiClient } from '../../api-clients/entities/api-client.entity'
import { NotifyClientGuard } from '../../api-clients/guards/service-client.guard'

export const WEBHOOK_SIGNATURE_HEADER = 'x-webhook-signature'
const SIGNATURE = /^sha256=([0-9a-f]{64})$/

/**
 * For Notify's webhooks: Notify's credentials, as NotifyClientGuard checks them, and an
 * HMAC-SHA256 signature over the raw body, as Notify signs its webhook deliveries
 * (`X-Webhook-Signature: sha256=<hex>`), made with `NOTIFY_WEBHOOK_SECRET`. The signature is
 * checked before the handler sees the body, and compared in constant time.
 */
@Injectable()
export class NotifyWebhookGuard extends NotifyClientGuard {
  protected readonly logger = new Logger(NotifyWebhookGuard.name)
  private readonly secret: Buffer

  constructor(@InjectRepository(ApiClient) clients: Repository<ApiClient>, config: ConfigService) {
    super(clients)
    this.secret = Buffer.from(config.getOrThrow<string>('NOTIFY_WEBHOOK_SECRET'), 'utf8')
    if (this.secret.length < 32) {
      throw new Error('NOTIFY_WEBHOOK_SECRET must be at least 32 characters')
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!(await super.canActivate(context))) return false
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, unknown>; rawBody?: Buffer }>()
    const given = SIGNATURE.exec(String(request.headers[WEBHOOK_SIGNATURE_HEADER] ?? ''))?.[1]
    const expected = createHmac('sha256', this.secret)
      .update(request.rawBody ?? Buffer.alloc(0))
      .digest()
    if (!given || !request.rawBody || !timingSafeEqual(Buffer.from(given, 'hex'), expected)) {
      this.logger.warn('Refused a webhook with a missing or wrong signature')
      throw new UnauthorizedException(
        "The webhook's signature is missing or doesn't match its body.",
      )
    }
    return true
  }
}
