# Spike: CSTAR tenant context assertions for CHOSEN

An architectural investigation into whether, and how, CHOSEN should use CSTAR's tenant context
assertions for service-to-service calls. Discovery only: nothing in any repository was changed.

## Scope and sources

| Repository | Ref inspected | Notes |
|---|---|---|
| CHOSEN, `bcgov/chosen` | `main` at `f607cde` (2026-11-27) | Design stage: API contract and data model are documented; only admin auth is built. |
| CSTAR, `bcgov/tenant-management-system` | `main` at `fccc5d2` (2026-12-01) | |
| Common Notify, `bcgov/common-notify` | `origin/main` at `fa24d84d` (2026-12-01) | Read for how Notify authenticates callers and calls CSTAR. |

Nothing was run against deployed services. Tests were read, not run.

Each finding carries one label:

| Label | Meaning |
|---|---|
| **[Verified]** | Seen in source code or tests at the ref above. |
| **[Documented]** | Stated in docs or an API spec, not confirmed in code. |
| **[Proposed]** | This report's recommendation. |
| **[Assumption]** | Believed true, needs confirming. |
| **[Question]** | Open; listed in section 12. |

## 1. Executive summary

- **Assertions exist and work as a tenant-context proof, not as an access token.** CSTAR calls them
  *tenant context assertions*. CSTAR signs a 5-minute JWT naming a tenant, the calling service and,
  optionally, a user. The caller sends it in `X-CSTAR-Assertion` alongside its own bearer token,
  and the receiver asks CSTAR to verify it. They shipped as v1 in CSTAR PR #677 (2026-09-17).
  **[Verified]**
- **An assertion proves association, not permission.** CSTAR issues one if both services are
  associated with the tenant, and the user, if any, belongs to it. It carries no scopes or
  operations, and there's no per-pair delegation: any service associated with a tenant can get an
  assertion for any other service associated with it. **[Verified]**
- **Most CHOSEN paths don't need assertions.**
  - Tenant apps already carry their tenant in their CHOSEN client credential.
  - Notify's send-path calls name a tenant, but adding CSTAR to every send would put a third
    service on the critical path for little gain.
  - STOP and hard-bounce webhooks aren't tied to a tenant at all.
- **Assertions fit two paths: a single service identity acting for many tenants toward a receiver
  that can't otherwise tell which tenant.**
  1. **CHOSEN → Notify** for confirmation and manage-link messages. Notify's API keys are bound to
     one tenant each, so CHOSEN can't send as a tenant today.
  2. **Other common services (CHEFS, Workflow) → CHOSEN**, so they don't need a CHOSEN credential
     per tenant.
- **Recommendation: a hybrid (approach 4).** Client credentials stay the default. Assertions are
  added only on the two paths above, and only after CSTAR closes or accepts four gaps:
  1. The calling service is identified by the token's `aud` claim. CSTAR's own docs say `aud` can
     be changed with audience mappers.
  2. Service-account tokens, which CSTAR itself tells background services to use, are refused on
     the assertion routes.
  3. There's a single signing key with no overlap for rotation.
  4. Nothing prevents replay within the 5-minute lifetime.
- **CHOSEN and CSTAR use different SSO realms.** CHOSEN's service API takes `apigw`-realm tokens
  issued through the API Services Portal, while CSTAR accepts only `standard`-realm tokens. Any
  assertion path needs a mapping between the two client identities, which CHOSEN must hold and
  check. **[Verified]**
- **Keycloak token exchange (approach 3) is not recommended.** It needs a custom extension in the
  shared CSS Keycloak, and nothing in any of the three repositories builds toward it.

## 2. Findings: CSTAR

### 2.1 Terminology and purpose

- Official term: **tenant context assertion**. Defined in
  `docs-site/docs/reference/glossary.md` ("Tenant context assertion") and described in
  `docs-site/docs/connected-service-integration/tenant-context-assertions.md`. **[Documented]**
- Purpose, in CSTAR's words: "A receiving service must not rely on a tenant ID supplied by the
  calling service." An assertion lets the receiver confirm with CSTAR which tenant a call is for.
  (`tenant-context-assertions.md`, "Purpose") **[Documented]**
- Participants are CSTAR **connected services**: applications registered in CSTAR by an operations
  admin and associated with tenants by tenant owners (`tenant-association.md`). A line-of-business
  app that isn't a connected service can't take part. **[Documented]**

### 2.2 Endpoints and contracts

| Endpoint | Auth | Source |
|---|---|---|
| `POST /v1/tenants/{tenantId}/assertions`, body `{ "audience": "<receiver client id>" }`, returns `201 { data: { assertion, expiresAt } }` | Bearer, `checkJwt({ sharedServiceAccess: true })` | `backend/src/routes/routes.ts` (CREATE_ASSERTION), `AssertionService.createAssertion` |
| `GET /v1/assertions/verify`, header `X-CSTAR-Assertion`, returns `200 { data: { valid, tenantId, azp, sub? } }` | Bearer, same middleware | `routes.ts` (VERIFY_ASSERTION), `AssertionService.verifyAssertion` |
| `GET /v1/.well-known/jwks.json` | None | `routes.ts` (JWKS), `AssertionService.getJwks`; excluded from JWT check in `auth.mw.ts` `createJwtMiddleware` |

All three are in `backend/src/docs/openapi.yaml` (from line 3559). Input validation:
`tenantId` must be a GUID and `audience` a 1–255 character string
(`backend/src/common/tms.validator.ts`, `createAssertion`). **[Verified]**

