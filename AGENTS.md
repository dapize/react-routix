# AGENTS.md

Guía de referencia para trabajar en **react-navix** — un router para React ligero y sin dependencias
(ni `react-router` ni nada similar; solo `react` como peer). Antes de tocar código, leé esto: contiene
la arquitectura, las convenciones y las decisiones de diseño que no son evidentes mirando los archivos.

---

## 1. Qué es

- Router declarativo para React 18/19, escrito 100% en TypeScript, ESM, tree-shakeable (`sideEffects: false`).
- API pública (ver `src/index.ts`):
  - **Componentes**: `BrowserRouter`, `HashRouter`, `MemoryRouter`, `Link`, `NavLink`, `Navigate`, `Outlet`, `Route`, `Routes`, `ScrollRestoration`.
  - **Hooks**: `useBeforeUnload`, `useBlocker`, `useInRouterContext`, `useLocation`, `useMatches`, `useNavigate`, `useOutletContext`, `useParams`, `useResetErrorBoundary`, `useRouteError`, `useSearchParams`.
  - **Utilidades**: `matchPath`, `resolvePath`, `generatePath`.
  - **Tipos exportados**: `Location`, `NavigateFunction`, `NavigateOptions`, `MatchResult`, `MatchPathOptions`, `MatchRecord`, `Blocker`, `BlockerContext`, `BlockerAction`, `BlockerFunction`, `PathParam`, `GeneratePathParams`, `SearchParamsInput`, `UseSearchParamsReturn`, y los `*Props` de cada componente.
- Tamaño: ~10.6 kB gzipped. Tests: **36 archivos, 657 pruebas**. Cobertura: statements 99.29% · branches 95.14% · functions 99.17% · lines 99.87%.

## 2. Stack y tooling

| Área | Herramienta | Notas |
|---|---|---|
| Lenguaje | TypeScript estricto | `verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`, `moduleResolution: bundler`, target es2023 |
| Build | **tsdown** | entry `src/index.ts` → `dist/index.mjs` + `dist/index.d.mts`. Plugin `pure-create-context` inyecta `/* @__PURE__ */` en `createContext` para tree-shaking |
| Tests | **Vitest** + jsdom | `vitest.config.ts` define los alias; `setupFiles: testSetup.ts` |
| Lint/format | **Biome** | tabs, comillas dobles, `lineWidth: 140`; `noExplicitAny` en error |
| Package manager | pnpm | Node >= 24 |
| React | peer `^18.3 \|\| ^19` | el proyecto dev usa React 19 + `@types/react@19` |

### Alias de imports (obligatorios)

Definidos en `tsconfig.json`, `vitest.config.ts` y `tsdown.config.ts` (los tres deben mantenerse en sincronía):

```
@components/*  → src/components/*
@hooks/*       → src/hooks/*
@contexts/*    → src/contexts/*
@helpers/*     → src/helpers/*
@stores/*      → src/stores/*
@utils/*       → src/utils/*
```

### Comandos

```bash
pnpm test            # vitest run (suite completa)
pnpm test:watch      # vitest en modo watch
pnpm typecheck       # tsc --noEmit
pnpm lint            # biome check --error-on-warnings
pnpm check           # biome check (sin errores por warnings)
pnpm check:fix       # biome check --write
pnpm build           # tsdown
pnpm dev             # tsdown --watch
pnpm test:coverage   # vitest + reporte de cobertura (text + html en coverage/)
```

`prepublishOnly` corre `typecheck && test && build`. **No se commitea `dist/`** (gitignored).

---

## 3. Arquitectura

Tres capas, de abajo hacia arriba:

### 3.1 Stores (estado sin React)

- `src/stores/location` — store observable con patrón `useSyncExternalStore`:
  `createLocationStore(initial, prefix)` → `{ getSnapshot, subscribe, setLocation, prefix }`.
  `setLocation` hace dedupe por igualdad de campos (`pathname`, `search`, `hash`, `state`, `key`).
  El `prefix` es el prefijo de los `href` de los anchors: BrowserRouter usa el `basename` (ej. `"/app"`),
  HashRouter incluye el separador (`"#/app"`).
- `src/stores/blockers` — `createBlockerRegistry()` → `{ register, unregister, check }`.
  `check(target, location, options, action)` itera los blockers registrados; si alguno bloquea,
  llama su `onBlock` y devuelve `true`.

### 3.2 Routers

`BrowserRouter`, `HashRouter` y `MemoryRouter` son la misma estructura:
1. Crean el `LocationStore` (una sola vez, con `useRef`) a partir del location inicial.
2. Crean el `BlockerRegistry`.
3. Definen `navigate(to, options)`: resuelve rutas relativas → chequea blockers → actualiza `history` + store.
4. Proveen **tres contextos**: `BlockerRegistryContext`, `LocationStoreContext`, `NavigatorContext`.

Detalles específicos:
- **BrowserRouter**: escucha `popstate`; usa `idx` + `key` en `history.state` para detectar back/forward y
  bloquearlos (`type: "delta"`). Si un pop es bloqueado, revierte con `history.go(delta)`.
