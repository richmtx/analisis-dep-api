/** Respuesta de GET /status de API-Football v3. */
export interface ApiFootballStatus {
  account: { firstname: string; lastname: string; email: string };
  subscription: { plan: string; end: string; active: boolean };
  requests: { current: number; limit_day: number };
}

/**
 * Envoltura de GET /status: a diferencia del resto de endpoints, `response` es un objeto
 * (o [] si hay error). Para los demás endpoints usar ApiFootballEnvelope de ./models.
 */
export interface ApiStatusEnvelope<T> {
  get: string;
  parameters: Record<string, string> | [];
  errors: Record<string, string> | string[];
  results: number;
  response: T;
}
