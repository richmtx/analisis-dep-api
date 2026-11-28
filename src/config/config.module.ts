import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  apiFootballConfig,
  appConfig,
  databaseConfig,
  modelServiceConfig,
  oddsApiConfig,
  syncConfig,
} from './configuration';
import { validateEnv } from './env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      load: [
        appConfig,
        databaseConfig,
        apiFootballConfig,
        modelServiceConfig,
        syncConfig,
        oddsApiConfig,
      ],
      validate: validateEnv,
    }),
  ],
})
export class AppConfigModule {}