- **HashRouter**: igual pero escucha `popstate` + `hashchange` (con timer de macrotask para evitar updates
  duplicados — ver comentario en el archivo). El location vive dentro del hash (`#/ruta`).
- **MemoryRouter**: historial en memoria (`HistoryEntry[]`), sin `window`. Usado en tests.

### 3.3 Matching de rutas (el núcleo)

Pipeline de `<Routes>` (`src/components/Routes/`):

1. **`compileRoutes(children)`** (`helpers/compile/compile.ts`) — recorre los hijos `<Route>` y los clasifica
   en un `RouteBucket` por primer segmento: `static` (Map por valor), `dynamic` (array), `wildcard` (array),
   `empty` (index/layout), `absolute` (rutas con `/` inicial). Calcula `specificity` (static=3, dynamic=2,
   wildcard=0) y `definitionOrder` para desempate.
2. **`matchRoute(pathname, bucket, parentBasePath)`** (`helpers/match/match.ts`) — parte el `pathname` en
   segmentos, compara contra el bucket y el `parentBasePath` heredado, y devuelve el mejor candidato
   (orden por `specificity` desc, luego `definitionOrder` asc).
3. **`segments.ts`** (`helpers/segments/`) — `parseSegments` (path → `{type:"static"|"dynamic"|"wildcard", value}`),
   `tryMatchSegments` (matching por segmento, el wildcard solo es válido como último segmento),
   `buildConsumed` (reconstruye el string consumido).
4. **`Routes.tsx`** anida providers (`MatchesContext`, `RoutesContext`, `ParamsContext`, `OutletContext`) y
   envuelve el elemento en `RouterErrorBoundary` cuando la ruta tiene `errorElement`.

`<Route>` es un componente "fantasma" (devuelve `null`); solo existe para declarar configuración.

### 3.4 Contextos

`src/contexts/`: `BlockerRegistryContext`, `LocationStoreContext`, `MatchesContext` (cadena de matches),
`NavigatorContext` (la función `navigate`), `OutletDataContext` (valor de `<Outlet context>`, con sentinel),
`ParamsContext`, `RouteErrorContext`, `RoutesContext` (provee `params` + `routeBase`; también define `OutletContext`).

---

## 4. Decisiones de diseño clave (NO cambiar sin entenderlas)

### 4.1 Modelo "decode-first" del pathname

`Location.pathname` está **decodificado** (`safeDecode` en `extractLocationFromPathname`/`...FromHash`).
`search` y `hash` se mantienen **percent-encodeados** (como `window.location`). Esto es lo que permite que
rutas con Unicode (`ñ`, emoji, CJK) matcheen contra literales, y está documentado como feature en el README.

**Consecuencia importante**: el matcher parte el pathname **ya decodificado** por `/`. Por lo tanto:
- Un param dinámico (`:id`) captura **un solo segmento**; nunca puede contener `/` (el `%2F` ya se perdió al decodificar).
- `//` y slash final se colapsan (segmentos vacíos filtrados por `filter(Boolean)`).

### 4.2 Gramática de rutas

- `:nombre` → segmento dinámico (un segmento). El nombre es **todo** lo que sigue a `:` (p. ej. `:id.json` → param `"id.json"`).
- `*` → splat (solo válido como **último** segmento; captura cero o más segmentos unidos por `/`).
- Cualquier otra cosa → segmento estático literal.
- No hay segmentos opcionales (`:id?`) ni `caseSensitive`.

### 4.3 `generatePath` — el inverso de `matchPath`

`src/helpers/generatePath/`. Interpola params en un patrón:
- Params dinámicos se percent-encodean con semántica RFC 3986 §3.3 (`encodePathParam`): escapa `/ ? # %`
  y no-ASCII, pero **preserva** `$ & + , ; = : @` (que `encodeURIComponent` sobre-escapa).
- Splat se encodea por segmento preservando `/`.
- **Lanza error** (a propósito) si un valor de param dinámico es **vacío** o contiene `/` — porque no pueden
  hacer round-trip con el matcher (ver 4.1). Usá splat para valores multi-segmento.
- Tipos: `PathParam<Path>` (unión de nombres) y `GeneratePathParams<Path>` (params requeridos + splat opcional +
  extras permitidos). Usa `type` (no `interface`) porque son tipos derivados (condicionales + mapped types).

### 4.4 `useBlocker` / `useBeforeUnload` — detección de aridad

El callback `shouldBlock` puede ser `boolean | () => boolean | ((ctx: BlockerContext) => boolean)`.
La librería decide si recibe `BlockerContext` **inspeccionando cuántos parámetros declara** (`isContextAwareBlocker`).
Un callback sin params se invoca sin argumentos; uno con un param recibe el contexto.

### 4.5 Resolución relativa

`resolvePath(to, fromPathname)` y el prop `relative: "route" | "path"` en `Link`/`NavLink`/`Navigate`/`useNavigate`.
`"route"` (default) resuelve contra la jerarquía de rutas (`routeBase` del `RoutesContext`), `"path"` contra el
pathname completo. `getRouteResolutionBase` quita el sufijo del splat del `consumed` para hallar la base de ruta.