### 2.3 How callers authenticate with CSTAR

- **Every call needs a bearer token from BC Gov SSO's `standard` realm.** `createJwtMiddleware` in
  `backend/src/common/auth.mw.ts` checks the signature against the realm JWKS (`jwks-rsa`, cached),
  the issuer (`ISSUER`) and RS256 only. It does **not** check `aud`, by design: the test "checks the
  token audience in our own code" in `backend/src/tests/auth.mw.test.ts` asserts the option is
  unset. **[Verified]**
- **Callers are then classified by claims** (`handleVerifiedToken`):
  - A token naming no user (no `idp`, `idir_user_guid` or `bceid_user_guid`) whose `azp` is a
    registered service account → service-account handling.
  - Anything else → user-token handling, where the caller is the connected service whose client
    identifier equals `aud`.

  **[Verified]**
- **On the assertion routes, a registered service account is refused.** The routes set
  `sharedServiceAccess` but not `serviceAccountAccess`, so `handleServiceAccountToken` returns
  403 "service account route not allowed". **[Verified]**
- **A client-credentials token from a client that isn't a registered service account is let
  through** as a connected-service call with no user (`allowSharedServiceUser` returns true when
  there's no `idp`). The test "lets other tokens with no user through a route that also allows
  service accounts" covers the same path. **[Verified]**

### 2.4 How CSTAR decides a caller may act for a tenant

`AssertionService.checkTenantContext` makes up to three database checks. **[Verified]**

1. The calling service (`aud` of its token) is associated with the tenant and active:
   `TenantRepository.checkIfTenantHasSharedServiceAccess`. This means a `TenantSharedService` row
   with `isDeleted = false` joined to a `SharedService` with `isActive = true`.
2. The receiving service (`audience` in the body) passes the same check.
3. If the token names a user, that user is an undeleted member of the tenant
   (`TenantRepository.checkUserTenantAccess`, called without roles).

What it doesn't check:
- the user's roles in either service, or their CSTAR roles; **[Verified]**
- any permission for service A to act toward service B. No such data exists in CSTAR's entities
  (`SharedService`, `TenantSharedService`, `SharedServiceRole`, …); **[Verified]**
- any tenant consent beyond association. A tenant owner associating a service
  (`tenant-association.md`) is the only control. **[Documented]**

### 2.5 Assertion format and claims

Signed in `createAssertion` with `jsonwebtoken`. **[Verified]**

| Item | Value |
|---|---|
| Algorithm | `RS256` only, at signing and verification (`ALGORITHM` constant) |
| Header | `kid` = `ASSERTION_KEY_ID` |
| `iss` | `ASSERTION_ISSUER` (`http://localhost:4144` in `backend/env.sample`; unset in `charts/app/values.yaml`) |
| `aud` | The receiving service's client identifier, from the request body |
| `azp` | The calling service's client identifier, from the **`aud`** of its token |
| `tenantId` | From the URL path |
| `sub` | The user's `idir_user_guid` or `bceid_user_guid`; absent for a call with no user |
| `jti` | Random UUID per assertion |
| `nbf`, `iat`, `exp` | `nbf` = now; `exp` = now + `ASSERTION_EXPIRES_IN_SECONDS` (code default 300; Helm default 300; `env.sample` 600) |

There are no permission or scope claims.

### 2.6 Keys, JWKS and rotation

- **One key pair** comes from `ASSERTION_PRIVATE_KEY` and `ASSERTION_PUBLIC_KEY`
  (`backend/src/services/config.service.ts`; the private key is in the Helm secret
  `charts/app/templates/secret.yaml`). **[Verified]**
- **The JWKS publishes exactly that one key** (`getJwks`; test "publishes one signing key").
  **[Verified]**
- **Verification uses only the current public key** (`readAssertion`), so there's no rotation
  overlap. Changing the key makes every outstanding assertion fail, for up to the assertion
  lifetime. During a rolling deploy, pods holding different keys would reject each other's
  assertions. **[Verified code; operational effect inferred]**

### 2.7 Replay and reuse

- **Assertions can be reused until they expire.** `jti` is generated but never recorded or checked.
  CSTAR's docs tell callers to request one "for each call or group of calls", which implies reuse
  is expected. **[Verified / Documented]**
- **Only the named audience can verify one.** `verifyAssertion` requires the verifying token's
  `aud` to equal the assertion's `aud` (test "refuses when a different service presents someone
  else assertion"). **[Verified]**
- **An assertion isn't bound to the caller's own access token**: there's no `cnf` or similar claim.
  A party that steals an assertion and can call the receiver could present it. The receiver only
  catches this if it compares the assertion's `azp` with the identity of whoever authenticated to
  it. CSTAR's docs don't tell receivers to do that. **[Verified absence; Documented gap]**

### 2.8 Relationship to access tokens and validation

- **The assertion accompanies the caller's bearer token; it doesn't replace it.** **[Documented]**
- **Receivers should verify through CSTAR, not JWKS alone**, because `verifyAssertion` rechecks
  the tenant relationships and so honours revocation immediately (`tenant-context-assertions.md`,
  "Signing keys"; test "rechecks the tenant relationships rather than trusting the signature").
  **[Documented / Verified]**
- **Verifying with JWKS alone proves only that CSTAR issued the assertion**, and leaves revocation
  open for up to the assertion's lifetime. **[Documented]**

### 2.9 Operations that aren't tied to a tenant

**Not supported.** `tenantId` is required in the path, and verification fails without a `tenantId`
claim (test "refuses an assertion with no tenant in it"). **[Verified]**

### 2.10 Existing diagrams

There is one sequence diagram, "Flow", in `tenant-context-assertions.md`, covering issuance and
verification. Nothing covers rotation, failure or user-delegated flows. **[Documented]**

### 2.11 Limitations and concerns

| # | Finding | Label |
|---|---|---|
| C1 | **The calling service is identified by `aud`.** CSTAR's `service-accounts.md` says "The `aud` claim can be changed with audience mappers, so CSTAR does not use it to identify a service account." The assertion path uses it anyway (`getCallingService`). If an SSO integration can add an audience mapper naming another client, it could obtain assertions as that service, for tenants associated with both. | Verified code; risk depends on CSS mapper policy **[Question]** |
| C2 | **No permissions in assertions.** Association with a tenant is the only gate. | Verified |
| C3 | **Registered service accounts are refused on assertion routes.** A background service must use its main client, or an unregistered one. CSTAR itself advises against using the main client headlessly. | Verified |
| C4 | **Single signing key, no overlap for rotation.** | Verified |
| C5 | **No replay protection; not bound to the caller's token.** | Verified |
| C6 | **`verify` makes a synchronous CSTAR call per request.** That puts CSTAR's availability and rate limits on the receiver's path. The frontend route has HAProxy per-IP limits (`charts/app/values.yaml`, `rate-http: 100`); whether service traffic shares them is unknown. | Verified config; impact **[Assumption]** |
| C7 | **Error messages include client identifiers and tenant IDs** (`checkServiceBelongsToTenant`, `checkUserBelongsToTenant`). The values are low sensitivity, but they help an attacker map tenant associations. | Verified |
| C8 | **The headless-access PR #723 was merged with "DO_NOT_MERGE … testing and fixes are pending" in its title.** It touched `auth.mw.ts`, which the assertion routes depend on. | Verified (git log) **[Question]** |

## 3. Findings: CHOSEN

| Area | Finding | Label |
|---|---|---|
| User sign-in | `KeycloakJwtStrategy` (`backend/src/auth/keycloak-jwt.strategy.ts`) verifies `standard`-realm tokens: JWKS signature, issuer, audience `KEYCLOAK_CLIENT_ID`, RS256. Fails to start if issuer or client ID are unset. | Verified |
| Admin authorisation | `ChosenAdminGuard` requires `azp` = CHOSEN's client and an `SsoRole` from `client_roles`, and refuses routes with no role declared. | Verified |
| Fail-closed default | `ExplicitAuthGuard` (global) rejects any route that isn't `@Public()` or guarded by an `@AuthenticatesCaller()` guard. | Verified |
| Tenant-staff authorisation | `CstarRole` enum (`CHOSEN_VIEWER`, `CHOSEN_TOPIC_EDITOR`, `CHOSEN_OPERATIONS_ADMIN`) and a CSTAR mock (`local/cstar-mock`) exist. The tenant guard isn't built (AGENTS.md, "Integration and auth"). | Verified / Documented |
| Service API auth | Kong `service-api` route (`api-gateway/templates/routes.yaml`): `jwt-keycloak` with issuer from SSO's **`apigw`** realm, gateway audience, consumer matched on `azp`. The backend guard for these tokens isn't built. | Verified (Kong) / Documented (backend) |
| Tenant from credential | `api_client` maps a client ID to exactly one tenant or one system role (`docs/data-model.md`). The tenant is never read from the request, except Notify naming it on `/recipients/query` and staff choosing one with `X-Tenant-Id`. | Documented |
| Data-level isolation | Every tenant-owned query is scoped by tenant (CLAUDE.md rule 4). Contacts belong to one tenant (`data-model.md` decision 10). Not yet enforced in code, because there are no repositories yet. | Documented |
| Network | `backend-ingress` NetworkPolicy (`common/openshift.init.yml`) admits only the APS Kong namespace. There's no backend Route. The database admits only backend pods. | Verified |
| Webhooks | `/inbound/*` needs Notify's token and an HMAC signature (`docs/openapi.yaml`, `webhookSignature`). | Documented |
| Public links | `/api/v1/public` has no credentials, a signed link token, and per-IP rate limits in Kong. | Verified (Kong) / Documented |
| JWKS capability | `jwks-rsa` is already in use and could be reused to check assertion signatures locally. | Verified |
| CSTAR calls | Planned: CHOSEN reads a staff member's CSTAR roles for the chosen tenant (`tenantUserAuth` in `openapi.yaml`). Nothing is built yet. | Documented |
| MCP | Six operations carry `x-mcp-tool`: five tenant-app tools (`list_topics`, `get_topic`, `subscribe`, `update_subscription_filters`, `unsubscribe`) and the Notify-only `get_recipients`. README says MCP tools sit behind Kong with the same credentials. No MCP server exists. | Documented |
| Notify, for comparison | Service routes use an **API key** (`X-API-KEY`, Kong key-auth), bound to one tenant (`common-notify` `AGENTS.md` §3.1, §8.4). Notify calls CSTAR with a **service account** for group members (`backend/src/config/configuration.ts`, `event-notification.resolver.ts`) and passes users' tokens through for the UI. Notify doesn't use assertions anywhere. | Verified |

**What CHOSEN could reuse:**
- `jwks-rsa` and the strategy pattern, for an optional local signature check;
- `@Roles()` with a guard;
- `ExplicitAuthGuard`'s `@AuthenticatesCaller()` marker;
- `api_client` with `system_role`;
- the CSTAR tenant ID already stored as `tenant.external_id`.

**What it would need that's new** **[Proposed]**:
- a CSTAR client (HTTP) and configuration;
- a `standard`-realm client-credentials client for CHOSEN to call CSTAR's `verify` and
  `assertions`;
- a `CstarAssertionGuard`;
- a mapping from `api_client` to CSTAR client identifier;
- a per-tenant allowlist of delegated services and their operations.

## 4. Use case matrix

"Credential" means what's sufficient today or in the current design. "Enforces" is where the
decision should be made.

### Notify → CHOSEN

| Use case | Tenant context | Acting as | Client credentials enough? | Assertion | Enforces | Minimum permission | Circular? |
|---|---|---|---|---|---|---|---|
| Recipients for a topic send (`/recipients/query`, applies subscriptions **and** suppressions) | Yes, named by Notify | Notify, for a tenant | Yes: `NOTIFY` system client, tenant must exist in CHOSEN | Not recommended: adds CSTAR to every send; Notify is associated with every CHOSEN tenant, so it narrows little | CHOSEN | `NOTIFY` system role, read recipients only | No |
| "Is this address opted out?" | Covered by the above | — | — | — | — | — | — |
| Inbound SMS `STOP` / `START` | **No**: shared per sender number | Notify (provider relay) | Yes + HMAC | Impossible (no tenant) | CHOSEN | Webhook only | No |
| Inbound `<KEYWORD> OFF`, `YES`, `HELP`, `INFO` | Resolved by CHOSEN from keyword and sender | Notify (relay) | Yes + HMAC | Not useful: Notify doesn't know the tenant before CHOSEN resolves it | CHOSEN | Webhook only | **Yes, if** CHOSEN's reply goes back through Notify synchronously (see 6.4) |
| Email hard bounce | No (shared) | Notify | Yes + HMAC | Impossible | CHOSEN | Webhook only | No |
| Email complaint | Yes (`tenantId` in body) | Notify | Yes + HMAC | Possible, low value | CHOSEN | Webhook only | No |
| Email unsubscribe link | n/a: goes straight to CHOSEN's public route | Person | Signed link token | No | CHOSEN | — | No |
| Retrieve verified contact info | Returned by `/recipients/query` | — | — | — | — | — | — |
| "May this notification be sent under policy X?" | — | — | — | — | — | — | Not in CHOSEN's design **[Question]** |

### CHOSEN → Notify

| Use case | Tenant context | Acting as | Client credentials enough? | Assertion | Enforces | Minimum permission | Circular? |
|---|---|---|---|---|---|---|---|
| Confirmation message (email or SMS) using the **tenant's** template and sender | Yes | CHOSEN, for a tenant | **No**: Notify keys are one per tenant | **Beneficial**: one CHOSEN identity, tenant proven per call | Notify | Send a direct message with the tenant's template and sender; nothing else | No, provided Notify doesn't query CHOSEN for direct sends |
| Manage-link email; address-change verification | Yes | CHOSEN, for a tenant | No | Beneficial | Notify | Same | No |
| Keyword replies (`OFF`, `HELP`) | Yes, once resolved | CHOSEN, for a tenant | No | Beneficial | Notify | Same | See 6.4 |
| OTPs | — | — | — | — | — | — | Not in CHOSEN's design (links and SMS `YES` replies are used) |
| System notices from CHOSEN's own tenant | No | CHOSEN | Yes: CHOSEN's own Notify key | Not needed | Notify | Own tenant only | No |

### CHOSEN → CSTAR

| Use case | Tenant context | Acting as | Credential | Assertion | Notes |
|---|---|---|---|---|---|
| Staff member's roles in a tenant | Yes | The user, through CHOSEN's UI | The user's own token, passed through (Notify's pattern) | No | Planned |
| Tenant details | Yes | CHOSEN | User token, or a service account if CSTAR adds that route | No | |
| CSTAR groups and members | — | — | — | — | Not a CHOSEN use case: CHOSEN's recipients are subscribers, not CSTAR users |
| Obtain or verify assertions | Yes | CHOSEN | `standard`-realm client, **not** a registered service account (C3) | — | Only for the two assertion paths |

