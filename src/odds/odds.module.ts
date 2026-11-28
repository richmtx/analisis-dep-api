import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiRawResponse } from '../api-football/entities/api-raw-response.entity';
import { OddsApiConfig } from '../config/configuration';
import { OddsSnapshot } from './entities/odds-snapshot.entity';
import { OddsApiClient } from './odds-api.client';
import { OddsService } from './odds.service';

/** Cuotas actuales de The Odds API (odds_snapshots). */
@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        baseURL: config.getOrThrow<OddsApiConfig>('oddsApi').url,
        timeout: 20000,
      }),
    }),
    TypeOrmModule.forFeature([OddsSnapshot, ApiRawResponse]),
  ],
  providers: [OddsApiClient, OddsService],
  exports: [OddsService],
})
export class OddsModule {}
