/** Respuesta de GET /status de API-Football v3. */
export interface ApiFootballStatus {
  account: { firstname: string; lastname: string; email: string };
  subscription: { plan: string; end: string; active: boolean };
  requests: { current: number; limit_day: number };
}

/** Envoltura común de todas las respuestas de API-Football. */
export interface ApiFootballEnvelope<T> {
  get: string;
  parameters: Record<string, string> | [];
  errors: Record<string, string> | string[];
  results: number;
  response: T;
}
