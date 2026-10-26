import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { apiFootballConfig, appConfig, databaseConfig } from './configuration';
import { validateEnv } from './env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      load: [appConfig, databaseConfig, apiFootballConfig],
      validate: validateEnv,
    }),
  ],
})
export class AppConfigModule {}
