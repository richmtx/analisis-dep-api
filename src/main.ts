import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfig } from './config/configuration';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const { port, corsOrigin } = app
    .get(ConfigService)
    .getOrThrow<AppConfig>('app');

  app.setGlobalPrefix('api');
  app.enableCors({ origin: corsOrigin });

  await app.listen(port);
  Logger.log(`API en http://localhost:${port}/api`, 'Bootstrap');
}
void bootstrap();
