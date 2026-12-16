import { Injectable, Logger } from '@nestjs/common'

/**
 * The messages CHOSEN sends a subscriber through Notify when their subscription changes.
 * Injected by this token, so the real sender can replace the stand-in without touching callers.
 */
export const SUBSCRIPTION_MESSAGES = Symbol('SUBSCRIPTION_MESSAGES')

export interface SubscriptionMessages {
  /** The subscription is PENDING: ask the person to confirm. */
  confirmationNeeded(subscriptionId: string): Promise<void>
  /** The subscription became ACTIVE: send the channel's welcome message, if it has one. */
  subscribed(subscriptionId: string): Promise<void>
}

/**
 * Stand-in until CHOSEN can send through Notify. That needs the confirmation links (action
 * tokens, step 6 of the build) and a decision on how CHOSEN authenticates to Notify (see
 * docs/spike-cstar-assertions.md). Until then nothing is sent, and each skipped message is logged
 * by subscription ID, never by address.
 */
@Injectable()
export class NotYetSentSubscriptionMessages implements SubscriptionMessages {
  private readonly logger = new Logger('SubscriptionMessages')

  confirmationNeeded(subscriptionId: string): Promise<void> {
    this.logger.warn(
      `Confirmation for subscription ${subscriptionId} not sent: sending through Notify isn't built yet`,
    )
    return Promise.resolve()
  }

  subscribed(subscriptionId: string): Promise<void> {
    this.logger.log(
      `Welcome for subscription ${subscriptionId} not sent: sending through Notify isn't built yet`,
    )
    return Promise.resolve()
  }
}