### Other common services → CHOSEN (CHEFS, Workflow, future apps)

| Use case | Tenant context | Acting as | Client credentials enough? | Assertion | Enforces | Minimum permission |
|---|---|---|---|---|---|---|
| Line-of-business app subscribes people to its own tenant's topics | Yes, from the credential | The tenant's app | **Yes**: one CHOSEN credential per tenant (current design) | Not needed | CHOSEN | Tenant API |
| Common service subscribes, unsubscribes or reads for **many** tenants | Yes, varies per call | Common service, for a tenant | Only with one credential per tenant, which sprawls | **Beneficial** | CHOSEN | A CHOSEN-side allowlist of operations per service per tenant |
| A user in another service acts on CHOSEN data | Yes | The user, through the service | No | Beneficial (`sub` present) | CHOSEN, with the user's CSTAR roles for CHOSEN | `CHOSEN_*` roles |

## 5. Recommended model

**[Proposed]** Six kinds of caller, each authenticated one way:

| Caller | Authentication | Tenant from | Authorisation | Where |
|---|---|---|---|---|
| Staff in CHOSEN's UI | IDIR on SSO `standard`, `chosen-6820` | `X-Tenant-Id`, checked against CSTAR membership | CSTAR roles for CHOSEN; `CHOSEN_ADMIN` SSO role for operators | Kong `user-api`, then `ChosenAdminGuard` or tenant guard, then data layer |
| Tenant line-of-business app | Client credentials, `apigw` realm, issued through CHOSEN | The `api_client` row | Tenant API | Kong `service-api`, then service guard, then tenant-scoped queries |
| Notify | Client credentials, `apigw`, `system_role = NOTIFY` | Request body, `/recipients/query` only; must exist in CHOSEN | Notify-only routes; no tenant routes | Same |
| Notify webhooks | Notify's token + HMAC over the raw body | None (STOP, bounce) or body (complaint) | Webhook routes only | Same; HMAC checked before parsing |
| Delegated common service (later) | Client credentials, `apigw`, `system_role = DELEGATED`, **plus** `X-CSTAR-Assertion` | The verified assertion, never the body | CHOSEN allowlist: service × tenant × operations; the user's CHOSEN roles if `sub` is present | New `CstarAssertionGuard`, then the same data layer |
| Public links | Signed link token | The token's subscription | Only that subscription | Kong `public` (rate-limited), then token check |

