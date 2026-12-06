/**
 * Recorta la respuesta de GET /performance del servicio de modelos a una liga.
 * La forma viene de otro servicio: todo se lee con cuidado y lo que no tenga la
 * forma esperada se deja tal cual.
 */

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Deja en `obj[key]` (un objeto por id de liga) solo la liga pedida. */
function pickLeague(obj: Json, key: string, league: string): Json {
  const byLeague = obj[key];
  if (!isObj(byLeague)) return obj;
  return {
    ...obj,
    [key]: league in byLeague ? { [league]: byLeague[league] } : {},
  };
}

/**
 * Con league: ligas, uno_x_dos, desacuerdo y mercados_nuevos traen solo esa
 * liga; se quitan los totales de todas las ligas (todas_las_ligas, total) y se
 * recuentan aprobados/combinaciones y la verificación. Sin league, igual.
 */
export function filterHistorical(data: Json, league?: number): Json {
  if (league === undefined) return data;
  const id = String(league);
  const out: Json = { ...data };

  let leagueName: string | null = null;
  if (Array.isArray(data.ligas)) {
    const ligas = data.ligas.filter(
      (l) => isObj(l) && Number(l.api_football_id) === league,
    ) as Json[];
    out.ligas = ligas;
    if (ligas[0] && typeof ligas[0].liga === 'string')
      leagueName = ligas[0].liga;
  }

  if (isObj(data.uno_x_dos)) {
    const u = pickLeague(data.uno_x_dos, 'ligas', id);
    delete u.todas_las_ligas;
    out.uno_x_dos = u;
    const l = (u.ligas as Json)[id];
    if (!leagueName && isObj(l) && typeof l.liga === 'string') {
      leagueName = l.liga;
    }
  }

  if (isObj(data.desacuerdo) && isObj(data.desacuerdo.periodos)) {
    const periodos: Json = {};
    for (const [k, p] of Object.entries(data.desacuerdo.periodos)) {
      if (!isObj(p)) {
        periodos[k] = p;
        continue;
      }
      const q = pickLeague(p, 'ligas', id);
      delete q.total;
      periodos[k] = q;
    }
    out.desacuerdo = { ...data.desacuerdo, periodos };
  }

  if (
    isObj(data.mercados_nuevos) &&
    Array.isArray(data.mercados_nuevos.mercados)
  ) {
    const mercados = data.mercados_nuevos.mercados
      .filter((m) => isObj(m) && isObj(m.ligas) && id in m.ligas)
      .map((m) => pickLeague(m as Json, 'ligas', id));
    const approved = mercados.filter(
      (m) =>
        (m.ligas as Json)[id] &&
        ((m.ligas as Json)[id] as Json).aprobado === true,
    ).length;
    out.mercados_nuevos = {
      ...data.mercados_nuevos,
      mercados,
      aprobados: approved,
      combinaciones: mercados.length,
    };
  }

  if (
    leagueName &&
    isObj(data.verificacion) &&
    Array.isArray(data.verificacion.detalle)
  ) {
    const detalle = data.verificacion.detalle.filter(
      (d) => isObj(d) && d.liga === leagueName,
    ) as Json[];
    out.verificacion = {
      ...data.verificacion,
      coinciden: detalle.filter((d) => d.coincide === true).length,
      total: detalle.length,
      detalle,
    };
  }

  return out;
}
