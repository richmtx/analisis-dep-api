# analisis-dep-api

**Backend de la plataforma analisis-dep**: descarga partidos, estadísticas, alineaciones y momios de fútbol, pide las
predicciones al servicio de modelos, guarda una **bitácora de pronósticos que nunca se sobrescribe** y la califica
sola al terminar cada partido. También sirve la API que usa la interfaz web.

![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=nodedotjs&logoColor=white)
![TypeORM](https://img.shields.io/badge/TypeORM-MySQL-FE0803?logo=typeorm&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8-4479A1?logo=mysql&logoColor=white)
![Jest](https://img.shields.io/badge/Jest-pruebas-C21325?logo=jest&logoColor=white)

> [!IMPORTANT]
> Las probabilidades que sirve esta API son **estimaciones estadísticas** y pueden fallar. No garantizan resultados
> ni ganancias. La diferencia entre el modelo y el mercado de apuestas se presenta como **desacuerdo**, nunca como
> oportunidad.

---

## Contenido

- [La plataforma](#la-plataforma)
- [Qué hace](#qué-hace)
- [Sincronización automática](#sincronización-automática)
- [Bitácora de pronósticos](#bitácora-de-pronósticos)
- [Endpoints](#endpoints)
- [Tecnologías](#tecnologías)
- [Instalación](#instalación)
- [Scripts](#scripts)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Datos](#datos)
- [Autor](#autor)

---

## La plataforma

analisis-dep está formada por tres proyectos:

```mermaid
flowchart LR
    U([Usuario]) --> F["analisis-dep<br/>Angular"]
    F -->|HTTP /api| B["analisis-dep-api<br/>NestJS · este repositorio"]
    B -->|lectura y escritura| DB[(MySQL)]
    B -->|HTTP local| M["analisis-dep-model<br/>FastAPI"]
    M -->|solo lectura| DB
    B --> AF[API-Football]
    B --> OA[The Odds API]
```

| Proyecto | Papel |
|---|---|
| **analisis-dep** | Interfaz web: cartelera, pronósticos, bitácora, comparativa, escenarios y desempeño del modelo. |
| **analisis-dep-api** | Este repositorio: datos, sincronización, bitácora y API para la interfaz. |
| **analisis-dep-model** | Modelos estadísticos en Python que responden las predicciones. |

---

## Qué hace

- **Ingesta de datos** desde API-Football: partidos, resultados, tablas de posiciones, estadísticas por equipo,
  alineaciones, eventos e historial directo de 6 ligas, más Champions, Europa League y Conference League.
- **Marcadores en vivo** que se actualizan cada minuto mientras hay partidos.
- **Momios** diarios desde The Odds API (Pinnacle cuando está disponible; si no, el promedio de las casas).
- **Predicciones** del servicio de modelos para los partidos de las próximas 48 horas: resultado, mercados de goles
  y los mercados adicionales aprobados (córners, tiros a puerta, tarjetas y primer tiempo).
- **Bitácora** de todos los pronósticos guardados antes de cada partido, calificada automáticamente al terminar.
- **API para la interfaz**: cartelera por liga y fecha, pronósticos del día, análisis completo de cada partido,
  bitácora con resumen y calibración, comparativa de equipos, escenarios de temporada y desempeño del modelo.
- **Cuidado del cupo de las APIs externas**: límite de peticiones por minuto, reserva diaria y peticiones solo cuando
  hacen falta.

---

## Sincronización automática

El backend corre estas tareas programadas y registra cada corrida en la tabla `sync_runs`:

| Tarea | Frecuencia | Qué hace |
|---|---|---|
| `fixtures` | Cada 3 horas | Partidos, resultados y tablas de las ligas y copas europeas |
| `predictions` | Cada hora | Pide predicciones para las próximas 48 h y califica los partidos terminados |
| `odds` | Diaria | Momios de las ligas; las copas, solo si tienen partidos en las próximas 48 h |
| `enrichment` | Cada hora | Estadísticas, alineaciones y eventos, dejando una reserva de peticiones |
| `live` | Cada minuto con partidos en juego | Marcadores y minuto del partido |

Cada tarea también se puede lanzar a mano con `POST /api/sync/run`, y su estado se consulta en `GET /api/sync/status`.

---

## Bitácora de pronósticos

La bitácora es la base para medir honestamente qué tan bueno es el modelo:

1. **Solo se guarda antes del inicio.** No existen pronósticos retroactivos.
2. **Nunca se sobrescribe.** Si el modelo cambia antes del partido, se agrega una captura nueva y la anterior queda intacta.
3. **Se califica la última captura antes del inicio**, contra el último momio antes del inicio.
4. **Calificación automática** al terminar el partido: si se cumplió, log loss y Brier. Los mercados de córners,
   tiros y tarjetas esperan a que lleguen las estadísticas definitivas.
5. **Resumen con aviso de pocos datos:** con menos de 30 casos, el porcentaje de acierto se marca como poco
   confiable.

---

## Endpoints

Todas las rutas usan el prefijo `/api`. Las fechas se interpretan en hora de México (`America/Mexico_City`).

| Grupo | Método y ruta | Descripción |
|---|---|---|
| Estado | `GET /health` | Estado del servicio |
| Ligas | `GET /leagues`, `GET /leagues/:id/seasons` | Ligas y temporadas disponibles |
| Cartelera | `GET /board?league=&date=` | Partidos del día con predicción, mercado y marcador |
| Partidos | `GET /fixtures`, `GET /fixtures/:id/analysis`, `GET /fixtures/:id/full` | Lista de partidos y análisis completo |
| Pronósticos | `GET /picks?date=&league=&market=` | Pronósticos del día con su acierto histórico |
| Bitácora | `GET /journal` | Bitácora del resultado (1X2), próximos y terminados |
| Bitácora | `GET /journal/markets`, `GET /journal/markets/summary` | Bitácora de todos los mercados, resumen y calibración |
| Desempeño | `GET /performance?league=` | Evaluación histórica del modelo y desempeño real de la bitácora |
| Comparativa | `GET /compare/teams?league=`, `GET /compare?league=&teamA=&teamB=&last=` | Dos equipos lado a lado |
| Escenarios | `GET /scenarios/simulation?league=`, `GET /scenarios/fixtures?league=` | Simulación de temporada y partidos pendientes |
| Escenarios | `POST /scenarios/simulation`, `POST /scenarios/hypothetical` | Escenarios «¿y si…?» y partido hipotético |
| Sincronización | `GET /sync/status`, `POST /sync/run` | Estado de las tareas y ejecución manual |
| Ingesta | `POST /ingestion/fixtures`, `POST /ingestion/fixtures/batch` | Carga manual de partidos |

Hay respuestas de ejemplo de cada endpoint en `docs/api-samples/` del proyecto **analisis-dep**.

---

## Tecnologías

- **NestJS 11** con **TypeScript**
- **Node.js 20**
- **TypeORM** con **MySQL** y migraciones
- Tareas programadas con el planificador de NestJS
- **Jest** para las pruebas
- **ESLint** y **Prettier**

---

## Instalación

Requisitos: Node.js 20, MySQL 8, una clave de [API-Football](https://www.api-football.com/), una de
[The Odds API](https://the-odds-api.com/) y el servicio **analisis-dep-model** corriendo en `127.0.0.1:8000`.

```powershell
npm install
Copy-Item .env.example .env
```

En `.env` llena la conexión a MySQL (`DB_*`), las claves de las APIs (`API_FOOTBALL_KEY`, `ODDS_API_KEY`) y los
ajustes de sincronización (`SYNC_*`). Todas las variables están descritas en `.env.example`.

> [!WARNING]
> El archivo `.env` tiene tus claves: nunca lo subas al repositorio (ya está en `.gitignore`).

Crea la base de datos `analisis_dep` en MySQL y aplica las migraciones:

```powershell
npm run migration:run
```

Arranca en modo desarrollo:

```powershell
npm run start:dev
```

La API queda en http://localhost:3000/api y acepta peticiones de la interfaz en `http://localhost:4200`.

---

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run start:dev` | Arranca en modo desarrollo y se reinicia al guardar cambios |
| `npm run build` | Compila a `dist/` |
| `npm run start:prod` | Arranca la versión compilada |
| `npm run migration:run` | Aplica las migraciones pendientes |
| `npm run test` | Corre las pruebas |
| `npm run lint` | Revisa el código con ESLint |

---

## Estructura del proyecto

```text
analisis-dep-api/
├── src/
│   ├── board/          # Cartelera y análisis completo del partido
│   ├── compare/        # Comparativa de equipos
│   ├── database/       # Configuración y migraciones
│   ├── football/       # Cliente de API-Football y avisos de resultados nuevos
│   ├── ingestion/      # Carga de partidos y competiciones excluidas
│   ├── journal/        # Bitácora del resultado y de los mercados
│   ├── odds/           # Momios de The Odds API
│   ├── performance/    # Desempeño del modelo
│   ├── picks/          # Pronósticos del día
│   ├── predictions/    # Cliente del servicio de modelos y capturas de la bitácora
│   ├── scenarios/      # Simulación de temporada y partido hipotético
│   ├── sync/           # Tareas programadas
│   └── main.ts
├── test/               # Pruebas de extremo a extremo
├── .env.example        # Variables de entorno
└── package.json
```

---

## Datos

- **[API-Football](https://www.api-football.com/)**: partidos, resultados, tablas, estadísticas, alineaciones y
  eventos. El plan gratuito solo da acceso a temporadas pasadas; para la temporada actual hace falta un plan de pago.
- **[The Odds API](https://the-odds-api.com/)**: momios de resultado (1X2). El plan gratuito da 500 créditos al mes,
  y la sincronización está pensada para no rebasarlos.
- Todas las respuestas crudas de las APIs se guardan en `api_raw_responses` para poder revisarlas o reprocesarlas.

---

## Autor

**Ricardo Martínez** · Desarrollador Full Stack · Durango, México
GitHub: [richmtx](https://github.com/richmtx)