### Rules for the delegated path

1. **Verify through CSTAR's `verify`**, with CHOSEN's own `standard`-realm token.
2. **Bind the assertion to the caller.** The assertion's `azp` must equal the CSTAR client
   identifier recorded on the caller's `api_client` row. This closes C5 on CHOSEN's side.
3. **Resolve the tenant from the assertion's `tenantId`**, through `tenant.external_id`. A
   `tenantId` in the body, path or headers is refused, or must match.
4. **Require an explicit CHOSEN-side grant.** The tenant must have enabled that service in CHOSEN,
   for named operations. This closes C2 for CHOSEN, because association in CSTAR isn't consent to
   delegation.
5. **If `sub` is present, require the user's CSTAR roles for CHOSEN**, as for UI staff.
6. **Don't cache verification across requests**, given many pods and no process state. A Postgres
   cache keyed by `jti`, capped at 60 seconds, is an option if load demands it.

### CHOSEN → Notify

This needs Notify's agreement. Two options:

- **(a) Notify trusts CHOSEN to name a tenant.** CHOSEN keeps one Notify credential and names the
  tenant on each call. This is simplest, but CHOSEN's credential then reaches every tenant.
- **(b) CHOSEN sends `X-CSTAR-Assertion` with each call, and Notify verifies it.** Notify confirms
  that CHOSEN and the tenant are associated before using the tenant's template and sender. This
  limits CHOSEN's blast radius to tenants that have associated CHOSEN. It needs Notify to:
  - map its API-key consumer for CHOSEN to CHOSEN's CSTAR client identifier, and compare that with
    `azp`;
  - get a `standard`-realm token for its own client to call `verify`.

