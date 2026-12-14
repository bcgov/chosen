/** Rows of `consent_action_code`: what a consent event records. */
export enum ConsentAction {
  OPT_IN = 'OPT_IN',
  CONFIRM = 'CONFIRM',
  EXPIRE = 'EXPIRE',
  FILTERS_CHANGED = 'FILTERS_CHANGED',
  OPT_OUT = 'OPT_OUT',
  ADDRESS_CHANGED = 'ADDRESS_CHANGED',
}

/** Rows of `consent_method_code`: how a consent event came about. */
export enum ConsentMethod {
  WEB_FORM = 'WEB_FORM',
  ASSISTED = 'ASSISTED',
  API = 'API',
  IMPORT = 'IMPORT',
  CONFIRM_LINK = 'CONFIRM_LINK',
  SMS_REPLY = 'SMS_REPLY',
  UNSUBSCRIBE_LINK = 'UNSUBSCRIBE_LINK',
  ONE_CLICK = 'ONE_CLICK',
  MANAGE_PAGE = 'MANAGE_PAGE',
  SMS_KEYWORD = 'SMS_KEYWORD',
  SMS_STOP = 'SMS_STOP',
  SMS_START = 'SMS_START',
  RESUBSCRIBE_PAGE = 'RESUBSCRIBE_PAGE',
  SYSTEM = 'SYSTEM',
}

/** The methods a tenant can give when it subscribes someone. The rest are CHOSEN's own. */
export const SUBSCRIBE_METHODS = [
  ConsentMethod.WEB_FORM,
  ConsentMethod.ASSISTED,
  ConsentMethod.API,
  ConsentMethod.IMPORT,
] as const
export type SubscribeMethod = (typeof SUBSCRIBE_METHODS)[number]
