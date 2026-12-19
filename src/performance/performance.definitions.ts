import { MIN_LIVE_MATCHES } from './performance-live';

/**
 * Qué significa cada número de la sección live y en qué difiere del histórico.
 * Las definiciones generales (log loss, Brier, calibración…) del histórico
 * vienen en historical.definiciones.
 */
export const PERFORMANCE_DEFINITIONS: Record<
  string,
  { title: string; text: string }
> = {
  live: {
    title: 'Desempeño real',
    text: 'Partidos terminados de la bitácora de pronósticos previos (pre_match_predictions): la última captura del pronóstico 1X2 de Dixon-Coles antes del inicio, comparada con el resultado al minuto 90.',
  },
  formulas: {
    title: 'Mismas fórmulas que el histórico',
    text: 'Log loss = −ln p(resultado), con p recortada a 1e-15; Brier = suma en local, empate y visitante de (p − resultado)², de 0 a 2; acierto = el resultado más probable ocurrió (en empate de probabilidades gana local, luego empate). Las tres se promedian por partido, igual que en historical.',
  },
  comparison: {
    title: 'Modelo contra mercado',
    text: 'model, market y difference se calculan sobre los mismos partidos: los que tienen momio antes del inicio. difference = modelo − mercado: en log loss y Brier, negativo favorece al modelo; en acierto, positivo favorece al modelo. modelAllMatches es el modelo en todos los calificados, como modelo_todos_los_partidos del histórico.',
  },
  withoutMarket: {
    title: 'Partidos sin momio',
    text: 'Partidos calificados sin ninguna captura de momios antes del inicio. Se cuentan aparte y no entran en la comparación, el desacuerdo ni la calibración; sí entran en modelAllMatches.',
  },
  market: {
    title: 'Mercado en vivo (diferencia con el histórico)',
    text: 'El histórico usa Pinnacle al cierre (football-data.co.uk). Aquí se usa la última captura de The Odds API hecha antes del inicio: Pinnacle si lo trae y, si no, el promedio de las casas disponibles. La captura puede ser de minutos u horas antes del inicio, no exactamente el cierre. En ambos casos el margen se quita igual (1/cuota normalizado para que sumen 1).',
  },
  forecastTiming: {
    title: 'Momento del pronóstico (diferencia con el histórico)',
    text: 'Desde el 18 de diciembre de 2026, pre_match_predictions guarda una captura nueva del pronóstico cada vez que cambia antes del inicio, y se califica la última captura antes del inicio, igual que el mercado (la última captura de momios antes del inicio). Antes de esa fecha se guardaba solo el primer pronóstico, que podía ser de días antes; esos partidos conservan esa única captura, así que en ellos el modelo queda en ligera desventaja frente al mercado. El histórico predice cada partido con los partidos de días anteriores.',
  },
  scope: {
    title: 'Partidos incluidos (diferencia con el histórico)',
    text: 'Entran todos los partidos de la liga con pronóstico previo y marcador al 90, incluidas liguillas y desempates; el histórico excluye promoción y desempates en las ligas europeas. Suspendidos, cancelados y adjudicados no cuentan.',
  },
  noIntervals: {
    title: 'Sin intervalo de confianza',
    text: 'La sección live no calcula el intervalo por bootstrap del histórico; con pocos partidos la diferencia puede deberse al azar.',
  },
  weekly: {
    title: 'Serie por semana',
    text: 'Semanas de lunes a domingo en hora de México (America/Mexico_City), según la hora de inicio de cada partido. week cubre solo esa semana; cumulative, todo hasta su domingo. Las semanas sin partidos aparecen con 0.',
  },
  disagreement: {
    title: 'Desacuerdo con el mercado',
    text: 'Igual que el histórico: la mayor diferencia en puntos entre modelo y mercado en local, empate o visitante, en grupos [desde, hasta): menos de 5, de 5 a 10, de 10 a 15 y más de 15. Los grupos suman todos los partidos con momio. differentFavorite cuenta los partidos en que el resultado más probable del modelo no es el del mercado y quién acertó (neither: ocurrió el tercero).',
  },
  calibration: {
    title: 'Calibración',
    text: 'Las tres probabilidades de cada partido con momio en rangos de 10 % (mismos bordes que el histórico): probabilidad media contra frecuencia real, con el número de casos (3 por partido).',
  },
  lowSample: {
    title: 'Muestra pequeña',
    text: `lowSample = true con menos de ${MIN_LIVE_MATCHES} partidos con momio (el mismo umbral que la bitácora de mercados). Se marca en el total, en cada liga y en cada semana.`,
  },
  marketsSummary: {
    title: 'Mercados nuevos',
    text: 'El desempeño real de córners, tiros a puerta, tarjetas y primer tiempo está en /api/journal/markets/summary (marketsSummary.url); el histórico de esos mercados, en historical.mercados_nuevos.',
  },
  historicalStatus: {
    title: 'Evaluación histórica',
    text: 'Se pide a GET /performance del servicio de modelos al arrancar y cada 6 horas, y se guarda en memoria. Si el servicio no responde, historical es null y historicalStatus.reason dice por qué; si ya había una copia, se sirve esa con stale = true. Con league, historical trae solo esa liga (sin todas_las_ligas ni los totales).',
  },
};
