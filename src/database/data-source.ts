// DataSource para el CLI de TypeORM (migraciones). La app usa DatabaseModule.
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { databaseConfig } from '../config/configuration';
import { buildTypeOrmOptions } from './typeorm.options';

export default new DataSource(buildTypeOrmOptions(databaseConfig()));