**Recommendation: (b)**, once C1 and C3 are settled. Confirmations are low-volume and initiated by
a person, so a CSTAR dependency there is acceptable.

### Enforcement layers

| Layer | Enforces |
|---|---|
| Kong | Token signature, issuer, audience and expiry; per-credential and per-IP rate limits; route families |
| Application guards | Caller type, `system_role`, roles, HMAC, assertion verification and binding, CHOSEN delegation grants |
| Data access | Every tenant-owned query filters on the resolved tenant ID, which comes only from the guard |

## 6. Diagrams

Solid lines exist or are designed today. Dashed lines are proposed.

### 6.1 Components and trust boundaries

```mermaid
flowchart LR
    subgraph Internet["Internet (untrusted)"]
        citizen["Person / mail client"]
        lob["Tenant app"]
        ext["Common service<br/>(CHEFS, Workflow)"]
    end
    subgraph SSO["BC Gov SSO (CSS Keycloak)"]
        std["standard realm<br/>IDIR, CSTAR, connected services"]
        apigw["apigw realm<br/>APS client credentials"]
    end
    subgraph APS["APS Kong namespace"]
        kong["Kong<br/>jwt-keycloak, rate limits"]
    end
    subgraph CHOSENns["CHOSEN namespace"]
        cb["CHOSEN backend<br/>guards, tenant-scoped data"]
        cdb[("CHOSEN DB")]
    end
    subgraph Notifyns["Notify namespace"]
        nb["Notify backend"]
    end
    subgraph CSTARns["CSTAR namespace"]
        cs["CSTAR API<br/>assertions, roles"]
    end

    lob -->|apigw token| kong
    citizen -->|signed link| kong
    nb -->|apigw token + HMAC| kong
    kong --> cb
    cb --> cdb
    cb -->|Notify API key| nb
    cb -->|user token| cs
    nb -->|service account / user token| cs
    lob -.->|token| apigw
    ext -.->|apigw token + X-CSTAR-Assertion| kong
    ext -.->|request assertion| cs
    cb -.->|verify assertion| cs
    cb -.->|request assertion| cs
    nb -.->|verify assertion| cs
```

### 6.2 Notify → CHOSEN: recipients for a topic send (recommended: no assertion)

