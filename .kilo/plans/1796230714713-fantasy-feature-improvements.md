# Plan: Mejoras de funcionalidad (experto LALIGA Fantasy DAZN) + verificación

## Contexto
Clausulamesta es una suite estática (Mercado, Comparador, Calculadora, LaLiga) para
LALIGA Fantasy DAZN. El usuario pide (1) enumerar funcionalidades que faltan y mejoras
de experiencia, ordenadas de **menor a mayor esfuerzo**, y (2) verificar que todo funcione.

Este plan parte de una **verificación real en navegador** (Playwright, servidor local
`python3 -m http.server`) sobre datos reales (`data/players.json` 658 jugadores,
`data/laliga.json` 20 equipos + 666 playerStats + leaders + matchday).

---

## A) Verificación de funcionalidades (resultado)

| # | Funcionalidad | Resultado | Evidencia |
|---|---|---|---|
| 1 | Carga inicial Mercado | OK | 658 jugadores, paginación 1–20/658 (33 pág.) |
| 2 | Buscador (debounce) | OK | "Barcelona" → 32 resultados |
| 3 | Orden / filtros / presets | OK | selects + pills "Todos/Subidas/Bajadas/Chollos/Estrellas" |
| 4 | Modal de detalle jugador | OK | precio, ranking, puntos, media, últimos 5, minutos, evolución 30d, próximos partidos, acciones |
| 5 | Comparador | OK | alta por buscador rápido, contador 1/5, tabla métricas (precio, fluct., % diario, ayer, ranking, proyección 7d) |
| 6 | Calculadora (cesiones) | OK | ejemplo Pi=20M→Pv=25M, ΔP=2M, C=3M, T=25M; **6/6 casos** verificados |
| 7 | Modos Calculadora | OK | Cesiones / Clausulazos + "Cargar ejemplo" / "Limpiar" |
| 8 | LaLiga Clasificación | OK | 20 equipos, splits General/Casa/Visitante, racha últimos 5 y próximos 5 |
| 9 | LaLiga Rankings | OK | Goleadores (Raphinha 18, Mbappé 14), Asistidores, Paradas; clic → modal |
| 10 | LaLiga Jornada | OK | tarjetas de partido con marcador y "Ver alineaciones" |
| 11 | Tema claro/oscuro | OK | dark ↔ light |
| 12 | Guía rápida | OK | wizard spotlight (no `<dialog>`) |
| 13 | Service Worker / PWA | OK | 1 registro activo |
| 14 | Consola | 0 errores | 1 warning por caché vieja del SW (meta ya corregida en fuente) |

**Conclusión**: todas las funcionalidades actuales operan correctamente. Único detalle:
el Service Worker puede servir `index.html` cacheado (warning residual). Se recomienda
subir versión de caché del SW al desplegar cambios (ver Tier 0).

---

## B) Datos disponibles (para anclar mejoras sin inventar nada)
- `players.json`: `price`, `price_increment`, `price_history` (658/658), `points` (589),
  `avg_points` (485), `last_points` (485), `games_played` (658), `points_last_season` (429),
  `fitness` (485), `photo_url`, `team_crest_url`.
- `laliga.json`: `standings` (general/home/away + form + upcoming), `matchday.matches`
  (fechas/estado/marcador), `leaders` (scorers/assists/saves con goles/asist/paradas/apariciones),
  `playerStats` (666: `goals`,`assists`,`saves`,`appearances`,`minutes`,`starts`).
- **No disponible sin fuente nueva**: tarjetas, lesiones/sanciones, % propiedad, bonus/MVP,
  porterías a cero por jugador, rotación.

---

## C) Mejoras propuestas (de MENOR a MAYOR esfuerzo)

### Tier 0 — Triviales (minutos, sin datos nuevos)
1. **Bajar versión de caché del Service Worker** (`sw.js`) al desplegar, para evitar servir
   `index.html` viejo (origen del warning residual).
2. **Mostrar `points_last_season` y `games_played`** en el modal (ya se descargan, hoy sin uso).
3. **Cuenta atrás a la próxima jornada** usando `matchday.matches[].date` (widget en topbar/LaLiga).

### Tier 1 — Bajas (CSS/JS con datos existentes)
4. **Métrica €/punto (valor)**: columna en Mercado + fila en Comparador + orden "mejor €/punto".
   = `price / points`. Detecta gangas reales.