---

## 5. Convenciones de código

### Estructura por feature

Cada feature vive en su carpeta con estos archivos:

```
src/<capa>/<Nombre>/
├── <Nombre>.tsx|ts       # implementación
├── <Nombre>.types.ts     # tipos (opcional)
├── <Nombre>.helpers.ts   # helpers puros extraídos (opcional, + su .test.ts)
├── <Nombre>.test.tsx|ts  # tests
└── index.ts              # re-exports (públicos aquí; luego se re-exportan en src/index.ts)
```

- `interface` para shapes de objeto; `type` para uniones, funciones y tipos derivados.
- Los helpers puros se extraen a `*.helpers.ts` para poder testearlos sin renderizar React.

### Orden de imports (Biome `organizeImports`)

Grupos separados por línea en blanco: `node:*` → builtins → `react`/`react-dom` → paquetes externos →
(blank) → `@utils/**`, `@helpers/**`, `@stores/**`, `@contexts/**`, `@hooks/**`, `@components/**`.
Los imports relativos (`./x`) van en su propio grupo.

### Formato y estilo

- Tabs (ancho 2), comillas dobles, `lineWidth: 140`.
- Nombres de tests: `"Should <comportamiento> When <condición>"`.
- `describe` anidados por contexto.
- **Comentarios**: solo lo **no obvio** (el *porqué*, no el *qué*). No documentes lo que un dev senior lee solo
  mirando el código. (El usuario pidió esto explícitamente.)
- Sin `any` (Biome lo marca error). `@ts-expect-error` con descripción corta para fijar contratos de tipos.

### Tests

- `test-utils.tsx` exporta un `render` que mockea los providers (location, navigate, blockerRegistry, routeBase, params).
  Devuelve `{ store, navigate, blockerRegistry }` además del resultado de RTL.
- Para helpers puros, tests unitarios simples sin React (ver `src/helpers/*/*.test.ts`).
- Cobertura por archivo: apuntar a 100% en lo nuevo; la suite global ronda 99%.

---

## 6. Limitaciones conocidas y trabajo pendiente

1. **Modelo decode-first (el más importante)**. Por 4.1, `:id` no puede capturar `/` y `//`/slash final se
   normalizan. Hay un **refactor planificado** para migrar al modelo "match-encoded / decode-params" (el de
   React Router v7): matchear contra el pathname encodeado y decodificar cada param al capturarlo. Esto:
   - habilita `/` en params (y `generatePath` dejaría de lanzar en `/`),
   - preserva `//` y slash final,
   - requiere decidir el contrato público de `Location.pathname` (¿decodificado o encodeado?).
   Toca `location` (store + 3 helpers de extracción), `segments.ts`, `matchRoute`, `matchPath`, `Routes.tsx`,
   `useMatches`, `stripBasename` y gran parte de los tests. **No es un ajuste de `generatePath`; es proyecto aparte.**

2. **Duplicación de gramática**. `parseSegments` (matcher) y `generatePath` implementan la misma gramática de
   segmentos por separado. Hoy están en sincronía; unificarlas (extraer a una capa baja compartida) es el paso
   natural si la gramática cambia (p. ej. al agregar segmentos opcionales).

3. `generatePath("/usuarios/:id")` **sin** segundo argumento compila (default `{}`) pero lanza en runtime
   (`Missing ":id" param`) — comportamiento heredado de la firma con default, igual que React Router.

---

## 7. Harness E2E (demo)

Hay un demo autocontenido en `C:\Users\cube\Desktop\demo` (nombre interno `react-navix-e2e`, ex "react-routix"):
- Vite + React 18 + Tailwind + Playwright. No es repo git (throwaway).
- **Aliasea `react-navix` directo al source** (`../react-navix/src/index.ts`), así los tests E2E corren contra
  el código vivo, no contra `dist`.
- 4 entry points: `index.html` (BrowserRouter), `hash.html` (HashRouter), `basename-browser.html`, `basename-hash.html`.
- 19 specs Playwright en `__tests__/` (249 pruebas). Es el **criterio de aceptación** para refactors: si el
  refactor del matcher (punto 6.1) no mantiene `pnpm test` del demo en verde, rompió el contrato público.
- El spec `__tests__/unicode-decoding.spec.ts` fija de facto el comportamiento actual (pathname decodificado):
  es el que más sensible va a ser a la decisión de `Location.pathname`.

---

## 8. Checklist antes de dar por terminado un cambio

1. `pnpm typecheck` — sin errores.
2. `pnpm test` — suite completa en verde (657 tests).
3. `pnpm lint` — sin errores ni warnings (el `$schema` de `biome.json` debe apuntar a la versión del CLI instalado).
4. `pnpm build` — compila y el bundle no creció desmedidamente (~10.6 kB gzipped).
5. Si tocás API pública o tipos: actualizá `src/index.ts`, `README.md` y `README_ES.md` (siempre ambos idiomas),
   y — si aplica — el demo (`docs/Utilidades.tsx` + `UtilsTest.tsx` + `__tests__/utils-edge-cases.spec.ts`).
6. No commitees `dist/` ni `coverage/`.