```mermaid
sequenceDiagram
    participant N as Notify
    participant SSO as SSO apigw
    participant K as Kong
    participant C as CHOSEN
    N->>SSO: Client credentials (Notify client)
    SSO-->>N: Access token, azp = Notify client
    N->>K: POST /recipients/query (tenantId, topic, filters)
    K->>K: Check token, rate limit
    K->>C: Forward
    C->>C: Verify token, api_client is NOTIFY
    C->>C: Tenant exists, topic belongs to tenant
    C->>C: Active subscriptions minus suppressions
    C-->>N: Page of recipients + nextCursor
    Note over N,C: If CHOSEN is down, Notify defers the send. It never falls back to an unfiltered or stale list.
```

### 6.3 CHOSEN → Notify: confirmation message (proposed option b)

```mermaid
sequenceDiagram
    participant C as CHOSEN
    participant SSO as SSO standard
    participant CS as CSTAR
    participant N as Notify
    C->>SSO: Client credentials (CHOSEN connected-service client)
    SSO-->>C: Token, aud = chosen client
    C->>CS: POST /v1/tenants/{t}/assertions {audience: notify}
    CS->>CS: CHOSEN and Notify both associated with t
    CS-->>C: Assertion (5 min)
    C->>N: Send confirmation, X-API-KEY (CHOSEN) + X-CSTAR-Assertion
    N->>SSO: Client credentials (Notify client)
    N->>CS: GET /v1/assertions/verify
    CS->>CS: Signature, aud = notify, recheck associations
    CS-->>N: tenantId, azp = chosen
    N->>N: azp matches the API-key consumer, use t's template and sender
    N-->>C: 202 accepted
```

### 6.4 Common service → CHOSEN on behalf of a tenant (proposed)

```mermaid
sequenceDiagram
    participant X as CHEFS
    participant CS as CSTAR
    participant K as Kong
    participant C as CHOSEN
    X->>CS: POST /v1/tenants/{t}/assertions {audience: chosen}
    CS-->>X: Assertion (azp = chefs, sub = user if any)
    X->>K: POST /subscriptions, apigw token + X-CSTAR-Assertion
    K->>C: Forward
    C->>C: api_client is DELEGATED, CSTAR id = chefs
    C->>CS: GET /v1/assertions/verify (CHOSEN's own token)
    CS-->>C: tenantId t, azp chefs, sub
    C->>C: azp matches the caller, t enabled chefs for subscribe
    C->>C: If sub, user holds a CHOSEN role in t
    C->>C: Act, scoped to t
    C-->>X: 201
```

### 6.5 Assertion issuance and validation (CSTAR, as built)

```mermaid
sequenceDiagram
    participant A as Calling service
    participant CS as CSTAR
    participant B as Receiving service
    A->>CS: POST assertions, Bearer token (standard realm)
    CS->>CS: checkJwt: signature, issuer, RS256
    CS->>CS: Caller = token aud (not azp)
    CS->>CS: Caller and receiver associated with tenant, user is member
    CS-->>A: RS256 JWT {iss, aud=B, azp=A, tenantId, sub?, jti, exp}
    A->>B: Request + X-CSTAR-Assertion
    B->>CS: GET verify, Bearer token with aud = B
    CS->>CS: Signature with current key, iss, aud = B, exp
    CS->>CS: Recheck associations and membership
    CS-->>B: valid, tenantId, azp, sub
    Note over B: B must also check azp is the caller it authenticated
```

### 6.6 Expiry, renewal and key rotation

```mermaid
sequenceDiagram
    participant A as Calling service
    participant CS as CSTAR
    participant B as Receiving service
    A->>CS: Request assertion
    CS-->>A: Assertion, expiresAt = now + 300 s
    A->>B: Calls within the lifetime
    Note over A: Renew before expiresAt, with a margin of about 30 s
    Note over CS: As built, rotation replaces the only key
    A->>B: Call with assertion signed by the old key
    B->>CS: verify
    CS-->>B: 401 not valid
    B-->>A: 401
    A->>CS: Request a new assertion and retry once
    Note over CS: Proposed: publish old and new keys in JWKS, verify against both, sign with new
```

### 6.7 CSTAR unavailable

```mermaid
sequenceDiagram
    participant X as Caller
    participant CS as CSTAR
    participant C as CHOSEN
    participant N as Notify
    X->>CS: Request assertion
    CS--xX: Timeout
    X->>X: Circuit open, fail the delegated operation, retry later
    Note over N,C: Notify sends to topics keep working. No CSTAR on that path.
    C->>CS: Request assertion for a confirmation (option b)
    CS--xC: Timeout
    C->>C: Leave the subscription PENDING, queue the send in Postgres, retry with backoff
    Note over C: Never sends to an unconfirmed or suppressed address
```

## 7. Threat model

Each service is assumed compromisable. The controls listed are **[Proposed]** unless noted.

