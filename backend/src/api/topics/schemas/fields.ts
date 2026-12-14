import type { ApiPropertyOptions } from '@nestjs/swagger'

export const TOPIC_KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/

export const TOPIC_STATUS_DESCRIPTION =
  '`ACTIVE`: offered to subscribers and returned by recipient queries. `ARCHIVED`: no longer offered and returns no recipients; its subscriptions and history are kept.'

export const PENDING_EXPIRY = {
  type: Number,
  nullable: true,
  minimum: 5,
  maximum: 10080,
  example: 1440,
}

export const NOTIFY_TEMPLATE_ID = {
  description:
    'The ID of a template already set up in Notify for the tenant. Give this or `inline`.',
  maxLength: 100,
  example: '8f14e45f-ea8b-4d1c-9b3a-2e6c7d0f5a91',
}

export const CHANNEL_DESCRIPTION =
  'The channel these settings are for. A topic has at most one entry per channel.'

export const FILTER_FIELD_NAME = /^[a-z][a-z0-9_]{0,62}$/

export const ALLOWED_VALUES: ApiPropertyOptions = {
  description: 'If set, chosen values must come from this list. If `null`, any text is accepted.',
  type: String,
  isArray: true,
  nullable: true,
  example: ['victoria', 'nanaimo', 'kamloops'],
}

// Nest gives a shared enum schema the description of whichever property it meets last, so the
// request and response must use the same one.
export const DATA_TYPE_DESCRIPTION =
  'What kind of values the field holds. Only `TEXT` for now. Phase 2 adds `NUMBER`, so a subscriber can choose a number, such as a threshold, and have it compared as a number.'

export const MATCH_TYPE_DESCRIPTION =
  "How a subscriber's values are compared with an event's. `EXACT`: the event's value must equal one of the values the subscriber chose. Phase 2 adds `MIN` and `MAX` for `NUMBER` fields."
