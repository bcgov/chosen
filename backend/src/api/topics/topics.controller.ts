import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common'
import {
  ApiBody,
  ApiCreatedResponse,
  ApiExtension,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger'
import { clientActor, TenantClientRoutes } from '../api-clients/decorators/caller.decorator'
import { CurrentTenant } from '../api-clients/decorators/current-tenant.decorator'
import type { ServiceRequest } from '../api-clients/guards/service-client.guard'
import { Channel } from '../../common/channel.enum'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import { validateDto } from '../../common/validation/validate-dto'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { TopicStatus } from './topic-status.enum'
import { TopicsService } from './topics.service'
import { CreateTopicDto } from './schemas/create-topic.dto'
import { EmailChannelSettingsDto } from './schemas/email-channel-settings.dto'
import { EmailChannelDto } from './schemas/email-channel.dto'
import { CreateFilterFieldDto } from './schemas/create-filter-field.dto'
import { PaginatedTopicResponse } from './schemas/paginated-topic-response'
import { SmsChannelSettingsDto } from './schemas/sms-channel-settings.dto'
import { SmsChannelDto } from './schemas/sms-channel.dto'
import { TopicListQueryDto } from './schemas/topic-list-query.dto'
import { TopicResponseDto } from './schemas/topic-response.dto'
import { UpdateFilterFieldDto } from './schemas/update-filter-field.dto'
import { UpdateTopicDto } from './schemas/update-topic.dto'

const TOPIC_KEY_PARAM = {
  name: 'topicKey',
  description:
    "The topic's `key`, as the tenant chose it when creating the topic. For a topic sent for a Notify event, the event's short name.",
  example: 'road-closures',
}
const CHANNEL_PARAM = {
  name: 'channel',
  description: 'The channel to add, replace or remove.',
  enum: Channel,
  enumName: 'Channel',
  example: Channel.SMS,
}
const FIELD_PARAM = {
  name: 'fieldName',
  description: "The filter field's `name`.",
  example: 'region',
}

const KEYWORD_TAKEN: [number, string] = [409, 'The `smsKeyword` is already taken.']

@ApiTags('Topics')
@ApiExtraModels(EmailChannelDto, SmsChannelDto, EmailChannelSettingsDto, SmsChannelSettingsDto)
@TenantClientRoutes()
@Controller({ path: 'topics', version: '1' })
export class TopicsController {
  constructor(private readonly topics: TopicsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listTopics',
    summary: "List the tenant's topics",
    description: 'In key order.',
  })
  @ApiExtension('x-mcp-tool', 'list_topics')
  @ApiQuery({
    name: 'status',
    required: false,
    enum: TopicStatus,
    enumName: 'TopicStatus',
    description: 'Only topics with this status. Leave it out for all.',
  })
  @ApiOkResponse({ description: 'A page of topics.', type: PaginatedTopicResponse })
  @ApiProblemResponses(400)
  async list(
    @CurrentTenant() tenant: Tenant,
    @Query() query: TopicListQueryDto,
  ): Promise<PaginatedTopicResponse> {
    const page = await this.topics.list(tenant, query.limit, query.cursor, query.status)
    return {
      items: page.items.map((topic) => TopicResponseDto.from(topic)),
      nextCursor: page.nextCursor,
    }
  }

  @Post()
  @ApiOperation({
    operationId: 'createTopic',
    summary: 'Create a topic',
    description:
      "Creates a topic with its channels and filter fields. The topic belongs to the caller's tenant, which CHOSEN takes from the credential; the body has no tenant, and a body with a field the schema doesn't list, such as `tenantId`, is refused with `400`. An SMS channel needs an `smsKeyword`, which must be unique across CHOSEN and must not be a system keyword (`STOP`, `START`, `HELP`, `INFO`, `YES`) or a word carriers reserve. An email channel has no keyword.",
  })
  @ApiCreatedResponse({ description: 'The topic was created.', type: TopicResponseDto })
  @ApiProblemResponses(400, [
    409,
    "The `key` is already used by another of this tenant's topics, or an `smsKeyword` is already taken.",
  ])
  async create(
    @CurrentTenant() tenant: Tenant,
    @Body() body: CreateTopicDto,
    @Req() request: ServiceRequest,
  ): Promise<TopicResponseDto> {
    return TopicResponseDto.from(await this.topics.create(tenant, body, clientActor(request)))
  }

  @Get(':topicKey')
  @ApiOperation({ operationId: 'getTopic', summary: 'Get a topic' })
  @ApiExtension('x-mcp-tool', 'get_topic')
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiOkResponse({ description: 'The topic.', type: TopicResponseDto })
  @ApiProblemResponses(404)
  async get(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
  ): Promise<TopicResponseDto> {
    return TopicResponseDto.from(await this.topics.get(tenant, key))
  }

  @Patch(':topicKey')
  @ApiOperation({
    operationId: 'updateTopic',
    summary: "Update a topic's settings",
    description:
      'Changes top-level settings. Channels and filter fields have their own endpoints. Setting `status` to `ARCHIVED` stops the topic being offered and returned by recipient queries; its subscriptions and history are kept.',
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiOkResponse({ description: 'The updated topic.', type: TopicResponseDto })
  @ApiProblemResponses(400, 404)
  async update(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Body() body: UpdateTopicDto,
    @Req() request: ServiceRequest,
  ): Promise<TopicResponseDto> {
    return TopicResponseDto.from(await this.topics.update(tenant, key, body, clientActor(request)))
  }

  @Put(':topicKey/channels/:channel')
  @ApiOperation({
    operationId: 'putTopicChannel',
    summary: 'Add or replace a channel on a topic',
    description:
      "The body is the settings for the channel in the path: an SMS channel needs an `smsKeyword`, and an email channel can't have one. Replaces all of the channel's settings.",
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiParam(CHANNEL_PARAM)
  @ApiBody({
    description:
      "Email settings for `EMAIL`, SMS settings for `SMS`. A body that doesn't match the path's channel is refused.",
    schema: {
      oneOf: [
        { $ref: getSchemaPath(EmailChannelSettingsDto) },
        { $ref: getSchemaPath(SmsChannelSettingsDto) },
      ],
    },
  })
  @ApiOkResponse({ description: 'The updated topic.', type: TopicResponseDto })
  @ApiProblemResponses(400, 404, KEYWORD_TAKEN)
  async putChannel(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Param('channel', new ParseEnumPipe(Channel)) channel: Channel,
    @Body() body: unknown,
    @Req() request: ServiceRequest,
  ): Promise<TopicResponseDto> {
    const settings =
      channel === Channel.EMAIL
        ? await validateDto(EmailChannelSettingsDto, body)
        : await validateDto(SmsChannelSettingsDto, body)
    return TopicResponseDto.from(
      await this.topics.putChannel(tenant, key, channel, settings, clientActor(request)),
    )
  }

  @Delete(':topicKey/channels/:channel')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteTopicChannel',
    summary: 'Stop offering a channel on a topic',
    description:
      "Refused while the topic has active or pending subscriptions on this channel, or if it's the topic's only channel.",
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiParam(CHANNEL_PARAM)
  @ApiNoContentResponse({ description: 'The channel was removed.' })
  @ApiProblemResponses(404, [
    409,
    "Subscriptions still use this channel, or it's the topic's only channel.",
  ])
  async deleteChannel(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Param('channel', new ParseEnumPipe(Channel)) channel: Channel,
    @Req() request: ServiceRequest,
  ): Promise<void> {
    await this.topics.deleteChannel(tenant, key, channel, clientActor(request))
  }

  @Post(':topicKey/filter-fields')
  @ApiOperation({
    operationId: 'addFilterField',
    summary: 'Add a filter field to a topic',
    description:
      "Existing subscriptions have no values for a new field, so they match any value of it. A new field can't be `required` while the topic has subscriptions.",
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiCreatedResponse({ description: 'The updated topic.', type: TopicResponseDto })
  @ApiProblemResponses(400, 404, [
    409,
    "A field with this name already exists, or it's `required` and the topic has subscriptions.",
  ])
  async addFilterField(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Body() body: CreateFilterFieldDto,
    @Req() request: ServiceRequest,
  ): Promise<TopicResponseDto> {
    return TopicResponseDto.from(
      await this.topics.addFilterField(tenant, key, body, clientActor(request)),
    )
  }

  @Patch(':topicKey/filter-fields/:fieldName')
  @ApiOperation({
    operationId: 'updateFilterField',
    summary: "Change a filter field's label or allowed values",
    description: 'Removing an allowed value that subscriptions still use is refused.',
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiParam(FIELD_PARAM)
  @ApiOkResponse({ description: 'The updated topic.', type: TopicResponseDto })
  @ApiProblemResponses(400, 404, [409, 'Subscriptions still use a value being removed.'])
  async updateFilterField(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Param('fieldName') name: string,
    @Body() body: UpdateFilterFieldDto,
    @Req() request: ServiceRequest,
  ): Promise<TopicResponseDto> {
    return TopicResponseDto.from(
      await this.topics.updateFilterField(tenant, key, name, body, clientActor(request)),
    )
  }

  @Delete(':topicKey/filter-fields/:fieldName')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteFilterField',
    summary: 'Remove a filter field',
    description: 'Refused while any subscription has values for the field.',
  })
  @ApiParam(TOPIC_KEY_PARAM)
  @ApiParam(FIELD_PARAM)
  @ApiNoContentResponse({ description: 'The field was removed.' })
  @ApiProblemResponses(404, [409, 'Subscriptions still have values for this field.'])
  async deleteFilterField(
    @CurrentTenant() tenant: Tenant,
    @Param('topicKey') key: string,
    @Param('fieldName') name: string,
    @Req() request: ServiceRequest,
  ): Promise<void> {
    await this.topics.deleteFilterField(tenant, key, name, clientActor(request))
  }
}
