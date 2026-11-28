import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  apiFootballConfig,
  appConfig,
  databaseConfig,
  modelServiceConfig,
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
      ],
      validate: validateEnv,
    }),
  ],
})
export class AppConfigModule {}
