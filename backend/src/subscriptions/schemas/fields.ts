export const FILTERS_SCHEMA = {
  type: 'object',
  additionalProperties: { type: 'array', items: { type: 'string', maxLength: 200 } },
  example: { region: ['victoria', 'nanaimo'] },
} as const

export const ADDRESS_DESCRIPTION =
  'An email address, or a phone number. Phone numbers are normalised to E.164, e.g. `+12505550123`; one without a country code is read as Canadian.'

export const ACTOR = {
  description: 'Who acted, as recorded by the tenant, e.g. a staff user ID. Stored in the history.',
  maxLength: 200,
  example: 'staff-4821',
}

export const SUBSCRIPTION_STATUS_DESCRIPTION =
  '`PENDING`: waiting for the person to confirm. `ACTIVE`: receiving messages, unless the address is suppressed. `UNSUBSCRIBED`: the person, or the tenant, stopped it, including by texting `STOP`. `EXPIRED`: never confirmed in time; nothing was ever sent to it.'
