import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { LinkPurpose, LinkTokenService } from './link-token.service'

/**
 * Builds the URLs CHOSEN puts in messages. `PUBLIC_BASE_URL` is the hosted pages, which people
 * see; `PUBLIC_API_URL` is CHOSEN's API through the gateway (ending in `/api`), which mail
 * clients post to for one-click unsubscribe.
 */
@Injectable()
export class LinksService {
  private readonly pages: string
  private readonly api: string

  constructor(
    private readonly tokens: LinkTokenService,
    config: ConfigService,
  ) {
    this.pages = baseUrl(config.getOrThrow<string>('PUBLIC_BASE_URL'), 'PUBLIC_BASE_URL')
    this.api = baseUrl(config.getOrThrow<string>('PUBLIC_API_URL'), 'PUBLIC_API_URL')
  }

  /** Both unsubscribe links for one subscription, sharing one token. */
  unsubscribe(subscriptionId: string, tokenVersion: number) {
    const token = this.tokens.sign({
      purpose: LinkPurpose.UNSUBSCRIBE,
      subjectId: subscriptionId,
      tokenVersion,
    })
    return {
      unsubscribeUrl: `${this.pages}/unsubscribe/${token}`,
      oneClickUnsubscribeUrl: `${this.api}/v1/public/unsubscribe/${token}`,
    }
  }

  /** The topic's fixed "manage subscriptions" page. */
  manageTopic(topicId: string): string {
    return `${this.pages}/manage/${topicId}`
  }
}

function baseUrl(value: string, name: string): string {
  const url = URL.parse(value)
  if (!url || !['https:', 'http:'].includes(url.protocol)) {
    throw new Error(`${name} must be an absolute http(s) URL`)
  }
  return value.replace(/\/+$/, '')
}