| Threat | Exposure | Controls |
|---|---|---|
| Cross-tenant access | Tenant derived from request input | Tenant only from `api_client`, a verified assertion or a checked `X-Tenant-Id`; tenant-scoped repositories; tests for cross-tenant refusal |
| Confused deputy | CHOSEN sending to Notify for a tenant the triggering caller doesn't own | CHOSEN requests assertions only for the tenant resolved from its own caller; Notify checks `azp` against the API-key consumer |
| Assertion theft and replay | Bearer-style, 5 minutes, no `jti` check (C5) | Receiver binds `azp` to the authenticated caller; TLS everywhere; never log the header; ask CSTAR for `jti` tracking or a shorter lifetime |
| Wrong issuer or audience | — | CSTAR enforces both (Verified). CHOSEN verifies via `verify`; any local check pins `iss`, `aud` = CHOSEN and the `kid` |
| Algorithm confusion | — | RS256 only, at both ends (Verified in CSTAR and CHOSEN) |
| Signing key compromise | One key, used by every service (C4) | Key in a Vault-backed secret; rotation with overlap; short lifetime; `verify` limits a forged assertion to associations that exist |
| Spoofed calling service | `aud`-based identity (C1) | CSTAR identifies callers by `azp`, or confirms CSS blocks cross-client audience mappers |
| Compromised service credential | Notify's `NOTIFY` credential reaches recipients for every tenant | Notify-only routes; read-only; per-credential rate limit; audit of tenant and volume; rotation runbook |
| Over-privileged service account | An association-only gate (C2) | CHOSEN-side allowlist per service, tenant and operation |
| Unauthorised delegation | Tenant owners associate services for roles, not delegation | Delegation enabled explicitly in CHOSEN by `CHOSEN_OPERATIONS_ADMIN` |
| Gateway bypass, direct backend access | — | NetworkPolicy admits only the APS Kong namespace; no Route (Verified); backend re-verifies every token |
| Unauthorised subscribe, unsubscribe, opt-in | Delegated callers, public links | Double opt-in per channel; signed links; consent events with method and caller; delegated callers limited to allowed operations |
| OTP and verification abuse | Confirmation sends used as a spam vector | Per-address and per-tenant resend limits (exists: 429 in spec); confirmations only to the address being subscribed |
| MCP bypass | Tools exposing routes to agents | MCP behind Kong with the same guards; one tool per route with the same security, so the five tenant tools act only within the caller's tenant and `get_recipients` stays Notify-only |
| Sensitive logging | Addresses, message bodies, assertions | Never log addresses, bodies, tokens or `X-CSTAR-Assertion`; log `jti`, `azp` and tenant only |
| DoS on issuance or verification | CSTAR becomes a shared choke point | Keep CSTAR off high-volume paths; timeouts and circuit breakers; Kong limits on delegated routes |

## 8. Availability and dependencies

- **CSTAR on the request path.** With this model, CSTAR is needed only for:
  - delegated calls into CHOSEN;
  - CHOSEN's confirmation sends, if option (b) is chosen;
  - staff role checks in CHOSEN's UI.

  Notify's topic sends and the webhooks never touch CSTAR.
- **Caching.** Assertions may be reused until `expiresAt`. Renew about 30 seconds early. Cache only
  in Postgres, or not at all, because CHOSEN runs on many pods. Don't cache `verify` results longer
  than 60 seconds; revocation is otherwise immediate.
- **Revocation window.**

  | How the receiver verifies | Revoked access can last up to |
  |---|---|
  | `verify` on each request | Immediate |
  | JWKS only | `ASSERTION_EXPIRES_IN_SECONDS` (300 by default) |
  | `verify`, with a cache of N seconds | N seconds |

- **CSTAR down.** Delegated operations fail closed with 503 and are retried by the caller.
  Confirmations queue and retry, and subscriptions stay `PENDING` until they expire. Staff UI role
  checks fail closed.
- **CHOSEN down.** Notify must defer subscription-based sends, not send to every address or a
  cached list. Transactional and mandatory sends that don't use CHOSEN carry on.
- **Notify down.** CHOSEN queues confirmation and reply sends in Postgres and retries with backoff.
  A person can also ask for the confirmation again.
