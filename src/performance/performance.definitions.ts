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
    text: 'Partidos terminados de la bitácora: la última predicción del modelo (local, empate o visitante) antes del inicio de cada partido, comparada con el resultado al minuto 90.',
  },
  formulas: {
    title: 'Mismas fórmulas que el histórico',
    text: 'Log loss = −ln p(resultado), con p recortada a 1e-15; Brier = suma en local, empate y visitante de (p − resultado)², de 0 a 2; acierto = el resultado más probable ocurrió (en empate de probabilidades gana local, luego empate). Las tres se promedian por partido, igual que en la evaluación histórica.',
  },
  comparison: {
    title: 'Modelo contra mercado',
    text: 'El modelo, el mercado y la diferencia se calculan sobre los mismos partidos: los que tienen momio antes del inicio. Diferencia = modelo − mercado: en log loss y Brier, un valor negativo favorece al modelo; en acierto, uno positivo favorece al modelo. Aparte se muestra el modelo en todos los partidos calificados, tengan momio o no, igual que en la evaluación histórica.',
  },
  withoutMarket: {
    title: 'Partidos sin momio',
    text: 'Partidos calificados sin ningún momio registrado antes del inicio. Se cuentan aparte y no entran en la comparación, el desacuerdo ni la calibración; sí entran en el resultado del modelo en todos los partidos.',
  },
  market: {
    title: 'Mercado en vivo (diferencia con el histórico)',
    text: 'El histórico usa los momios de cierre de Pinnacle. Aquí se usan los últimos momios registrados antes del inicio: los de Pinnacle si están disponibles y, si no, el promedio de las casas de apuestas disponibles. Pueden ser de minutos u horas antes del inicio, no exactamente los de cierre. En ambos casos el margen de la casa se quita igual (1/momio, ajustado para que las tres probabilidades sumen 100 %).',
  },
  forecastTiming: {
    title: 'Momento del pronóstico (diferencia con el histórico)',
    text: 'Desde el 18 de diciembre de 2026, la bitácora califica la última predicción del modelo antes de cada partido, igual que con el mercado, que usa los últimos momios antes del inicio. Los partidos anteriores conservan la única predicción que se guardó, que era la primera y podía ser de días antes; en ellos el modelo queda en ligera desventaja frente al mercado. El histórico predice cada partido con los partidos de días anteriores.',
  },
  scope: {
    title: 'Partidos incluidos (diferencia con el histórico)',
    text: 'Entran todos los partidos de la liga con pronóstico previo y marcador al 90, incluidas liguillas y desempates; el histórico excluye promoción y desempates en las ligas europeas. Suspendidos, cancelados y adjudicados no cuentan.',
  },
  noIntervals: {
    title: 'Sin intervalo de confianza',
    text: 'El desempeño real no incluye el intervalo de confianza que sí tiene el histórico; con pocos partidos, la diferencia puede deberse al azar.',
  },
  weekly: {
    title: 'Serie por semana',
    text: 'Semanas de lunes a domingo en hora del centro de México, según la hora de inicio de cada partido. Cada semana muestra su propio resultado y el acumulado hasta su domingo. Las semanas sin partidos aparecen con 0.',
  },
  disagreement: {
    title: 'Desacuerdo con el mercado',
    text: 'Igual que en el histórico: la mayor diferencia en puntos entre modelo y mercado en local, empate o visitante, en grupos: menos de 5, de 5 a menos de 10, de 10 a menos de 15 y 15 o más. Los grupos suman todos los partidos con momio. También se cuentan los partidos en que el resultado más probable del modelo no es el del mercado, y quién acertó: el modelo, el mercado o ninguno (cuando ocurrió el tercer resultado).',
  },
  calibration: {
    title: 'Calibración',
    text: 'Las tres probabilidades de cada partido con momio en rangos de 10 % (mismos bordes que el histórico): probabilidad media contra frecuencia real, con el número de casos (3 por partido).',
  },
  lowSample: {
    title: 'Muestra pequeña',
    text: `Con menos de ${MIN_LIVE_MATCHES} partidos con momio, el resultado se marca como muestra pequeña (el mismo umbral que la bitácora de mercados). Se marca en el total, en cada liga y en cada semana.`,
  },
  marketsSummary: {
    title: 'Mercados nuevos',
    text: 'El desempeño real de córners, tiros a puerta, tarjetas y primer tiempo está en el resumen de la bitácora de mercados; su evaluación histórica, en la sección de mercados nuevos del histórico.',
  },
  historicalStatus: {
    title: 'Evaluación histórica',
    text: 'Se obtiene del servicio de modelos al arrancar y cada 6 horas. Si el servicio no responde, no se muestra y se indica el motivo; si ya había una copia anterior, se muestra esa, marcada como desactualizada. Al filtrar por liga, se muestra solo esa liga, sin el total de todas las ligas.',
  },
};
