import type { INestApplication } from '@nestjs/common'
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Post,
} from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import { IsInt, IsString, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'
import request from 'supertest'
import { createValidationPipe } from '../validation/validation.pipe'
import { ProblemFilter } from './problem.filter'

class ChannelBody {
  @IsString()
  smsKeyword!: string
}

class TopicBody {
  @IsInt()
  limit!: number

  @ValidateNested({ each: true })
  @Type(() => ChannelBody)
  channels!: ChannelBody[]
}

@Controller('things')
class ThingsController {
  @Get('missing')
  missing() {
    throw new NotFoundException('No thing has the ID 42.')
  }

  @Get('conflict')
  conflict() {
    throw new ConflictException({ detail: 'Already taken.' })
  }

  @Get('bad')
  bad() {
    throw new BadRequestException({ detail: 'Bad.', errors: [{ field: 'x', message: 'nope' }] })
  }

  @Get('bug')
  bug() {
    throw new Error('connection string with a password in it')
  }

  @Post()
  create(@Body() body: TopicBody) {
    return body
  }
}

describe('ProblemFilter, with the validation pipe', () => {
  let app: INestApplication

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController],
      providers: [
        { provide: APP_FILTER, useClass: ProblemFilter },
        { provide: APP_PIPE, useFactory: createValidationPipe },
      ],
    }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  it('writes an HttpException as problem details, with its message as the detail', async () => {
    const response = await request(app.getHttpServer()).get('/things/missing?x=1').expect(404)
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/)
    expect(response.body).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'No thing has the ID 42.',
      instance: '/things/missing',
    })
  })

  it('keeps the detail and field errors a service throws', async () => {
    const conflict = await request(app.getHttpServer()).get('/things/conflict').expect(409)
    expect(conflict.body).toMatchObject({ title: 'Conflict', detail: 'Already taken.' })
    expect(conflict.body.errors).toBeUndefined()

    const bad = await request(app.getHttpServer()).get('/things/bad').expect(400)
    expect(bad.body.errors).toEqual([{ field: 'x', message: 'nope' }])
  })

  it('answers an unexpected error with a bare 500 that reveals nothing', async () => {
    const response = await request(app.getHttpServer()).get('/things/bug').expect(500)
    expect(response.body).toEqual({
      type: 'about:blank',
      title: 'Internal Server Error',
      status: 500,
      detail: 'Something went wrong on our side.',
      instance: '/things/bug',
    })
  })

  it('names each invalid field by its path, including array items', async () => {
    const response = await request(app.getHttpServer())
      .post('/things')
      .send({ limit: 'many', channels: [{ smsKeyword: 'ROADS' }, { smsKeyword: 5 }] })
      .expect(400)
    expect(response.body.detail).toBe("The request isn't valid.")
    expect(response.body.errors).toEqual([
      { field: 'limit', message: 'limit must be an integer number' },
      { field: 'channels[1].smsKeyword', message: 'smsKeyword must be a string' },
    ])
  })

  it("refuses fields the DTO doesn't declare, rather than ignoring them", async () => {
    const response = await request(app.getHttpServer())
      .post('/things')
      .send({ limit: 1, channels: [], tenantId: 'someone-else' })
      .expect(400)
    expect(response.body.errors).toEqual([
      { field: 'tenantId', message: 'property tenantId should not exist' },
    ])
  })
})
