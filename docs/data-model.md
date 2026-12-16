# CHOSEN data model (draft for review)

This is the first draft of the Common Hosted Subscription for Event Notifications (CHOSEN) data model. It follows Notify's conventions:

- tables and columns in `snake_case`, in their own Postgres schema (`chosen`)
- UUID primary keys
- lookup tables (`*_code`) for statuses and types, not Postgres enums
- `created_at`, `created_by`, `updated_at` and `updated_by` on every table that can change (left out of the diagram)
- Flyway SQL owns the schema; TypeORM entities map to it with `synchronize: false`

## Decisions this model is built on

| # | Decision |
|---|---|
| 1 | A subscriber chooses **topics**. Each topic declares its own **filter fields**, which makes the model generic. Phase 1 supports exact matches; a field can take several values. Phase 2 adds numeric thresholds. |
| 2 | The concept is called a **topic**, not an event. A topic that's sent for one of the tenant's Notify events takes the event's short name as its key, so Notify and the LOB app name it the same way. A topic has one identifier, never two. |
| 3 | CHOSEN stores **verified addresses**, plus an optional external subject ID. It doesn't look up identities from other systems. |
| 4 | `STOP` unsubscribes a number from all of its SMS subscriptions, with every tenant. It isn't a suppression: CHOSEN records which subscriptions it ended, so `START` restores exactly those, and anything the person subscribes to afterwards is a fresh opt-in. Opt-outs are self-managed at the provider, so CHOSEN replies, with a link where the person can choose alerts to restore. Topic keywords (e.g. `ROADS OFF`) and links hosted by CHOSEN opt out of one topic. |
| 5 | Notify owns the phone numbers and receives inbound texts. It forwards them to CHOSEN as webhooks, and CHOSEN never connects to an SMS provider. |
| 6 | Unsubscribe links for each recipient, plus a "manage subscriptions" page for each topic. |
| 7 | `get_recipients` leaves out anyone opted out or suppressed; Notify doesn't filter. |
| 8 | Confirm and unsubscribe pages are hosted by CHOSEN, with an optional redirect for each tenant, not each topic. |
| 9 | REST with an OpenAPI spec is the source of truth, plus a thin MCP layer for Notify. |
| 10 | Multi-tenant, aligned with CSTAR. A **contact belongs to one tenant**: the same address used with two tenants is two contacts. |
| 11 | One subscription per contact and topic. Several filter values sit on that one subscription, and the API can change them without resubscribing. |
| 12 | Suppressions are for blocks the person didn't choose topic by topic. An email spam complaint suppresses the address only for the tenant whose email was reported. A hard bounce suppresses it for every tenant. A tenant can also suppress an address by hand. |
| 13 | Topic keywords are unique across CHOSEN. |
| 14 | Personal data is encrypted in the application before it reaches the database, with a keyed hash alongside for lookups. See [Encryption](#encryption). |
| 15 | Services authenticate with **OAuth2 client credentials**, which tenants create inside CHOSEN. CHOSEN has the API Services Portal issue them and links each client ID to a tenant, or to Notify. Secrets are never stored. |

## Diagram

```mermaid
erDiagram
    tenant ||--o{ topic : owns
    tenant ||--o{ contact : owns
    tenant ||--o{ api_client : "calls as"
    topic ||--o{ topic_channel : "offered on"
    topic ||--o{ filter_field : declares
    topic ||--o{ subscription : has
    contact ||--o{ subscription : has
    subscription ||--o{ subscription_filter_value : "filters by"
    filter_field ||--o{ subscription_filter_value : "values for"
    subscription ||--o{ consent_event : "history of"
    contact ||--o{ action_token : "issued to"
    inbound_message ||--o{ consent_event : causes
    sms_opt_out ||--o{ subscription : ended
    sms_opt_out ||--o{ action_token : "re-subscribe page for"
    inbound_message ||--o| sms_opt_out : records

    tenant {
        uuid id PK
        varchar external_id "CSTAR tenant ID"
        varchar name
        varchar slug UK
        varchar status FK
        varchar redirect_url "https; hosted pages send people here"
        int default_pending_expiry_minutes
    }
    api_client {
        uuid id PK
        varchar client_id UK "from the API Services Portal"
        uuid tenant_id FK "empty for a system client"
        varchar system_role FK "e.g. NOTIFY; empty for a tenant client"
        varchar label
        varchar flow "as reported by the portal"
        varchar created_by "who issued it"
        timestamptz created_at "when it was issued"
        timestamptz rotated_at
        varchar revoked_by
        timestamptz revoked_at
    }
    topic {
        uuid id PK
        uuid tenant_id FK
        varchar key "unique per tenant; a Notify event's short name if sent for one"
        boolean confirmation_required "double opt-in, every channel"
        varchar name
        varchar description
        int pending_expiry_minutes "null = the tenant's default"
        varchar status FK
    }
    topic_channel {
        uuid id PK
        uuid topic_id FK
        varchar channel FK "EMAIL or SMS"
        varchar confirmation_template_id "Notify template"
        jsonb confirmation_template_inline "subject and body"
        varchar welcome_template_id "optional"
        jsonb welcome_template_inline
        varchar opt_out_reply_template_id "SMS only, optional"
        jsonb opt_out_reply_template_inline
        varchar sms_keyword "e.g. ROADS; unique; SMS only, required"
    }
    filter_field {
        uuid id PK
        uuid topic_id FK
        varchar name "e.g. region"
        varchar label "as people see it"
        varchar data_type FK "TEXT; NUMBER in phase 2"
        varchar match_type FK "EXACT; MIN or MAX in phase 2"
        boolean allow_multiple
        boolean required
        jsonb allowed_values "optional list"
    }
    contact {
        uuid id PK
        uuid tenant_id FK
        varchar channel FK
        bytea address_encrypted "E.164 or lower-case email"
        varchar address_hash "lookup hash"
        bytea external_subject_id_encrypted
        varchar external_subject_id_hash
        smallint key_version
        timestamptz verified_at
        uuid replaced_by FK "set when the address changes"
    }
    subscription {
        uuid id PK
        uuid topic_id FK
        uuid contact_id FK
        varchar status FK "PENDING ACTIVE UNSUBSCRIBED EXPIRED"
        uuid sms_opt_out_id FK "set while a STOP has ended it"
        int token_version "bump to revoke links"
        timestamptz subscribed_at "or last subscribed again"
        timestamptz pending_expires_at "set only while PENDING"
        timestamptz confirmed_at
        timestamptz unsubscribed_at
    }
    subscription_filter_value {
        uuid id PK
        uuid subscription_id FK
        uuid filter_field_id FK
        varchar value_text
    }
    suppression {
        uuid id PK
        uuid tenant_id FK "null = every tenant"
        varchar channel FK
        bytea address_encrypted
        varchar address_hash "lookup hash"
        smallint key_version
        varchar sender "SMS sender number; null for email"
        varchar reason FK "BOUNCE COMPLAINT MANUAL"
        varchar note
        varchar notify_event_id UK "delivery event that caused it"
        timestamptz suppressed_at
        timestamptz lifted_at
    }
    sms_opt_out {
        uuid id PK
        varchar phone_hash "lookup hash"
        varchar sender "the number STOP was sent to"
        uuid inbound_message_id FK
        timestamptz received_at "by the provider"
        timestamptz closed_at "START or the re-subscribe page"
    }
    consent_event {
        uuid id PK
        uuid subscription_id FK
        varchar action FK "OPT_IN CONFIRM OPT_OUT ..."
        varchar method FK "API LINK KEYWORD STOP ..."
        text consent_text "null if not supplied"
        varchar actor
        inet source_ip
        varchar user_agent
        jsonb filters "after the change"
        varchar reason "for OPT_OUT"
        uuid inbound_message_id FK
        timestamptz occurred_at
    }
    action_token {
        uuid id PK
        uuid contact_id FK "empty for RESUBSCRIBE"
        uuid subscription_id FK
        uuid sms_opt_out_id FK "RESUBSCRIBE only"
        varchar purpose FK "CONFIRM MANAGE RESUBSCRIBE"
        varchar token_hash UK
        varchar sender "SMS CONFIRM: number it was sent from"
        varchar notify_notification_id "SMS CONFIRM: Notify's ID for the send"
        timestamptz expires_at
        timestamptz used_at
    }
    inbound_message {
        uuid id PK
        varchar notify_event_id UK
        bytea from_address_encrypted
        varchar from_address_hash
        varchar to_sender
        bytea body_encrypted
        smallint key_version
        varchar outcome
        varchar reply_to_notification_id "traced by Notify"
        varchar reply_to_tenant_id "CSTAR ID, traced by Notify"
        varchar reply_to_event_code "traced by Notify"
        timestamptz received_at
    }
    audit_event {
        uuid id PK
        uuid tenant_id FK
        varchar entity_type
        uuid entity_id
        varchar action
        varchar actor
        jsonb changes
        timestamptz occurred_at
    }
```

## Tables

### Tenants and topics

**`tenant`**: a service that uses CHOSEN. `external_id` holds the CSTAR tenant ID, the same one Notify uses, so the two systems agree on who a tenant is. A tenant's services call as one of its `api_client` rows and see only its own data.
- **Settings**, changed by tenant staff in CHOSEN's UI (`/tenant/settings`) and recorded in `audit_event`:
  - `redirect_url`: where the hosted pages send the person after they confirm or unsubscribe, for every topic. CHOSEN adds `topic` and `result` to the query string. It must be `https`, and the pages only redirect to this saved value, never to a URL carried in a link, so they can't be used to send people to other sites. If it's empty, CHOSEN shows its own page.
  - `default_pending_expiry_minutes`: the confirmation window for topics that don't set their own; 1440 unless changed.

**`api_client`**: a set of client credentials that may call CHOSEN's API, and who it calls as.
- **Issued inside CHOSEN.** A tenant admin, or an operator for a system client, asks CHOSEN for credentials. CHOSEN has the API Services Portal issue them for CHOSEN's gateway, then saves a row here. The response carries the client secret once; **it is never stored**.
- **Exactly one of `tenant_id` and `system_role` is set.** A tenant client sees only that tenant's data. A system client, so far only `NOTIFY`, can call the Notify-only endpoints and name a tenant in the request.
- **Finding the caller:** every request's token carries the client ID as `azp`. CHOSEN looks it up here, among rows where `revoked_at` is empty. An unknown or revoked client ID is refused, even if Kong accepted the token.
- **Rotating** gets a new secret from the portal for the same client ID and sets `rotated_at`. Nothing else changes.
- **Revoking** sets `revoked_at` and `revoked_by`, which takes effect immediately. Rows are never deleted, so the audit trail keeps who could call as whom. The portal's API can't delete the consumer yet, so that's a manual step.
- A tenant can have several clients, such as one for each app or environment; `label` tells them apart.
- Issuing, rotating and revoking are recorded in `audit_event`.

**`topic`**: something a person can subscribe to, such as road-closure alerts. Its `key` is what apps and Notify pass to the API, and it's unique within a tenant.
- **Key and Notify events:** a topic sent for one of the tenant's Notify events uses the event's short name as its `key`, such as `road-closures`. Both are unique within a tenant and follow the same format (up to 64 lower-case letters or digits, in groups separated by single hyphens, Notify's rule for event short names). The key never changes, so Notify passes the event's short name to `get_recipients` as the topic key, and the event's values are the filters. There's no separate event-name column: two names for one topic would need rules to keep them in step. The link holds only by the names matching; a mismatch makes `get_recipients` return 404, never the wrong people.
- `tenant_id` is set from the caller's credential when the topic is created, never from the request body, and never changes. The API returns it as `tenantId`, the tenant's CSTAR ID (`external_id`).
- `confirmation_required`: double opt-in, set for the whole topic rather than per channel. New subscriptions stay `PENDING` until the person confirms: by the link for email, and by replying `YES` (or `<keyword> YES`) or the link for SMS. Each channel then needs a confirmation template. Changing it affects only new subscriptions.
- `pending_expiry_minutes`: how long an unconfirmed subscription waits before it becomes `EXPIRED`, when the topic requires confirmation. Empty means the tenant's `default_pending_expiry_minutes`.

**`topic_channel`**: which channels a topic offers, and the settings for each. A topic always keeps at least one: removing its last channel is refused, as is removing one that active or pending subscriptions use.
- **Confirmation template:** either a Notify template ID or inline content, for each channel, because an email and a text need different wording. Inline content is stored as JSON: `{subject, body}` for email, `{body}` for SMS. An email's body must include `((confirmUrl))`. Required when the topic's `confirmation_required` is on.
- **Welcome template** (optional, either channel): sent when a subscription becomes `ACTIVE`. Without one, nothing is sent.
- **Opt-out reply template** (optional, SMS): the reply to `<keyword> OFF`. Without one, CHOSEN sends its default, "You won't get ((topicName)) texts any more."
- Every template is either a Notify template ID or inline text. CHOSEN sends them through Notify, as the topic's tenant.
- **CHOSEN's own messages:** the replies to `STOP`, `START` and `HELP` are the same for every tenant, because those keywords cover every tenant on the number. They're CHOSEN configuration, not tenant settings. The STOP reply carries the link to the re-subscribe page.
- **`sms_keyword`:** required for an SMS channel and empty for an email channel, enforced with a check constraint (`(channel = 'SMS') = (sms_keyword IS NOT NULL)`). Used for topic opt-out (`ROADS OFF`). Keywords are **unique across all of CHOSEN**, so every sender number recognises every topic keyword. `ROADS OFF` means the same topic whichever number it's sent to, so an inbound text can be matched to a topic without knowing which tenant it's for. Keywords are claimed first come, first served, and can't be one of the system keywords below or a word carriers reserve, in English or French (`STOP`, `STOPALL`, `END`, `CANCEL`, `QUIT`, `UNSUBSCRIBE`, `START`, `UNSTOP`, `HELP`, `INFO`, `YES`, `NO`, `OPTOUT`, `OPTIN`, `ARRET`, `AIDE`). The list is `RESERVED_SMS_KEYWORDS` in the backend.
- The keyword is also used for SMS confirmation: `ROADS YES` confirms a pending subscription to that topic.
- **System keywords are separate:** `STOP`, `START`, `HELP`, `INFO` and `YES` behave the same on every number and belong to no topic.
- **A plain `YES`** confirms the pending subscription whose confirmation was sent to that phone from that sender number (`action_token.sender`). If several match, for example on a short code shared by tenants, nothing is confirmed and CHOSEN asks the person to reply `<keyword> YES`. Confirming the wrong subscription would be worse than asking.

**`filter_field`**: the filter fields a topic declares; this is what keeps the model generic.
- Phase 1 allows only `data_type = TEXT` with `match_type = EXACT`.
- `allow_multiple`: the subscriber may choose several values.
- `allowed_values`: an optional list to check choices against, such as the valid region codes.

### Contacts and subscriptions

**`contact`**: a verified address that belongs to one tenant.
- It's unique on `(tenant_id, channel, address_hash)`.
- Addresses are normalised before they're stored: phone numbers in E.164 format, emails trimmed and lower-cased.
- The address and `external_subject_id` are stored encrypted, each with a lookup hash; see [Encryption](#encryption).
- `external_subject_id` is optional and free-form, for example the tenant's own user ID or a BCSC GUID. CHOSEN stores it but never resolves it.
- Changing an address creates a new, unverified contact and moves the subscriptions across once it's verified, so the consent history stays tied to the address it was given for. The old contact's `replaced_by` then points to the new one.

**`subscription`**: one contact subscribed to one topic. It's unique on `(topic_id, contact_id)`.
- The channel comes from the contact.
- Statuses: `PENDING` → `ACTIVE` → `UNSUBSCRIBED`, or `PENDING` → `EXPIRED`.
- `subscribed_at` is when the person subscribed, or last subscribed again; the API returns it as `createdAt`. `created_at` stays when the row was first made. Subscribing again also increases `token_version`, so links from the earlier subscription stop working.
- `pending_expires_at` is set exactly while the status is `PENDING` (a check enforces it): the topic's `pending_expiry_minutes`, or the tenant's default, after subscribing.
- A `STOP` unsubscribes it, and `sms_opt_out_id` records which `STOP` did. Any later change to the subscription clears it, so `START` never undoes something the person did afterwards.

**`subscription_filter_value`**: one row for each value a subscriber chose. Filter values can be changed later through the API or the manage page without resubscribing; each change is recorded as a `FILTERS_CHANGED` consent event, for example two rows for `region = victoria` and `region = nanaimo`.
- A field with no rows matches anything.
- Rows are indexed on `(filter_field_id, value_text)`, so matching is an indexed lookup.
- Phase 2 adds `value_numeric` for threshold matches. No other table changes.

### Opt-outs and consent

**`sms_opt_out`**: one row for each `STOP`. When a number texts `STOP`, CHOSEN finds its contacts in every tenant by `phone_hash` and unsubscribes their `ACTIVE` and `PENDING` SMS subscriptions, with consent events of method `SMS_STOP`. The `ACTIVE` ones point back to the row through `subscription.sms_opt_out_id`. `PENDING` ones aren't linked, because they were never confirmed and so aren't restored.
- **`START`** sent to the same `sender` restores the linked subscriptions that are still `UNSUBSCRIBED`, records `OPT_IN` with method `SMS_START`, and sets `closed_at`.
- **The re-subscribe page** (linked from CHOSEN's STOP reply) lists the linked subscriptions across every tenant. The person picks the ones to restore, which records `OPT_IN` with method `RESUBSCRIBE_PAGE`. That's a fresh choice, so it also sets `closed_at`, and a later `START` doesn't bring back the rest.
- **New subscriptions after a STOP** are ordinary opt-ins, with confirmation if the topic requires it. Nothing blocks them.
- **Every tenant, every number.** CHOSEN doesn't know which topics are sent from which number, so a `STOP` ends the number's SMS subscriptions with every tenant, including topics sent from a different number.
- **Order.** Inbound texts can arrive out of order. A `STOP` that the provider received before a `START` already processed for the same number and sender is recorded but ends nothing.
- Tenants see their subscription become `UNSUBSCRIBED` with method `SMS_STOP`, but not which service's message the person was answering.

**`suppression`**: "don't send to this address". Matching uses the address's lookup hash; the address is also stored encrypted, so a tenant can see what it suppressed even when it has no contact with that address. Some rows apply to every tenant, so `tenant_id` is empty on those:

| Cause | `tenant_id` | `sender` | Applies to |
|---|---|---|---|
| Email hard bounce (the address doesn't exist) | empty | empty | Every tenant |
| Email spam complaint | the tenant whose email was reported | empty | That tenant only |
| Manual, by a tenant admin | that tenant | empty, or a sender number | That tenant only |

- A tenant lifts one of its own suppressions by setting `lifted_at`; rows are never deleted. Nobody can lift a hard bounce yet: a CHOSEN-admin route will, with the admin UI.
- Only one suppression is in force for a given tenant (or every tenant), address and sender (`uq_suppression_active`). Suppressing again returns it, and a delivery event for an address already suppressed changes nothing.
- `notify_event_id` is unique, so a delivery event Notify sends twice is processed once.
- An SMS `STOP` isn't a suppression; see `sms_opt_out`.
- Tenants see a shared hard bounce only when it matches one of their own contacts, and never its reason. They can't see other tenants' suppressions.

**`consent_event`**: append-only proof of every change to a subscription (a trigger refuses updates and deletes), including filter changes (`FILTERS_CHANGED`). It records who did it, how (API, link, keyword, STOP, admin), what wording they were shown, when, and from which IP address. The wording is optional on `subscribe`, so `consent_text` is null when the LOB app doesn't send it; for confirmations, it's the message CHOSEN sent. This is what we produce if anyone asks for evidence of consent.

**`inbound_message`**: each inbound text forwarded by Notify.
- `notify_event_id` is unique, so a webhook delivered twice is processed only once.
- `outcome` records what CHOSEN did with the text, for example `STOP_APPLIED`, `KEYWORD_OPT_OUT`, `CONFIRMED` or `UNRECOGNISED`.
- **Tracing:** when the person replied to a message Notify sent, Notify matches the provider's ID for it (AWS's `previousPublishedMessageId`) to its own record of the send, and passes the notification ID, tenant and event code. The event code is the topic's key. CHOSEN stores them in the `reply_to_*` columns, matches a plain `YES` to the confirmation it answers, and puts the traced topic first on the re-subscribe page. Tracing never narrows `STOP`. The columns are empty when nothing was traced.

### Tokens and audit

**`action_token`**: short-lived links, stored only as a hash of the token:
- `CONFIRM`: confirms a subscription, by the link or, for SMS, by a `YES` reply. Single use, and expires with the pending subscription. For SMS, `sender` records the number the confirmation was sent from, so a plain `YES` can be matched to it.
- `MANAGE`: signs in to the manage page. It can be used repeatedly for 30 minutes, because the page makes several calls with it.
- `RESUBSCRIBE`: the link in CHOSEN's STOP reply. It belongs to an `sms_opt_out`, not a contact, because the page spans tenants. Single use, and it expires after 7 days or when the opt-out is closed.
- For SMS `CONFIRM`, `notify_notification_id` is Notify's ID for the confirmation send, so a traced `YES` can be matched to it exactly.

**Unsubscribe links are not stored in a table.** `get_recipients` would otherwise write a row for every recipient on every send. Each link instead carries a signed token made from the subscription ID and its `token_version` (`LinkTokenService`): 23 bytes of claims and a 16-byte HMAC-SHA256, 52 characters in base64url, short enough for a text. The keys come from `LINK_SIGNING_KEYS`, versioned so they can be rotated without breaking links already sent. CHOSEN checks the signature, and that the `token_version` is still current, when the link is used. Increasing `token_version`, which unsubscribing and subscribing again both do, cancels all of that subscription's old links. The links don't expire, because they sit in inboxes for years.

**`audit_event`**: changes to tenants, topics and settings, with who made each change and what changed. Subscription changes go in `consent_event`, not here. `changes` holds one entry for each field that changed, with its value before and after as text (JSON for a list or object), so the API can return one typed shape for every kind of entity.

### CSTAR role cache

**`cstar_role_cache`**: CSTAR's answer to "what are this staff member's CHOSEN roles in this tenant?", kept for 15 seconds so a burst of page loads in CHOSEN's UI doesn't become a burst of CSTAR calls and hit its rate limit. It's in Postgres so every pod shares it; Notify keeps the same thing in Redis, which CHOSEN doesn't run. Only a member's roles are kept: "not a member" and failures are asked again every time, so someone just added isn't turned away and an outage can't lock anyone out. A failed read or write of the cache falls back to asking CSTAR.
- `UNLOGGED`: cheaper to write, and empty after a crash, which only costs fresh CSTAR calls.
- One row per staff member and tenant, overwritten on each lookup, so it stays the size of the staff list and needs no cleanup.
- A role taken away in CSTAR keeps working until the row expires, at most 15 seconds.

### Lookup tables

`channel_code`, `api_client_system_role_code`, `tenant_status_code`, `topic_status_code`, `subscription_status_code`, `filter_data_type_code`, `filter_match_type_code`, `suppression_reason_code`, `consent_action_code`, `consent_method_code`, `token_purpose_code`.

## How `get_recipients` uses this

Notify calls `get_recipients(topic, channel, filters, sender)`, naming the topic by its key, which for an event is the event's short name. `sender` is the SMS number Notify will send from. CHOSEN returns contacts that meet all of these conditions:
1. The contact has an `ACTIVE` subscription to the topic on that channel. A number that texted `STOP` fails here, because `STOP` unsubscribed it.
2. For every filter field where the subscriber chose values, at least one of their values is among the values Notify passed.
3. The contact has no active `suppression` for its address:
   - for SMS, none of this tenant's, for this sender number or for every sender;
   - for email, none that applies to every tenant, and none for this tenant.

A filter field Notify leaves out doesn't restrict anyone; one it sends with no values matches only subscribers who chose none. A suspended tenant's topics have no recipients.

Each recipient comes back with its address and two links carrying the same signed token: `unsubscribeUrl`, the hosted page, for the message body, and `oneClickUnsubscribeUrl`, the API, for the email's `List-Unsubscribe` header.

**Every recipient, in one streamed response.** A topic can have hundreds of thousands of subscribers. CHOSEN reads them in subscription ID order, 1,000 at a time, inside one `REPEATABLE READ` transaction, so the whole list is one moment's view, and writes each batch out before reading the next. Each batch starts after the last ID of the one before, which `idx_subscription_topic_status_id (topic_id, status, id)` makes a direct index lookup rather than a fresh sort of every match. Measured locally, 100,000 subscribers take about 2.5 seconds and 1,000,000 about 28, with flat memory. Kong passes the response through unbuffered.

## Encryption

Addresses and other personal data are encrypted by CHOSEN before they're written, so a leaked dump or backup, or someone querying the database directly, sees only encrypted values. The platform's disk and backup encryption stays on as well.

| Table | Encrypted | Lookup hash | Plain text |
|---|---|---|---|
| `contact` | `address`, `external_subject_id` | both | everything else |
| `suppression` | `address` | `address` | everything else |
| `sms_opt_out` | nothing stored | `phone` | everything else |
| `inbound_message` | `from_address`, `body` | `from_address` | sender, outcome, times |

- **Encryption:** AES-256-GCM, with a fresh random nonce for each value. The nonce is stored with the encrypted value.
- **Lookup hash:** HMAC-SHA256 of the **normalised** value (E.164 phone, trimmed lower-case email). Unique constraints and lookups by address use the hash, so queries never need the plain value.
- **Keys:** an encryption key and a separate hash key, supplied from Vault or an OpenShift secret and never stored in the database. `key_version` on each row allows the encryption key to be rotated gradually. The hash key is long-lived: changing it means recalculating every hash.
- **Not encrypted:** consent wording, topic and filter configuration, filter values, and audit metadata. Filter values must stay plain so recipient matching can use the index. They describe preferences, such as a region, not who the person is.
- **Limits:** addresses can only be searched by exact match. Partial searches such as "contains @gmail" aren't possible.
- **Logging:** addresses are never logged in full; they're masked, e.g. `+1250***4567`.
- **Database access:** the app's database account has only the permissions it needs.
- **Implementation:** follow the pattern of Notify's `encryption.service.ts`.

## Open questions

1. **Retention:** how long we keep unsubscribed contacts, consent history and inbound texts. Likely years; deferred until the first build is done.
2. **Notify's side of tracing:** Notify must check SNS's signature on every inbound message, index `notification_request_detail.provider_response_id` (it has no index today), and keep those rows as long as people might reply to an old message.
3. **STOP reply with a link:** confirm with the CTA contact that a link in the STOP confirmation is allowed on the shared short code. If it isn't, the reply drops the link and the manage link in every alert does the job.
4. **Whether AWS still blocks numbers added to its opt-out list by hand** while opt-outs are self-managed. If it does, CHOSEN could keep AWS's list in step, as a backstop for senders that don't ask CHOSEN for recipients. Test in DEV.
