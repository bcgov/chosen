import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common'
import {
  ApiBody,
  ApiCreatedResponse,
  ApiExtension,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger'
import type { Response } from 'express'
import { clientActor, TenantClientRoutes } from '../api-clients/decorators/caller.decorator'
import { CurrentTenant } from '../api-clients/decorators/current-tenant.decorator'
import type { ServiceRequest } from '../api-clients/guards/service-client.guard'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { SubscriptionPresenter } from './subscription-presenter'
import { SubscriptionsService } from './subscriptions.service'
import { CreateSubscriptionDto } from './schemas/create-subscription.dto'
import { PaginatedSubscriptionResponse } from './schemas/paginated-subscription-response'
import { SubscriptionListQueryDto } from './schemas/subscription-list-query.dto'
import { SubscriptionResponseDto } from './schemas/subscription-response.dto'
import { UnsubscribeRequestDto } from './schemas/unsubscribe-request.dto'
import { UpdateSubscriptionDto } from './schemas/update-subscription.dto'

const TOPIC_KEY_PARAM = {
  name: 'topicKey',
  description: "The topic's `key`, as the tenant chose it when creating the topic.",
  example: 'road-closures',
}
const SUBSCRIPTION_ID_PARAM = {
  name: 'subscriptionId',
  description: "The subscription's ID, as returned when it was created.",
  format: 'uuid',
  example: '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31',
}
const DOES_NOT_FIT: [number, string] = [
  422,
  "The topic doesn't offer this channel, the topic is archived, or the filters don't fit the topic's filter fields.",
]

@ApiTags('Subscriptions')
@TenantClientRoutes()
@Controller({ version: '1' })
export class SubscriptionsController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly present: SubscriptionPresenter,
  ) {}

  @Get('topics/:topicKey/subscriptions')
  @ApiOperation({
    operationId: 'listSubscriptions',
    summary: "List a topic's subscriptions",
    description: 'In a stable order; page through with `cursor`.',
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiOkResponse({ description: 'A page of subscriptions.', type: PaginatedSubscriptionResponse })
  @ApiProblemResponses(400, 404)
  async list(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Query() query: SubscriptionListQueryDto,
  ): Promise<PaginatedSubscriptionResponse> {
    const page = await this.subscriptions.list(tenant, key, query)
    return {
      items: page.items.map((s) => this.present.subscription(s)),
      nextCursor: page.nextCursor,
    }
  }

  @Post('topics/:topicKey/subscriptions')
  @ApiOperation({
    operationId: 'subscribe',
    summary: 'Subscribe an address to a topic',
    description: [
      'Finds or creates the contact for the address, then the subscription.',
      '',
      "- If the topic requires confirmation (double opt-in), the subscription is `PENDING` and CHOSEN asks the person to confirm. Otherwise it's `ACTIVE` straight away.",
      '- If the address already has an `ACTIVE` or `PENDING` subscription to the topic, nothing changes and the existing subscription is returned with `200`. Use `updateSubscription` to change filters.',
      '- If the subscription was `UNSUBSCRIBED` or `EXPIRED`, it is subscribed again with the new consent and filters, and `201` is returned.',
      "- A suppressed address can still subscribe; `suppressed` is `true` in the response and it won't be returned as a recipient until the suppression is lifted.",
      "- A number that texted `STOP` isn't suppressed: its subscriptions were unsubscribed. A new subscription is a fresh opt-in and works as usual.",
      '',
      "Not yet built: CHOSEN doesn't send the confirmation or welcome message yet. A subscription to a topic that requires confirmation stays `PENDING`.",
    ].join('\n'),
  })
  @ApiExtension('x-mcp-tool', 'subscribe')
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiOkResponse({
    description: 'Already subscribed; nothing changed.',
    type: SubscriptionResponseDto,
  })
  @ApiCreatedResponse({
    description: 'Subscribed, or subscribed again.',
    type: SubscriptionResponseDto,
  })
  @ApiProblemResponses(400, 404, DOES_NOT_FIT)
  async subscribe(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Body() body: CreateSubscriptionDto,
    @Req() request: ServiceRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SubscriptionResponseDto> {
    const result = await this.subscriptions.subscribe(tenant, key, body, clientActor(request))
    response.status(result.created ? HttpStatus.CREATED : HttpStatus.OK)
    return this.present.subscription(result.subscription)
  }

  @Get('subscriptions/:subscriptionId')
  @ApiOperation({ operationId: 'getSubscription', summary: 'Get a subscription' })
  @ApiParam(SUBSCRIPTION_ID_PARAM)
  @ApiOkResponse({ description: 'The subscription.', type: SubscriptionResponseDto })
  @ApiProblemResponses(404)
  async get(
    @CurrentTenant() tenant: Tenant,
    @Param('subscriptionId', ParseUUIDPipe) id: string,
  ): Promise<SubscriptionResponseDto> {
    return this.present.subscription(await this.subscriptions.get(tenant, id))
  }

  @Patch('subscriptions/:subscriptionId')
  @ApiOperation({
    operationId: 'updateSubscription',
    summary: "Change a subscription's filter values",
    description:
      'Replaces the filter values. A field left out of `filters` keeps its values; a field set to an empty array matches anything. Recorded as a `FILTERS_CHANGED` consent event. Only `PENDING` and `ACTIVE` subscriptions can be changed.',
  })
  @ApiExtension('x-mcp-tool', 'update_subscription_filters')
  @ApiParam(SUBSCRIPTION_ID_PARAM)
  @ApiOkResponse({ description: 'The updated subscription.', type: SubscriptionResponseDto })
  @ApiProblemResponses(
    400,
    404,
    [409, 'The subscription is unsubscribed or expired.'],
    [422, "The filters don't fit the topic's filter fields."],
  )
  async update(
    @CurrentTenant() tenant: Tenant,
    @Param('subscriptionId', ParseUUIDPipe) id: string,
    @Body() body: UpdateSubscriptionDto,
    @Req() request: ServiceRequest,
  ): Promise<SubscriptionResponseDto> {
    return this.present.subscription(
      await this.subscriptions.updateFilters(tenant, id, body, clientActor(request)),
    )
  }

  @Post('subscriptions/:subscriptionId/unsubscribe')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'unsubscribe',
    summary: 'Unsubscribe from the topic',
    description:
      'Sets the subscription to `UNSUBSCRIBED` and cancels its unsubscribe links. Unsubscribing a subscription that is already unsubscribed, or expired, returns it unchanged.',
  })
  @ApiExtension('x-mcp-tool', 'unsubscribe')
  @ApiParam(SUBSCRIPTION_ID_PARAM)
  @ApiBody({ type: UnsubscribeRequestDto, required: false })
  @ApiOkResponse({
    description: 'The subscription, now unsubscribed.',
    type: SubscriptionResponseDto,
  })
  @ApiProblemResponses(400, 404)
  async unsubscribe(
    @CurrentTenant() tenant: Tenant,
    @Param('subscriptionId', ParseUUIDPipe) id: string,
    @Body() body: UnsubscribeRequestDto,
    @Req() request: ServiceRequest,
  ): Promise<SubscriptionResponseDto> {
    return this.present.subscription(
      await this.subscriptions.unsubscribe(tenant, id, body ?? {}, clientActor(request)),
    )
  }
}
