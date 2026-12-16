import type { OpenAPIObject } from '@nestjs/swagger'
import { DocumentBuilder } from '@nestjs/swagger'

/**
 * The generated API document's introduction and security schemes. Operations and schemas
 * come from the controllers and DTOs.
 *
 * The generated document is replacing docs/openapi.yaml as the contract. Until a route is
 * built, the YAML still describes it; when one is, its documentation moves into the code with
 * it, wording included.
 */
const DESCRIPTION = `
**Callers**

| Caller | Authentication | Uses |
|---|---|---|
| A tenant's backend (e.g. a line-of-business app) | \`tenantAuth\` | Topics, subscriptions, contacts, suppressions, history |
| Notify | \`notifyAuth\`; webhooks also need \`webhookSignature\` | Recipient lookup, inbound SMS, delivery events |
| The public, through links CHOSEN sends | A token in the path | Confirm, unsubscribe, manage subscriptions |
| Tenant staff, in CHOSEN's UI | \`tenantUserAuth\` | The tenant's settings and client credentials |
| CHOSEN operators | \`adminAuth\` | Tenants, Notify's client credentials |

Services authenticate with OAuth2 client credentials that their tenant creates in CHOSEN
(\`/credentials\`). CHOSEN has the API Services Portal issue them and links each client ID to
the tenant. Every caller except the public reaches CHOSEN through the Kong API gateway, which
checks the token and applies rate limits. CHOSEN then checks the token again and finds the
tenant, or Notify, from its client ID (\`azp\`). Kong is the only way to the backend: CHOSEN's
own UI and the public pages behind its links call the API through the gateway too, the public
endpoints without credentials and rate-limited per IP address.

**Conventions**

- Every tenant endpoint only sees the calling tenant's data. An ID from another tenant returns \`404\`.
- Lists use cursor pagination: pass \`nextCursor\` back as \`cursor\` until it's \`null\`.
- Errors use \`application/problem+json\` (RFC 9457).
- Addresses are normalised before they're stored or compared: phone numbers to E.164, emails trimmed and lower-cased.
- Times are ISO 8601 in UTC.

**MCP**

Operations marked \`x-mcp-tool\` are also exposed as tools by CHOSEN's MCP layer, under that name. The REST operation is the source of truth for parameters and results.
`.trim()

const APIGW_TOKEN_URL =
  'https://loginproxy.gov.bc.ca/auth/realms/apigw/protocol/openid-connect/token'

export function buildOpenApiConfig(): Omit<OpenAPIObject, 'paths'> {
  return new DocumentBuilder()
    .setTitle('Common Hosted Subscription for Event Notifications (CHOSEN) API')
    .setDescription(DESCRIPTION)
    .setVersion('1.0')
    .setLicense('Apache 2.0', 'https://www.apache.org/licenses/LICENSE-2.0.html')
    .addOAuth2(
      {
        type: 'oauth2',
        description:
          "A token for one of the tenant's client credentials, created in CHOSEN (`/credentials`). Kong and CHOSEN both check it; CHOSEN finds the tenant from the client ID (`azp`), and every call is limited to that tenant's data.\n\nThe token URL is BC Gov SSO's `apigw` realm. It's shown here for PROD; DEV and TEST use the `dev.` and `test.` hostnames. The issue response gives the right one.",
        flows: { clientCredentials: { tokenUrl: APIGW_TOKEN_URL, scopes: {} } },
      },
      'tenantAuth',
    )
    .addOAuth2(
      {
        type: 'oauth2',
        description:
          "A token for Notify's own client credentials, which belong to the `NOTIFY` system role instead of a tenant (`/admin/system-credentials`). It may query recipients for any tenant, and the tenant is named in the request.",
        flows: { clientCredentials: { tokenUrl: APIGW_TOKEN_URL, scopes: {} } },
      },
      'notifyAuth',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          "An IDIR user signed in to CHOSEN's UI, with BC Gov SSO's `standard` realm. The tenant is chosen with the `X-Tenant-Id` header, and the user must belong to it in CSTAR. Roles are the user's CSTAR roles for that tenant.",
      },
      'tenantUserAuth',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-Notify-Signature',
        description:
          "HMAC signature on the body of a webhook from Notify, made with the secret shared when CHOSEN's system-level webhook was registered. Required together with `notifyAuth`. The exact header and algorithm follow Notify's webhook delivery.",
      },
      'webhookSignature',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          "An IDIR user signed in to CHOSEN's UI, with BC Gov SSO's `standard` realm, who has the `CHOSEN_ADMIN` role.",
      },
      'adminAuth',
    )
    .build()
}