5. **Orden/filtro por stats reales**: "En racha" (`last_points`), `avg_points`, minutos, "titulares"
   (`starts`). Usa `playerStats`/`players`.
6. **Favoritos / Watchlist** (localStorage): estrella por jugador, filtro "solo favoritos", acceso rápido.
7. **PWA instalable**: `manifest` + `mobile-web-app-capable` + prompt de instalación (complementa Tier 0).
8. **Estado de filtros en URL** (compartible): extender `?player=`/`?compare=` a equipo/posición/orden.
9. **Atajos de teclado**: `/` enfoca buscador, `1–4` cambian de vista, `Esc` cierra modal.

### Tier 2 — Medias (componentes nuevos, datos existentes)
10. **Gráfico de evolución de precio** (canvas) en el modal a partir de `price_history` (hoy solo min/máx).
11. **Gráfico comparativo** (barras/radar) en Comparador con métricas normalizadas (€/punto, pts, forma).
12. **"Mi equipo" (squad builder)**: 11 titulares por formación, valor total, €/punto medio, puntos
    totales; persistido en localStorage. 100% cliente.
13. **Simulador de traspaso**: "vendo X → compro Y" con precios reales; coste neto y Δ€/punto.
14. **Recomendación de capitán**: ranking por `last_points`/`avg_points`/forma + €/punto.
15. **Alertas de precio** (umbrales en localStorage) con deep-link opcional al canal de Telegram.
16. **Enriquecer ficha** con `playerStats`: goles, asistencias, paradas, minutos, titularidades.
17. **Filtros avanzados combinados** (equipo+posición+rango €/punto) con chips activos y "restablecer".

### Tier 3 — Altas (requieren datos/nuevo backend — fuera del scope estático actual)
18. Lesiones, sanciones y riesgo de rotación (fuente nueva).
19. % de propiedad para "diferenciales".
20. Ligas privadas / clasificación en vivo (backend).
21. Bonus/MVP, tarjetas, porterías a cero (fuente de stats ampliada).
22. i18n multi-idioma.

---

## D) Plan prioritario — Alertas de jornada en Telegram (presupuesto 0)

### Comportamiento esperado
- Antes del **primer partido de la jornada**, publicar recordatorios nominales a 60, 30, 15 y 5 minutos.
- Cuando comience la jornada, publicar un aviso junto con el inicio de su primer partido, evitando dos mensajes duplicados para el mismo evento.
- Durante la jornada, publicar un aviso cuando comience cada partido restante.
- Cuando ESPN confirme que terminaron todos los partidos, publicar una despedida juguetona que pregunte cómo le fue al mánager y cierre con «Cualquier cosa, Clausulamesta».
- Mostrar horas en `Europe/Madrid`, pero comparar y deduplicar usando fechas UTC de `data/laliga.json`.

### Implementación
1. **Reutilizar datos y servicios existentes.** Usar `matchday.firstKickoffUtc` y `matchday.matches[].{id,date,home,away}` de `data/laliga.json`. El JSON actual no incluye número de jornada, así que identificarla por su primer kickoff e IDs de partidos; no inferir ni inventar un número.
2. **Ampliar el workflow existente.** Ajustar `.github/workflows/alerta-jornada.yml` a `*/5 8-23 * * *` (UTC, todos los días) para cubrir los horarios de partido y el recordatorio de 60 minutos. Mantener `workflow_dispatch` en modo simulación por defecto, sin publicar pruebas en el canal real.
3. **Detectar los inicios reales.** Para partidos cercanos a su hora programada, consultar el endpoint público de marcador ESPN que ya usa la aplicación. Enviar el aviso de inicio solo cuando la fuente confirme que el partido está en juego; si la consulta falla, reportar el error y reintentar en la siguiente ejecución, sin afirmar un inicio no confirmado.
4. **Detectar el final de jornada.** Tras el último kickoff programado y durante las siguientes 36 horas, comprobar en ESPN el estado de cada partido pendiente. Enviar el mensaje final únicamente cuando todos estén en estado `post`; si falta confirmación, reintentar en la próxima ejecución.
5. **Deduplicar y persistir.** Registrar en `data/estado_alertas.json` una clave por ID del primer partido + tipo de recordatorio, por ID de partido + inicio, y una por jornada finalizada. Marcarla como enviada solo tras una respuesta exitosa de Telegram. Conservar la exclusión mutua del workflow y persistir el estado incluso si otra alerta de esa ejecución falla.
6. **Mantener los secretos fuera del repositorio.** Usar `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` como GitHub Actions Secrets, sin tokens en código, logs ni archivos de estado.
7. **Validar sin dependencias nuevas.** Añadir pruebas focalizadas con Node.js integrado para ventanas de tiempo, cambios de día/zona horaria, deduplicación, estados de partido y fallos de Telegram. Usar `--dry-run` para revisar mensajes sin enviarlos.

