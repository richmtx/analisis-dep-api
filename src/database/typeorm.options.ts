import * as mysql2 from 'mysql2';
import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import { DatabaseConfig } from '../config/configuration';

/**
 * mysql2 con cada conexión del pool en UTC. `timezone: 'Z'` solo afecta cómo Node
 * convierte las fechas; sin esto, CURRENT_TIMESTAMP (created_at, updated_at, fetched_at)
 * se guardaría en la hora local del servidor MySQL.
 */
const utcMysqlDriver = {
  ...mysql2,
  createPool(config: mysql2.PoolOptions) {
    const pool = mysql2.createPool(config);
    pool.on('connection', (conn) => {
      conn.query("SET time_zone = '+00:00'");
    });
    return pool;
  },
};

/** Opciones compartidas entre la app (Nest) y el CLI de migraciones. */
export function buildTypeOrmOptions(db: DatabaseConfig): DataSourceOptions {
  return {
    type: 'mysql',
    driver: utcMysqlDriver,
    connectorPackage: 'mysql2',
    host: db.host,
    port: db.port,
    username: db.user,
    password: db.password,
    database: db.name,
    charset: 'utf8mb4',
    timezone: 'Z',
    // Las columnas DATE (seasons.start_date/end_date) llegan como texto
    // 'YYYY-MM-DD'. Si llegan como Date, TypeORM las vuelve a texto con la zona
    // local del proceso y en México quedan un día antes.
    dateStrings: ['DATE'],
    synchronize: false,
    migrationsRun: false,
    entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  };
}
