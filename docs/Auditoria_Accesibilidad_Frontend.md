# Auditoría de accesibilidad y calidad del frontend

Resultados de la Fase 5 del rediseño (diciembre de 2026). Las herramientas están en `frontend/herramientas/` y se
pueden repetir en cualquier momento (ver `docs/Guia_de_Estilo_Frontend.md`).

## 1. Axe-core (`npm run auditar`)

Reglas WCAG 2.0/2.1/2.2 A y AA más buenas prácticas, con el navegador Edge controlado por Playwright. Se auditan
las 7 pantallas (acceso, 404, panel, clientes, documentos, vencimientos, reportes) en escritorio (1440 px) y móvil
(390 px), los tres diálogos abiertos y el menú móvil abierto: **21 estados, 0 violaciones** (ninguna seria o crítica,
tampoco menores). Además la misma corrida verifica que la consola no tenga errores ni avisos (incluidas violaciones de
la CSP) y que no haya peticiones a otros hosts.

## 2. Lighthouse (`npm run lighthouse`)

Con la sesión iniciada, escritorio y móvil, sin limitación artificial de red. Umbrales exigidos: accesibilidad ≥ 95 y
buenas prácticas ≥ 90.

| Pantalla | Accesibilidad | Buenas prácticas | SEO |
|---|---|---|---|
| Acceso (`index.html`) | 100 | 100 | 90 |
| Panel principal | 100 | 100 | 90 |
| Clientes | 100 | 100 | 90 |
| Expedientes y documentos | 100 | 100 | 90 |
| Calendario tributario | 100 | 100 | 90 |
| Reportes | 100 | 100 | 90 |

Los valores son iguales en escritorio y móvil. El SEO queda en 90 porque las pantallas no llevan `meta description`;
es un sistema interno con inicio de sesión y no se publica en buscadores, así que no se añadió.

## 3. Guías de interfaz web de Vercel (revisión por pantalla)

Se revisaron las 7 pantallas y sus hojas de estilo y scripts contra las guías. Hallazgos corregidos:

- Textos de carga y de acción en curso con puntos suspensivos escritos como `…` (Cargando…, Guardando…, Ingresando…).
- Se eliminó `:focus { outline: none }`: el foco visible lo da `:focus-visible` en todos los controles (solo `<main>`
  queda sin contorno, porque recibe el foco por programa desde "Saltar al contenido" y no es un control).
- `scroll-padding-top` para que la barra superior fija no tape el elemento enfocado.
- `touch-action: manipulation` y sin destello gris al tocar en el móvil.
- `overscroll-behavior: contain` en diálogos y menú móvil.
- `color-scheme: light` y `theme-color` coherente con el fondo; `<select>` con fondo y color explícitos.
- Fechas con `Intl.DateTimeFormat` (`formatearFecha`, p. ej. "12 dic 2026") en vez de mostrar el valor ISO crudo.
- Nombre de la marca con `translate="no"`.
- El foco automático del campo Usuario solo ocurre con puntero preciso (escritorio): en el móvil abría el teclado
  antes de ver la pantalla.
- Enlace de la marca en la barra móvil de 40 px a 44 px.

Reglas de las guías que **no** se aplican por decisión explícita: títulos y botones en "Title Case" (el español usa
mayúscula solo inicial) y `placeholder` terminado en "…" (los ejemplos "Ej. …" ya muestran el patrón).

## 4. Comprobaciones manuales

- **Orden de foco:** enlace "Saltar al contenido" → barra lateral → contenido → botones de cada tarjeta; en los
  diálogos el foco queda atrapado, `Escape` los cierra y el foco vuelve al botón que los abrió.
- **Objetivos táctiles:** en móvil todos los controles visibles miden al menos 44 × 44 px (medido con Playwright en las
  6 pantallas; el único incumplimiento, el enlace de la marca, se corrigió).
- **Movimiento reducido:** con `prefers-reduced-motion` se anulan transiciones y animaciones (`css/base.css`).
- **Contraste:** `npm run contraste` verifica con las variables reales del CSS que todos los pares texto/fondo
  cumplen WCAG AA (4,5:1 texto, 3:1 componentes).
- **Zoom:** el viewport no bloquea el zoom (`user-scalable` y `maximum-scale` no se usan).
