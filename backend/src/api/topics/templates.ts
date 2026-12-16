/** Inline message content as stored in topic_channel's *_inline columns. */
export interface InlineMessage {
  subject?: string
  body: string
}

/** A stored template: a Notify template ID or inline content, never both. */
export interface StoredTemplate {
  notifyTemplateId: string | null
  inline: InlineMessage | null
}

/** Where CHOSEN puts the confirmation link in an email it sends. */
export const CONFIRM_URL_PLACEHOLDER = '((confirmUrl))'

/**
 * Words a topic keyword can't be: CHOSEN's system keywords, which mean the same on every number,
 * and the opt-out and help words carriers and providers reserve, in English and French (CTA rules
 * for Canadian short codes require ARRET and AIDE).
 */
export const RESERVED_SMS_KEYWORDS = new Set([
  'STOP',
  'START',
  'HELP',
  'INFO',
  'YES',
  'NO',
  'END',
  'CANCEL',
  'QUIT',
  'UNSUBSCRIBE',
  'STOPALL',
  'UNSTOP',
  'OPTOUT',
  'OPTIN',
  'ARRET',
  'AIDE',
])

export type TemplateDto = { notifyTemplateId?: string; inline?: InlineMessage }

/** A template from a request, as the two columns it's stored in. Absent means neither. */
export function toStored(template: TemplateDto | undefined): StoredTemplate {
  return {
    notifyTemplateId: template?.notifyTemplateId ?? null,
    inline: template?.inline ? { ...template.inline } : null,
  }
}

/** A stored template as the API returns it, or `undefined` if there's none. */
export function fromStored(
  notifyTemplateId: string | null,
  inline: InlineMessage | null,
): TemplateDto | undefined {
  if (notifyTemplateId) return { notifyTemplateId }
  if (inline) return { inline }
  return undefined
}
