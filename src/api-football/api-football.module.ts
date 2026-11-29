import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiFootballConfig } from '../config/configuration';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiFootballService } from './api-football.service';
import { ApiRawResponse } from './entities/api-raw-response.entity';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const { url, key } =
          config.getOrThrow<ApiFootballConfig>('apiFootball');
        return {
          baseURL: url,
          // /fixtures?ids= con 20 partidos pesa ~800 KB.
          timeout: 30000,
          headers: { 'x-apisports-key': key },
        };
      },
    }),
    TypeOrmModule.forFeature([ApiRawResponse]),
  ],
  providers: [ApiFootballService],
  exports: [ApiFootballService],
})
export class ApiFootballModule {}
