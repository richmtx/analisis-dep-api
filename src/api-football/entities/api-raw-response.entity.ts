import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Cada respuesta cruda recibida de API-Football, tal cual llegó. */
@Entity('api_raw_responses')
@Index('idx_api_raw_responses_lookup', ['endpoint', 'paramsKey', 'fetchedAt'])
export class ApiRawResponse {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  /** Ruta consultada, por ejemplo "/fixtures". */
  @Column({ length: 100 })
  endpoint: string;

  @Column({ type: 'json' })
  params: Record<string, string | number>;

  /** Parámetros ordenados como texto ("league=262&season=2024"); sirve para buscar en caché. */
  @Column({ name: 'params_key', length: 255 })
  paramsKey: string;

  /** Status HTTP. API-Football responde 200 incluso con errores dentro de "errors". */
  @Column({ name: 'http_status', type: 'smallint', unsigned: true })
  httpStatus: number;

  /** true si la respuesta trajo algo en "errors" o un status HTTP de error. No se usa como caché. */
  @Column({ name: 'has_errors', default: false })
  hasErrors: boolean;

  @Column({ type: 'json' })
  response: unknown;

  @CreateDateColumn({ name: 'fetched_at', type: 'datetime' })
  fetchedAt: Date;
}
