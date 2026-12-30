import 'reflect-metadata'
// Load local defaults in the watched process on every development restart.
if (process.env.npm_lifecycle_event === 'dev' && process.env.NODE_ENV !== 'production') {
  process.loadEnvFile('dev.env')
}

import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.setGlobalPrefix('api/v1')
  await app.listen(Number(process.env.PORT ?? 3001), process.env.HOST ?? '127.0.0.1')
}

void bootstrap()
