import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiFootballConfig } from '../config/configuration';
import { ApiFootballService } from './api-football.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const { url, key } =
          config.getOrThrow<ApiFootballConfig>('apiFootball');
        return {
          baseURL: url,
          timeout: 10000,
          headers: { 'x-apisports-key': key },
        };
      },
    }),
  ],
  providers: [ApiFootballService],
  exports: [ApiFootballService],
})
export class ApiFootballModule {}
