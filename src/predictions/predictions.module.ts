import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ModelServiceConfig } from '../config/configuration';
import { Prediction } from './entities/prediction.entity';
import { ModelServiceClient } from './model-service.client';
import { PredictionsService } from './predictions.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        baseURL: config.getOrThrow<ModelServiceConfig>('modelService').url,
        // El primer ajuste de un día puede tardar varios segundos.
        timeout: 60000,
      }),
    }),
    TypeOrmModule.forFeature([Prediction]),
  ],
  providers: [ModelServiceClient, PredictionsService],
  exports: [PredictionsService],
})
export class PredictionsModule {}
