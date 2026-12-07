# Plan: Mobile UX Improvements (≤390px)

## Contexto
Revisión móvil (390×844) de Clausulamesta reveló 10 puntos de mejora. 2 son **WARNING** (bugs funcionales), 8 son **SUGGESTION** (densidad/pulido). La app es usable en ≥400px; objetivo: experiencia fluida en 390px (iPhone SE, Android compactos).

---

## Issues Priorizados

### P0 — Bugs funcionales (must fix)

| # | Issue | Archivo/Línea | Fix |
|---|-------|---------------|-----|
| 1 | **✅ Navegación inferior móvil** — las 4 secciones no cabían en el topbar y requerían desplazamiento | `index.html` (CSS `.mode-switch`) | Implementado: navbar inferior fija con 4 secciones a ancho igual, indicador activo, `safe-area-inset-bottom` y espacio reservado. El topbar de escritorio se conserva |
| 2 | **Modal jugador recortado** — `max-width: 470px` gana a `calc(100vw - 24px)` | `index.html:1356-1357` (CSS `.player-modal-card`) | Cambiar a `max-width: min(470px, calc(100vw - 24px))` |

### P1 — Densidad/Layout (high impact)

| # | Issue | Archivo/Línea | Fix |
|---|-------|---------------|-----|
| 3 | **Mercado filters bar** — Buscador pierde prominencia al colapsar 6→3→2→1 cols | `index.html:1150-1164` (CSS `.filtros-bar`) | `grid-template-columns: 1fr` siempre en móvil; buscador full-width, selects apilados |
| 4 | **Comparador header** — 3 líneas en móvil (título + counter + 2 botones) | `index.html:1517-1565` (HTML/CSS `.cmp-header`) | Mobile: flex-wrap + gap reducido; botones `btn-mini` |
| 5 | **✅ LaLiga tabs** — el scroll lateral tenía poco ancho disponible junto al selector General/Casa/Visitante | `index.html` (CSS `.laliga-head`) | Implementado: título, selector y pestañas en filas separadas; las pestañas ocupan todo el ancho disponible y conservan el scroll lateral |
| 6 | **✅ Telegram banner** — podía tapar contenido y no se podía descartar | `index.html` (CSS/markup `.tg-banner`) | Implementado: botón `×` accesible; se oculta solo hasta refrescar la página y permanece en el flujo para no tapar contenido ni la navbar |

### P2 — Pulido (medium impact)

| # | Issue | Archivo/Línea | Fix |
|---|-------|---------------|-----|
| 7 | **Quick presets** — "Chollos (< 10M €)" wrapea mal | `index.html:1896-1924` (CSS `.quick-presets`) | Mobile: solo iconos + tooltip (`title`) o truncar texto |
| 8 | **Calculadora inputs** — Formulario alto, sin modo colapsado | `index.html:509-516` (CSS `.campos-grid`) | Añadir `details/summary` por sección o `fieldset` colapsable |
| 9 | **Mercado tabla** — Sin indicador de scroll horizontal | `index.html:1197-1204` (CSS `.listado-table-wrap`) | `::-webkit-scrollbar` custom + shadow gradient `background: linear-gradient(90deg, transparent, var(--bg))` |
| 10 | **Jornada match cards** — "Ver alineaciones →" wrapea a 2 líneas | `index.html:1962-1985` (CSS `.ll-match-card`) | Mobile: texto → icono 🡒 + `white-space: nowrap` |

### P3 — Deprecation (low)

| # | Issue | Archivo/Línea | Fix |
|---|-------|---------------|-----|
| 11 | `<meta name="apple-mobile-web-app-capable" content="yes">` deprecated | `index.html:18` | Cambiar a `<meta name="mobile-web-app-capable" content="yes">` |

---

## Dependencias y Orden de Ejecución

```
P0.1 (Topbar) ──┐
P0.2 (Modal)    ├───> P1.3 (Filters) ──┐
                │                       │
P1.4 (CmpHdr) ──┤                       ├──> P1.6 (Telegram)
P1.5 (LLHdr) ───┘                       │
                                        ▼
P2.7 (Presets) ──┐                  Validation
P2.8 (Calc) ─────┤
P2.9 (Table) ────┤
P2.10 (Match) ───┘
P3.11 (Meta) ───────────────────────────> Done
```

- P0 son independientes → hacer primero
- P1 comparten CSS en `.topbar`, `.filtros-bar`, `.laliga-head` → agrupar
- P2 son aislados por componente → paralelos
- P3 trivial → último

---

## Criterios de Validación (Definition of Done)

| Test | Viewport | Expected |
|------|----------|----------|
| Navbar móvil | 390px | Las 4 secciones están visibles y accesibles sin scroll; la sección activa se distingue y la barra no tapa contenido |
| Topbar escritorio | 1200px | Se conserva el topbar actual y el grid estable |
| Modal jugador | 390px | Modal 100% visible, sin recorte lateral; close button accesible |
| Mercado filtros | 390px | Buscador full-width; selects apilados; preset pills 1 línea |
| Comparador | 390px | Header ≤ 2 líneas; tabla scroll horizontal con métrica sticky |
| LaLiga | 390px | Pestañas debajo de General/Casa/Visitante; scroll lateral ocupa el ancho disponible |
| Telegram | 390px | Banner no tapa contenido, se puede descartar con `×` y reaparece al refrescar |
| Calculadora | 390px | Secciones colapsables; formulario más compacto |
| Meta tag | — | Sin warning en consola |

---

## Riesgos / Notas

- **CSS único en `index.html`** — cambios aislados con `@media (max-width: 390px)` o `@media (max-width: 480px)` para no afectar desktop
- **Zero layout shift** — cualquier cambio en topbar/header debe mantener `grid-template-columns: 1fr auto 1fr` en desktop
- **Escape HTML** — cualquier tooltip/title nuevo debe usar `escapeHTML` existente
- **No nuevas dependencias** — solo CSS vanilla

---

## Entregable

Ejecutar en orden P0 → P1 → P2 → P3. Cada fix: editar `index.html` (CSS + HTML si aplica), test manual en 390px y 1200px, commit atómico por fix.