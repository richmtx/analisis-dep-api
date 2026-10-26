import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiFootballService } from '../api-football/api-football.service';

export interface HealthReport {
  status: 'ok' | 'error';
  timestamp: string;
  database: { status: 'up' | 'down'; error?: string };
  apiFootball: {
    status: 'up' | 'down';
    requestsToday?: number;
    dailyLimit?: number;
    remaining?: number;
    plan?: string;
    error?: string;
  };
}

@Injectable()
export class HealthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly apiFootball: ApiFootballService,
  ) {}

  async check(): Promise<HealthReport> {
    const [database, apiFootball] = await Promise.all([
      this.checkDatabase(),
      this.checkApiFootball(),
    ]);
    const ok = database.status === 'up' && apiFootball.status === 'up';
    return {
      status: ok ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      database,
      apiFootball,
    };
  }

  private async checkDatabase(): Promise<HealthReport['database']> {
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'up' };
    } catch (err) {
      return { status: 'down', error: errorMessage(err) };
    }
  }

  private async checkApiFootball(): Promise<HealthReport['apiFootball']> {
    try {
      const { requests, subscription } = await this.apiFootball.getStatus();
      return {
        status: 'up',
        requestsToday: requests.current,
        dailyLimit: requests.limit_day,
        remaining: requests.limit_day - requests.current,
        plan: subscription.plan,
      };
    } catch (err) {
      return { status: 'down', error: errorMessage(err) };
    }
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
