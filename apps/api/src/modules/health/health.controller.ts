import { Controller, Get, ServiceUnavailableException } from '@nestjs/common'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'

@Controller('health')
export class HealthController {
  @Get()
  getHealth() {
    return { status: 'ok' }
  }

  @Get('db')
  async checkDatabase() {
    if (!process.env.PGHOST) throw new ServiceUnavailableException()
    const client = new Client({
      connectionTimeoutMillis: 3000,
      statement_timeout: 3000,
      password: process.env.PGPASSWORD_FILE
        ? () => readFileSync(process.env.PGPASSWORD_FILE!, 'utf8').trim()
        : process.env.PGPASSWORD,
    })
    try {
      await client.connect()
      await client.query('SELECT 1 FROM "zz-city" LIMIT 1')
      return { status: 'ok' }
    } catch {
      throw new ServiceUnavailableException()
    } finally {
      await client.end().catch(() => undefined)
    }
  }
}