- **Kinds of message during an outage:**

  | Kind | Uses CHOSEN? | During a CHOSEN outage |
  |---|---|---|
  | Mandatory (legal or safety notices to known addresses) | No | Sent by Notify directly; provider-level STOP lists still apply **[Assumption]** |
  | Transactional (receipts, CHOSEN's own confirmations) | No, or CHOSEN is the sender | Unaffected, or queued |
  | Subscription-based (topic sends) | Yes | Deferred. Never sent without CHOSEN's recipient and suppression check |

- **Timeouts.** Use about 2 seconds for CSTAR calls, a retry with jitter only on idempotent
  requests, and a circuit breaker whose state lives in Postgres or is rebuilt per pod from recent
  failures (no long-lived process state).
- **Circular dependencies.** There are no cycles on any single request, provided that:
  1. Notify doesn't call CHOSEN when CHOSEN asks it to send a direct (non-topic) message; and
  2. CHOSEN's replies to inbound SMS are sent asynchronously, after the webhook returns.

  Both are **[Question]** for the Notify team.

## 9. Alternatives

| | 1. Client credentials only | 2. Client credentials + assertions everywhere | 3. Token exchange with a CSTAR-backed Keycloak extension | 4. Hybrid **[Proposed]** |
|---|---|---|---|---|
| Security | Good for single-tenant callers; multi-tenant callers need broad trust or many credentials | Strong tenant proof, but inherits C1–C5 on every path | Strong if built well; token binding is standard | Strong where it matters; inherits C1–C5 only on two paths |
| Tenant isolation | By credential | By credential + assertion | In the token | By credential, plus assertions for multi-tenant callers |
| Standards | OAuth 2.0 | OAuth + custom header and JWT | RFC 8693 | OAuth + custom header on two paths |
| Implementation complexity | Lowest | High | Highest (Keycloak SPI) | Moderate, phased |
| Operational complexity | Credential per tenant for multi-tenant services | CSTAR in every call | A custom extension in shared CSS Keycloak **[Assumption: CSS doesn't allow custom SPIs]** | CSTAR on low-volume paths only |
| Runtime dependencies | SSO, Kong | + CSTAR on every call | + CSTAR inside Keycloak (every token) | + CSTAR on two paths |
| Performance | Best | +1 or 2 CSTAR round trips per call | Exchange per token | Unaffected on hot paths |
| Availability | Best | CSTAR outage stops everything | Keycloak depends on CSTAR | CSTAR outage stops delegated calls and confirmations only |
| Maintainability | Simple | Many integrations | Owned outside the team | Clear rules per caller type |
| Fits existing services | Matches CHOSEN and Notify today | Notify has no assertion support | Nothing in any repo | Matches today; extends where needed |
| Future consuming apps | Fine for line-of-business apps; poor for platforms | Fine | Fine | Fine for both |

## 10. Implementation phases

| Phase | What | Depends on |
|---|---|---|
| 0 | Decisions and CSTAR questions (section 12); agree CHOSEN → Notify option with the Notify team | — |
| 1 | Finish the current model: `apigw` service guard, tenant-scoped data layer, tenant-staff guard with CSTAR roles, Notify system client, webhook HMAC | Nothing new from CSTAR |
| 2 | CHOSEN → Notify confirmations: option (b) pilot in DEV, with Notify verifying assertions | Notify changes; C1 and C3 answered |
| 3 | Delegated common services → CHOSEN: `DELEGATED` system role, `CstarAssertionGuard`, delegation grants, binding check | Phase 2 learnings; a first consumer (CHEFS?) |
| 4 | Hardening: key rotation with overlap, replay controls, monitoring of CSTAR latency and errors | CSTAR backlog |

## 11. Backlog

### CHOSEN development

1. Service-token guard for `apigw` tokens (`azp` → `api_client`), marked `@AuthenticatesCaller()`.
2. Tenant-staff guard: `X-Tenant-Id`, CSTAR membership and `CstarRole`s, using the user's token.
3. Tenant-scoped repository base, with cross-tenant tests.
4. Outbox table and worker for sends to Notify, with retry and backoff.
5. *(Phase 2)* CSTAR client: request an assertion, with timeout and circuit breaker.
6. *(Phase 3)* `CstarAssertionGuard`: header, `verify`, `azp` binding, tenant through
   `external_id`, delegation grant, `sub` roles.
7. *(Phase 3)* Data model: `api_client.cstar_client_identifier`, `system_role = DELEGATED`, a
   `delegation_grant` table (tenant, service, operations). Update `docs/data-model.md` and
   `docs/openapi.yaml`.
8. Logging rule and test: never log `X-CSTAR-Assertion`, tokens, addresses or bodies.

### DevOps

1. A `standard`-realm integration for CHOSEN with a service account, used for CSTAR calls. Per C3,
   it must not be registered as a CSTAR service account while assertion routes refuse those.
2. New backend environment variables in DEV, TEST and PROD:
   - `CSTAR_API_URL`
   - `CSTAR_CLIENT_ID`
   - `CSTAR_CLIENT_SECRET` (secret)
   - `CSTAR_ASSERTION_AUDIENCE_NOTIFY`
   - `CSTAR_TIMEOUT_MS`
3. Confirm egress from CHOSEN's namespace to CSTAR's route.
4. Register CHOSEN as a CSTAR connected service in each environment, with its roles.
5. Alerts on CSTAR error rate and latency from CHOSEN.

### Asks of CSTAR

1. Identify callers by `azp` on assertion routes.
2. Allow registered service accounts on assertion routes.
3. Support more than one signing key, for rotation with overlap.
4. Optional `jti` replay tracking, or a configurable shorter lifetime.
5. Optional per-pair delegation or scopes.
6. Document the receiver's duty to compare `azp` with the authenticated caller.

### Asks of Notify

1. Choose option (a) or (b) for CHOSEN's sends.
2. If (b): verify assertions on a CHOSEN send route, map API-key consumer to CSTAR client
   identifier.
3. Confirm direct sends never call CHOSEN.

## 12. Outstanding questions

### For the CSTAR team

1. Can a BC Gov SSO integration add an audience mapper that names another team's client? If so,
   is `aud`-based caller identity on the assertion routes (C1) a known risk, and will it move to
   `azp`?
2. Is refusing registered service accounts on the assertion routes (C3) intended? Which client
   should a background service use to request assertions?
3. What's the plan for key rotation (C4), and the `ASSERTION_ISSUER` value in each environment?
4. Is reuse within the lifetime intended (C5)? Is there a plan to track `jti`?
5. Are there plans for delegation permissions between services, beyond tenant association (C2)?
6. What are the rate limits and availability target for `verify`? Do service calls from other
   namespaces share the route's per-IP HAProxy limits?
7. Has the merged "DO_NOT_MERGE" headless-access change (#723) been fully tested (C8)?
8. Which services use assertions in production today?

### For CHOSEN's architect

1. Is CHOSEN → Notify option (b) worth the CSTAR dependency on confirmations, against option (a)?
2. Should delegated common services (phase 3) be in scope for CHOSEN's first release?
3. Is "tenant enables a delegated service in CHOSEN" the right consent model, or is CSTAR
   association enough?
4. Should CHOSEN offer a policy check for Notify ("may this send go out?"), or is
   `/recipients/query` the only contract?
5. The five tenant MCP tools (`subscribe`, `unsubscribe` and others) let an agent change
   subscriptions. Should a delegated caller (phase 3) be able to use them, and should an
   agent's changes be recorded as a distinct consent method?