### Restricciones de coste y fiabilidad
- Mantener el repositorio **público** y usar únicamente runners estándar de GitHub Actions; para repositorios públicos no se cobra el uso de esos runners. No habilitar runners grandes, servicios externos de pago, Cloudflare Workers/KV, bases de datos ni nuevas dependencias de pago.
- Telegram Bot API y el endpoint público ESPN se consumen sin contratar planes; respetar límites de uso y consultar ESPN cerca de inicios y al cierre de la jornada.
- GitHub Actions programado es *best effort*: puede retrasarse. Los cuatro horarios son objetivos, no una garantía de envío exacto al minuto. Cada recordatorio admite hasta 10 minutos de retraso antes de descartarse; después del kickoff no se envían recordatorios previos. El aviso de partido solo se envía si ESPN aún lo confirma en juego, durante las seis horas posteriores al horario programado.
- Si el repositorio deja de ser público, no habilitar facturación para mantener estas alertas: pausar el cron hasta verificar que el uso siga siendo gratuito.

### Definition of Done
- Un único aviso por cada recordatorio 60/30/15/5 y por cada inicio de partido confirmado; el primer aviso de partido también indica que comenzó la jornada.
- Un único mensaje final después de que ESPN confirme el estado final de todos los partidos de la jornada.
- Reintentos después de fallos sin marcar avisos como enviados; ejecuciones repetidas no duplican avisos ya confirmados.
- Hora y texto correctos para cambios de día y horario de verano en España.
- Pruebas y `--dry-run` no publican en el canal.
- Sin cambios en la arquitectura estática de la app, servicios de pago, cargos ni secretos expuestos.

---

## Dependencias y orden sugerido
```
Tier0 (1,2,3) ──┐
Tier1 (4,5,6,8,9) ──> Tier2.10 (gráfico) ──┐
                    Tier2.11 (comparar)     ├──> Tier2.12 (mi equipo) ──> Tier2.13 (simulador)
                    Tier2.14 (capitán)      │
                    Tier2.16 (enriquecer) ──┘
Tier1.7 (PWA) ──> Tier3 (requiere backend, diferido)
```
- Alertas de jornada en Telegram: línea de trabajo independiente y prioritaria; reutiliza el workflow y los datos existentes, sin depender de las mejoras de interfaz de Tier 2.
- Tier 0 y 1 son independientes y de alto valor/esfuerzo mínimo → primer lote.
- Tier 2.12/2.13 dependen de la métrica €/punto (Tier 1.4).
- Tier 3 queda **diferido** por requerir infraestructura fuera del modelo estático.

---

## Criterios de validación (Definition of Done)
| Test | Esperado |
|------|----------|
| `sw.js` bump + reload | 0 warnings en consola; `index.html` fresco |
| €/punto | columna ordenable en Mercado y fila en Comparador con valores reales |
| Favoritos | persisten tras reload (localStorage); filtro "solo favoritos" |
| Mi equipo | 11 jugadores, valor total y €/punto correctos; persiste |
| Simulador | coste neto y Δ€/punto coherentes con precios reales |
| Gráfico precio | línea coherente con `price_history` del jugador |
| No regresión | 6/6 casos calculadora siguen verificados; 0 errores consola |

## Riesgos / Notas
- **Un solo archivo** (`index.html`): cambios CSS/JS aislados por módulo IIFE; no romper grid
  `1fr auto 1fr` ni el layout 0px shift.
- **Cero datos inventados**: toda métrica nueva debe derivarse de campos reales; si falta, se omite.
- **Escape XSS**: cualquier texto dinámico nuevo usa `escapeHTML`.
- **Sin dependencias**: solo vanilla JS + canvas; nada de librerías externas.
- **Service Worker**: versionar caché en cada despliegue para evitar contenido obsoleto.

---

## Entregable
Implementar el lote acordado (por defecto **Tier 0 + Tier 1**) en `index.html`/`sw.js`,
con commit atómico por mejora y validación manual en 390px y 1200px + consola limpia.