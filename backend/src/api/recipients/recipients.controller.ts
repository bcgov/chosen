import { Body, Controller, HttpCode, Logger, Post, Res, UseGuards } from '@nestjs/common'
import { ApiExtension, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { once } from 'node:events'
import { NotifyClientGuard } from '../api-clients/guards/service-client.guard'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import type { RecipientPlan } from './recipients.service'
import { RecipientsService } from './recipients.service'
import { RecipientListResponseDto } from './schemas/recipient-list-response.dto'
import { RecipientQueryDto } from './schemas/recipient-query.dto'

const DESCRIPTION = `Called by Notify when it sends to a topic. When Notify is sending for one of the tenant's events, \`topicKey\` is the event's short name: a topic for an event takes the event's short name as its key. Returns every contact that:

1. has an \`ACTIVE\` subscription to the topic on \`channel\`;
2. for every filter field where the subscriber chose values, chose at least one of the values in \`filters\`; and
3. isn't suppressed.

A filter field left out of \`filters\` doesn't restrict anything. A field sent with an empty list matches only subscribers who chose no values for it. A suspended tenant's topics have no recipients.

**Every recipient, in one response.** A topic can have hundreds of thousands of subscribers, so the response is streamed: CHOSEN writes each recipient as it reads it, from one consistent snapshot of the data, in a stable order. Read it as a stream rather than waiting for the whole body. If CHOSEN fails partway, the connection is cut and the JSON is left unfinished, so a partial list can never parse as a complete one; check that \`items\` has \`count\` entries. An error found before the first recipient, such as an unknown topic, is an ordinary error response.

**Unsubscribe links.** Each recipient has two links with the same signed token. Put \`unsubscribeUrl\` in the message body: it opens CHOSEN's page, and the person must press a button there, so a mail scanner that opens links (such as Microsoft Safe Links) can't unsubscribe anyone. Put \`oneClickUnsubscribeUrl\` only in the email's headers, never in the body: \`List-Unsubscribe: <oneClickUnsubscribeUrl>\` with \`List-Unsubscribe-Post: List-Unsubscribe=One-Click\`, both covered by the DKIM signature (RFC 8058). It acts only on that \`POST\`; opening it changes nothing.`

@ApiTags('Recipients')
@ApiSecurity('notifyAuth')
@UseGuards(NotifyClientGuard)
@Controller({ path: 'recipients', version: '1' })
export class RecipientsController {
  private readonly logger = new Logger(RecipientsController.name)

  constructor(private readonly recipients: RecipientsService) {}

  @Post('query')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'queryRecipients',
    summary: 'Get the recipients for a send',
    description: DESCRIPTION,
  })
  @ApiExtension('x-mcp-tool', 'get_recipients')
  @ApiOkResponse({ description: 'Every recipient, streamed.', type: RecipientListResponseDto })
  @ApiProblemResponses(
    400,
    401,
    [403, "The credentials aren't Notify's."],
    [404, 'CHOSEN has no tenant with that ID, or the tenant has no topic with that key.'],
    [
      422,
      "The topic doesn't offer this channel, the topic is archived, or a filter field isn't one of the topic's.",
    ],
  )
  async query(@Body() body: RecipientQueryDto, @Res() response: Response): Promise<void> {
    // Every check happens here, before the first byte, so a refusal is an ordinary error.
    const plan = await this.recipients.prepare(body)
    response.status(200).type('application/json')
    try {
      await this.stream(plan, response)
    } catch (error) {
      // The status has been sent, so the only signal left is to cut the connection, which
      // leaves the JSON unfinished and so unusable as a complete list.
      this.logger.error(`Recipient stream failed: ${(error as Error).message}`)
      response.destroy()
    }
  }

  private async stream(plan: RecipientPlan, response: Response): Promise<void> {
    let count = 0
    await write(response, `{"manageUrl":${JSON.stringify(plan.manageUrl)},"items":[`)
    for await (const batch of this.recipients.recipients(plan)) {
      // The caller went away: stop reading, which releases the database connection.
      if (response.destroyed) return
      const items = batch.map((recipient) => JSON.stringify(recipient)).join(',')
      await write(response, (count > 0 ? ',' : '') + items)
      count += batch.length
    }
    response.end(`],"count":${count}}`)
  }
}

/** Writes, waiting for the socket to drain when it's full, so memory stays flat. */
async function write(response: Response, chunk: string): Promise<void> {
  if (!response.write(chunk)) await once(response, 'drain')
}
