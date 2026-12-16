# Common Hosted Subscription for Event Notifications (CHOSEN)

A headless, multi-tenant service that manages who is subscribed to which topics, on which channel, and whether they can be contacted. It sends through [Notify](https://github.com/bcgov/common-notify) but is not part of it.

It does three things for any line-of-business (LOB) app:
1. **Subscribe** people to a topic, with their channel, email address or phone number, and filters, and keep proof that they agreed.
2. **Unsubscribe** them from one topic, or stop everything, in whatever way they choose.
3. **Return the recipients** for a topic when an event happens, leaving out anyone who has opted out.

It also handles the rules that come with them: confirming addresses, SMS opt-out keywords, consent history and audit, and encrypting personal data.

## Glossary

| Term | Meaning |
|---|---|
| **Tenant** | A service that uses CHOSEN, such as a road-conditions service. Each tenant sees only its own topics and subscribers. It's the same tenant as in Notify and CSTAR. |
| **LOB app** | Line-of-business app: the tenant's own application. People subscribe there, and it calls CHOSEN's API. |
| **Topic** | Something people can subscribe to, such as "road closures". Each tenant creates its own. |
| **Channel** | How a message is delivered: email or SMS. |
| **Filter** | A choice that narrows a topic, such as `region = Victoria`. A person can pick several values. A filter they leave empty matches everything. |
| **Address** | Where messages are sent: an email address or a mobile phone number, depending on the channel. Never a postal address. |
| **Contact** | One verified address, belonging to one tenant. |
| **Subscription** | One contact signed up to one topic, with their filters. |
| **Double opt-in** | The person must confirm before messages start: by clicking a link (email) or replying `YES` (SMS). It's switched on or off for the whole topic, on every channel. |
| **Pending** | A subscription waiting for confirmation. If it isn't confirmed in time, it expires. |
| **Opt-out / unsubscribe** | The person stops messages from one topic, by link, by the manage page, or by texting a keyword such as `ROADS OFF`. |
| **Keyword** | A short word for a topic, such as `ROADS`. People text `ROADS YES` to confirm and `ROADS OFF` to unsubscribe. Each keyword is unique across CHOSEN. |
| **STOP / START** | Texting `STOP` unsubscribes the phone number from **everything**, for every tenant. `START` restores what `STOP` ended. Carriers require this. |
| **Suppression** | "Don't send to this address", for example an email that bounced or a block by a tenant's staff. It blocks messages without changing subscriptions. |
| **Sender number** | The phone number or short code a text comes from. Notify owns these, and several tenants may share one. |
| **Recipients** | The people a message goes to. Notify asks CHOSEN for them each time it sends (`get_recipients`). Anyone opted out or suppressed is left out. |
| **Consent event** | A permanent record of each time someone subscribed, confirmed, changed filters or opted out, with the wording they were shown. It's the proof of consent. |
| **Manage page** | CHOSEN's web page where a person can see and change their own subscriptions. |

## How subscribing works

**The LOB app owns the subscribe experience; CHOSEN stores and enforces the result.** Only the LOB app knows what its events mean, which filters make sense (a region, a threshold, etc), and who its user is. The app always supplies the email address or phone number when it calls `subscribe`; where it gets it is up to the app, such as from the person's sign-in (BC Services Card, for example) or by asking them. CHOSEN has no subscribe screen of its own.

1. **Set up the topic:** the LOB app, or a CHOSEN operator, creates the topic in CHOSEN with:
   - its key, such as `road-closures`. For a topic sent for one of the tenant's Notify events, the key is the event's code, so Notify can ask for its recipients by that code;
   - whether it requires double opt-in, for all of its channels;
   - its channels (email, SMS), each with its own confirmation message;
   - its SMS keyword, such as `ROADS`;
   - optionally, its **filter fields**: the ways people can narrow the topic, such as `region` or `highway`. Fields can be added, changed or removed later. A field added later matches everything for existing subscribers until they choose values.
2. **The person subscribes in the LOB app.** The app calls CHOSEN's `subscribe` with the channel, the email address or phone number, the chosen filters, how the person subscribed and, optionally, the consent wording they were shown.
3. **CHOSEN records it.** It finds or creates the contact (the address is encrypted, with a lookup hash), creates the subscription, and saves a consent event as proof.
4. **CHOSEN confirms the address, if the topic requires it (double opt-in).** The topic's `confirmationRequired` flag applies to all of its channels. When it's on, the subscription stays `PENDING` and CHOSEN sends a confirmation message through Notify:
   - **Email:** the person clicks the link and presses Confirm on CHOSEN's hosted page.
   - **SMS:** the person replies `YES`, or `<keyword> YES` (e.g. `ROADS YES`). The message can also include the link.

   The subscription then becomes `ACTIVE`. If nobody confirms in time, it becomes `EXPIRED` and nothing is ever sent to it. When the flag is off, the subscription is `ACTIVE` straight away.
5. **From then on, the person receives messages.** When the event happens, Notify asks CHOSEN for the recipients, and this subscription is included if its filters match.

People change their filters, or their address, through the LOB app (which calls CHOSEN's API) or on CHOSEN's "manage subscriptions" page. A new address goes through confirmation again before anything moves to it.

### Subscribing by email

```mermaid
sequenceDiagram
    autonumber
    actor Citizen
    participant LOB as LOB app
    participant CHOSEN
    participant Notify
    participant Provider as Email provider

    Note over LOB,CHOSEN: Set up the topic: its email channel and, optionally, filter fields

    Citizen->>LOB: Choose a topic, filters (e.g. region = Victoria) and an email address
    LOB->>CHOSEN: subscribe(topic, EMAIL, address, filters, consent wording)
    CHOSEN->>CHOSEN: Find or create the contact, create the subscription, record OPT_IN
    CHOSEN-->>LOB: 201, status ACTIVE

    Note over LOB,Provider: Later, when the event happens
    LOB->>Notify: Trigger the event (event type + payload)
    Notify->>CHOSEN: get_recipients(topic key = event code, filters, EMAIL)
    CHOSEN-->>Notify: Matching ACTIVE recipients, opted-out excluded, each with an unsubscribe link
    Notify->>Provider: Send
    Provider->>Citizen: The notification, with the unsubscribe link
```

**Double opt-in (optional):** the subscription starts as `PENDING` and CHOSEN emails a confirmation link. The person opens it and presses Confirm, and the subscription becomes `ACTIVE`. Opening the link alone does nothing, because mail scanners open links automatically.

### Subscribing by SMS

```mermaid
sequenceDiagram
    autonumber
    actor Citizen
    participant LOB as LOB app
    participant CHOSEN
    participant Notify
    participant Provider as SMS provider

    Note over LOB,CHOSEN: Set up the topic: its SMS channel (with a keyword, e.g. ROADS) and, optionally, filter fields

    Citizen->>LOB: Choose a topic, filters (e.g. region = Victoria) and a phone number
    LOB->>CHOSEN: subscribe(topic, SMS, phone number, filters, consent wording)
    CHOSEN->>CHOSEN: Find or create the contact, create the subscription, record OPT_IN
    CHOSEN-->>LOB: 201, status ACTIVE

    Note over LOB,Provider: Later, when the event happens
    LOB->>Notify: Trigger the event (event type + payload)
    Notify->>CHOSEN: get_recipients(topic key = event code, filters, SMS, sender number)
    CHOSEN-->>Notify: Matching ACTIVE recipients, suppressed numbers excluded
    Notify->>Provider: Send from the sender number
    Provider->>Citizen: The notification
```

**Double opt-in (optional):** the subscription starts as `PENDING` and CHOSEN texts "Reply YES to confirm". The reply comes back through Notify, and the subscription becomes `ACTIVE`. If the person has more than one pending subscription on that number, they're asked to reply with the keyword instead, such as `ROADS YES`.

### Subscription states

A subscription moves through these states. `STOP` is an unsubscribe like any other. A suppression, such as a hard bounce, doesn't change the state; it only keeps the address out of `get_recipients` until the suppression is lifted.

```mermaid
stateDiagram-v2
    [*] --> PENDING: subscribe (topic requires confirmation)
    [*] --> ACTIVE: subscribe (no confirmation needed)
    PENDING --> ACTIVE: Person confirms (link or SMS YES)
    PENDING --> EXPIRED: Not confirmed in time
    ACTIVE --> UNSUBSCRIBED: Link, keyword, STOP, manage page or the LOB app
    PENDING --> UNSUBSCRIBED: STOP
    UNSUBSCRIBED --> ACTIVE: START or the STOP page (only what STOP ended)
    UNSUBSCRIBED --> PENDING: Subscribes again (confirmation required)
    UNSUBSCRIBED --> ACTIVE: Subscribes again (no confirmation needed)
    EXPIRED --> PENDING: Subscribes again
```

## Ways to opt out

A subscriber can stop messages in several ways. Only a plain **STOP** applies to everything; every other way applies to **one topic**.

| Action | Channel | Scope | Handled by |
|---|---|---|---|
| Reply `STOP` | SMS | Every SMS topic of that number, across all tenants | CHOSEN: unsubscribes them all and replies with a link to restore chosen alerts |
| Reply a topic keyword, e.g. `ROADS OFF` | SMS | That topic only | CHOSEN |
| Tap the short link in the text | SMS | That topic only | CHOSEN (hosted page) |
| Click the unsubscribe link, or the mail client's one-click unsubscribe | Email | That topic only | CHOSEN (hosted page or one-click endpoint) |
| Use the "manage subscriptions" page | Email or SMS | Any of the person's topics, chosen by them | CHOSEN (hosted page) |
| Reply `START` | SMS | Undoes `STOP`: the subscriptions it ended resume as they were | CHOSEN |
| Open the link in the STOP reply | SMS | Undoes `STOP` for the alerts the person picks; the rest stay unsubscribed | CHOSEN (hosted page) |

Notes:
- Carriers require `STOP` to stop everything from a number, so it can't apply to one topic. Opt-outs are **self-managed** in AWS: AWS doesn't block the number or reply, and routes `STOP` and `HELP` to Notify like any other text. CHOSEN unsubscribes the number and sends the replies through Notify.
- `STOP` unsubscribes, and CHOSEN remembers which subscriptions it ended. That's what lets `START` restore exactly those. Anything the person subscribes to afterwards is a fresh opt-in and works as usual.
- CHOSEN doesn't know which topics are sent from which number, so `STOP` ends the number's SMS subscriptions with every tenant, even topics sent from a different number.
- CHOSEN's STOP reply confirms the opt-out and links to a page where the person can pick alerts to restore. Picking is a fresh opt-in; the rest stay unsubscribed. Doing nothing leaves the person fully opted out. Whether carriers allow the link is still to be confirmed with the CTA.
- Senders that send through Notify without asking CHOSEN for recipients don't see the opt-out, so on a self-managed number they would keep texting someone who said `STOP`.
- Topic keywords are unique across CHOSEN. They can't be one of CHOSEN's system keywords (`STOP`, `START`, `HELP`, `INFO`, `YES`) or a word carriers reserve, in English or French, such as `END`, `CANCEL`, `QUIT`, `UNSUBSCRIBE`, `ARRET` or `AIDE`.
- CHOSEN hosts the unsubscribe and manage pages. A tenant can instead have them redirect to its own page after the change is made, one URL for all of its topics.
- Notify owns the phone numbers and receives every inbound text from the provider. It forwards them to CHOSEN as webhooks, and CHOSEN never connects to an SMS provider directly.

```mermaid
flowchart LR
    subgraph SMS["SMS replies"]
        stop["Reply STOP"]
        kw["Reply topic keyword<br/>e.g. ROADS OFF"]
        start["Reply START"]
    end

    subgraph Links["Links hosted by CHOSEN"]
        smslink["Short link in the SMS"]
        emaillink["Unsubscribe link in the email"]
        oneclick["One-click unsubscribe<br/>from the mail client"]
        manage["Manage subscriptions page"]
    end

    provider["SMS provider<br/>passes every text on,<br/>STOP included"]
    notify["Notify<br/>receives the inbound SMS<br/>and sends an sms.inbound webhook"]
    chosen(["CHOSEN"])

    stop --> provider
    kw --> provider
    start --> provider
    provider --> notify --> chosen

    smslink --> chosen
    emaillink --> chosen
    oneclick --> chosen
    manage --> chosen

    chosen -->|STOP| allOff["Unsubscribe the phone number<br/>from every SMS topic,<br/>for every tenant"]
    chosen -->|"Keyword or link"| oneOff["Unsubscribe from<br/>that topic only"]
    chosen -->|START| resume["Restore the subscriptions<br/>that STOP ended"]
```

## Email unsubscribe

Every email sent to subscribers carries a way out. The service supports two ways, so it works whatever Notify can put into a template:

- **Link for each recipient (preferred):** `get_recipients` returns a signed `unsubscribeUrl` with each recipient. Notify puts it in the email body and in the `List-Unsubscribe` headers, so the person unsubscribes in one click.
- **Link for each topic (fallback):** a fixed "manage subscriptions" link in the template. The person enters their email address and gets a sign-in link to manage their subscriptions. It takes two steps, but Notify only needs fixed text.

Either way, the person is unsubscribed from **that topic only**, and the next `get_recipients` call leaves them out.

```mermaid
sequenceDiagram
    autonumber
    actor Citizen
    participant LOB as Line-of-business app
    participant Notify
    participant CHOSEN

    LOB->>Notify: Trigger event (event type + payload)
    Notify->>CHOSEN: get_recipients(topic, filters, channel = email)
    CHOSEN-->>Notify: Active recipients, opted-out excluded, each with an unsubscribeUrl

    alt Link for each recipient (preferred)
        Notify->>Citizen: Email with unsubscribeUrl in the body and List-Unsubscribe headers
        Citizen->>CHOSEN: Click link, or mail client sends a one-click POST
        CHOSEN->>CHOSEN: Validate the signed token, mark the subscription UNSUBSCRIBED, record the audit event
        CHOSEN-->>Citizen: Confirmation page, or redirect to the tenant's own page
    else Link for each topic (fallback)
        Notify->>Citizen: Email with a fixed "manage subscriptions" link for the topic
        Citizen->>CHOSEN: Open the manage page and enter an email address
        CHOSEN->>Notify: Send a sign-in link to that address
        Notify->>Citizen: Email with the sign-in link
        Citizen->>CHOSEN: Click the sign-in link and unsubscribe from the topic
        CHOSEN->>CHOSEN: Mark the subscription UNSUBSCRIBED and record the audit event
    end

    Note over Notify,CHOSEN: On the next send, get_recipients no longer returns this person for this topic
```

## SMS unsubscribe

A person can stop texts in three ways. The first two stop **one topic**; `STOP` stops **everything**.

- **Reply the topic keyword with `OFF`**, such as `ROADS OFF`. CHOSEN unsubscribes them from that topic and replies to confirm.
- **Tap the unsubscribe link** in the text. `get_recipients` returns a signed `unsubscribeUrl` for SMS recipients too, and it opens CHOSEN's hosted page.
- **Reply `STOP`.** CHOSEN unsubscribes the number from every SMS topic, for every tenant, and replies with a link to restore some alerts. It remembers which subscriptions it ended, so `START` brings them all back.

If the person was replying to a message Notify sent, Notify works out which one from AWS's `previousPublishedMessageId` and tells CHOSEN the tenant and event. CHOSEN uses that to match a plain `YES` and to show that topic first on the STOP page. It never narrows `STOP`.

```mermaid
sequenceDiagram
    autonumber
    actor Citizen
    participant Provider as SMS provider
    participant Notify
    participant CHOSEN

    Notify->>CHOSEN: get_recipients(topic, filters, SMS, sender number)
    CHOSEN-->>Notify: Active recipients, opted-out excluded, each with an unsubscribeUrl
    Notify->>Provider: Send from the sender number
    Provider->>Citizen: The notification, e.g. "Reply ROADS OFF to stop road closure alerts"

    alt Topic keyword (one topic)
        Citizen->>Provider: ROADS OFF
        Provider->>Notify: Inbound text
        Notify->>CHOSEN: sms.inbound webhook
        CHOSEN->>CHOSEN: Mark the subscription UNSUBSCRIBED, record OPT_OUT
        CHOSEN->>Notify: Send the reply "You won't get road closure alerts any more"
        Notify->>Provider: Send
        Provider->>Citizen: The reply
    else Link in the text (one topic)
        Citizen->>CHOSEN: Open the link, then press Unsubscribe on the hosted page
        CHOSEN->>CHOSEN: Validate the signed token, mark the subscription UNSUBSCRIBED, record OPT_OUT
        CHOSEN-->>Citizen: Confirmation page, or redirect to the tenant's own page
    else STOP (everything)
        Citizen->>Provider: STOP
        Provider->>Notify: Inbound text, with the ID of the message it answers
        Notify->>Notify: Find the tenant and event of that message
        Notify->>CHOSEN: sms.inbound webhook, with what it found
        CHOSEN->>CHOSEN: Unsubscribe the number from every SMS topic, for every tenant, and remember which
        CHOSEN->>Notify: Send the STOP reply, with a link to restore some alerts
        Notify->>Provider: Send
        Provider->>Citizen: "You've been unsubscribed from all alerts. To get some back: <link>"
        opt The person opens the link
            Citizen->>CHOSEN: Pick the alerts to restore
            CHOSEN->>CHOSEN: Make those ACTIVE again and record the opt-in. The rest stay unsubscribed
        end
    end

    Note over Notify,CHOSEN: On the next send, get_recipients leaves this person out: for that topic, or for every topic after STOP

    opt Later, the person replies START
        Citizen->>Provider: START
        Provider->>Notify: Inbound text
        Notify->>CHOSEN: sms.inbound webhook
        CHOSEN->>CHOSEN: Restore the subscriptions STOP ended, as they were
        CHOSEN->>Notify: Send the START reply
    end
```

## Integration and authentication

**Kong (the API gateway) is the only way to CHOSEN's backend**, for services, for CHOSEN's own UI and for the public pages behind links. Services call it **with OAuth2 client credentials**. A tenant creates its credentials inside CHOSEN: CHOSEN asks the API Services Portal (APS) to issue them, and links them to the tenant as they're issued. The service exchanges its client ID and secret for a short-lived token, and sends the token with each call. Kong checks the token and applies rate limits, then CHOSEN checks it again and looks up which tenant the client belongs to. Only the public links skip credentials, because the token in the link is the permission.

| Caller | Route | How it authenticates | What it can do |
|---|---|---|---|
| **Tenant app** (a line-of-business service) | Kong | A token from its tenant's client credentials | Manage its own topics, subscribers and suppressions. Every call is limited to that tenant's data. |
| **Notify**: recipient queries | Kong | A token from **Notify's own client credentials**, which belong to no tenant | Query recipients for any tenant, naming the tenant in each request. |
| **Notify**: inbound SMS and delivery webhooks | Kong | The same Notify token, **plus** an HMAC signature on the body | Report STOP/START, keyword replies, bounces and complaints. The signature proves the body wasn't altered. |
| **CHOSEN → Notify** (confirmations, keyword replies, sign-in links) | Notify's Kong route | CHOSEN's own Notify credential | Send messages on behalf of a tenant, with that tenant's templates, sender and usage limits. |
| **The public** (links in emails and texts, mail clients' one-click unsubscribe) | Kong's public route, rate-limited per IP address. The pages themselves come from CHOSEN's web hostname. | Nothing extra: the signed token in the link | Confirm, unsubscribe or manage that person's own subscriptions. |
| **Tenant staff** (CHOSEN's UI) | Kong | IDIR sign-in, plus a CHOSEN role for the tenant in CSTAR | Manage the tenant's topics and settings, and its client credentials. |
| **CHOSEN operators** | Kong | IDIR sign-in, plus the `CHOSEN_ADMIN` role | Set up tenants, and issue Notify's credentials. |

### Getting client credentials

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Tenant admin
    participant UI as CHOSEN UI
    participant CHOSEN
    participant APS as API Services Portal
    participant SSO as BC Gov SSO
    participant App as Tenant app
    participant Kong

    Admin->>UI: Create credentials (with a label)
    UI->>CHOSEN: POST /credentials (signed in, tenant selected)
    CHOSEN->>APS: Issue a consumer for CHOSEN's gateway
    APS-->>CHOSEN: Client ID and secret
    CHOSEN->>CHOSEN: Link the client ID to the tenant (the secret is never stored)
    CHOSEN-->>UI: Client ID, secret and token URL
    UI-->>Admin: Show the secret once

    Note over Admin,App: The admin puts the client ID and secret in the app's configuration

    App->>SSO: Request a token (client ID and secret)
    SSO-->>App: Short-lived access token
    App->>Kong: Call the CHOSEN API with the token
    Kong->>Kong: Check the token, apply rate limits
    Kong->>CHOSEN: Forward the call
    CHOSEN->>CHOSEN: Check the token again, find the tenant from the client ID
```

- **The secret is shown once.** CHOSEN doesn't keep it. If it's lost, rotate the credentials to get a new secret; the client ID stays the same.
- **Revoking** takes effect in CHOSEN immediately: the client ID is no longer linked to the tenant, so its tokens are refused. The APS API can't delete the consumer yet, so it's also removed in the portal by hand.
- **A tenant can have several credentials**, for example one for each app or environment, each with its own label.
- **Notify's credentials** are issued the same way by a CHOSEN operator, but linked to the Notify role instead of a tenant.

### How it fits together

```mermaid
flowchart LR
    lob["Tenant app"]
    notify["Notify"]
    citizen["Citizen or mail client"]
    staff["Tenant staff or<br/>CHOSEN operator"]
    sso["BC Gov SSO"]

    subgraph Gateway["Kong (API gateway)"]
        kong["Checks the token<br/>Rate limits"]
    end

    chosen(["CHOSEN backend<br/>checks the token again<br/>finds the tenant, or Notify"])
    web["CHOSEN web pages<br/>(static files only)"]
    notifyApi["Notify API<br/>(Notify's Kong route)"]
    aps["API Services Portal"]

    lob -->|"Client credentials"| sso
    notify -->|"Client credentials"| sso
    staff -->|"IDIR sign-in"| sso
    staff -->|"Load the UI"| web
    citizen -->|"Open the link"| web
    lob -->|"Token"| kong
    notify -->|"Token<br/>+ HMAC on webhooks"| kong
    staff -->|"Token"| kong
    citizen -->|"Signed link token<br/>(public route, rate-limited)"| kong
    kong --> chosen

    chosen -->|"Issue credentials"| aps
    chosen -->|"CHOSEN's Notify credential"| notifyApi
```

Notes:
- **Why client credentials, not API keys:** CHOSEN holds citizens' contact details. A leaked API key works until someone notices, while a stolen token expires within minutes. The secret itself goes only to SSO, never with each request. Notify uses API keys so that GC Notify users can keep theirs; CHOSEN has no such users.
- **Nothing reaches the backend except through Kong.** The web pages are static files; the browser calls the API at the gateway's URL. The backend has no route of its own, and OpenShift's network policy admits only Kong.
- **CHOSEN checks every token itself**, not just Kong. So a client that's been revoked, or a request that somehow avoids Kong, is still refused.
- **Calls go through Kong, even from Notify.** Notify and CHOSEN run in different OpenShift namespaces. Calling CHOSEN directly would need cross-namespace network rules and would bypass Kong's rate limits and logs. Recipients come back up to 1,000 at a time, so even a large send needs only a few gateway calls.
- **Notify calls the REST API directly.** The MCP tools are for other services and AI agents that discover tools at runtime. They sit behind Kong and use the same credentials.

**Messages CHOSEN sends are sent on behalf of the tenant.** Confirmations, keyword replies and sign-in links use the tenant's own Notify templates, sender and usage limits, so citizens see the service they subscribed to, and each tenant's usage stays accurate. This needs a trusted "send on behalf of" capability in Notify, which only CHOSEN's Notify credential may use.

Still to decide:
- **Whether the API Services Portal will add an API to delete consumers.** Until then, revoking credentials in CHOSEN is immediate, but the consumer has to be removed in the portal by hand. Issuing, token claims and rotation were confirmed against CHOSEN's dev environment on 2026-11-26; see [api-gateway/README.md](api-gateway/README.md#client-credentials-check-2026-11-26).

## Design

- [Data model (draft)](docs/data-model.md)
- API: the backend's generated documentation (`/api/docs`) is the contract for every route that's built, and [the draft specification (OpenAPI 3.1)](docs/openapi.yaml) describes the rest until they are.
