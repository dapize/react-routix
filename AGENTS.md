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
- Tamaño: ~10.9 kB gzipped. Tests: **36 archivos, 691 pruebas**. Cobertura: statements 99.29% · branches 95.1% · functions 99.19% · lines 99.87%.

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
3. **`segments.ts`** (`helpers/segments/`) — `tryMatchSegments` (matching por segmento contra el pathname
   encodeado, decodificando cada segmento al comparar/capturar; el wildcard solo es válido como último segmento)
   y `buildConsumed` (reconstruye el string consumido preservando segmentos vacíos). La gramática de patrones
   (`parsePattern`) y los helpers de encode/decode viven en `@helpers/pathPattern` (fuente única de verdad).
4. **`Routes.tsx`** anida providers (`MatchesContext`, `RoutesContext`, `ParamsContext`, `OutletContext`) y
   envuelve el elemento en `RouterErrorBoundary` cuando la ruta tiene `errorElement`.

`<Route>` es un componente "fantasma" (devuelve `null`); solo existe para declarar configuración.

### 3.4 Contextos

`src/contexts/`: `BlockerRegistryContext`, `LocationStoreContext`, `MatchesContext` (cadena de matches),
`NavigatorContext` (la función `navigate`), `OutletDataContext` (valor de `<Outlet context>`, con sentinel),
`ParamsContext`, `RouteErrorContext`, `RoutesContext` (provee `params` + `routeBase`; también define `OutletContext`).

---

## 4. Decisiones de diseño clave (NO cambiar sin entenderlas)

### 4.1 Modelo "match-encoded / decode-params" del pathname

`Location.pathname` está **percent-encodeado** (como `window.location`); `search` y `hash` también. El matcher
parte el pathname **encodeado** por `/` literal (preservando segmentos vacíos) y **decodifica cada segmento** al
comparar/capturar (`decodePathParam` = `safeDecode`). Consecuencias:

- Un param dinámico (`:id`) captura un segmento encodeado y lo devuelve **decodificado**: puede contener `/`
  (`%2F` → `/`) y puede ser vacío (barra final).
- `//` y slash final se **preservan** en el pathname (los segmentos vacíos no se filtran); los **patrones** sí se
  normalizan (`parsePattern` usa `filter(Boolean)`).
- Los literales Unicode (`path="niño"`) siguen matcheando: se compara `decodePathParam(segmentoDelPathname)`
  contra el literal.
- `useLocation().pathname` es encodeado; `useParams`/`matchPath` devuelven params decodificados; `useMatches` y
  `MatchRecord.pathname` son encodeados. `consumed`/`pathnameBase` de `matchPath` son encodeados, `params` no.

### 4.2 Gramática de rutas

- `:nombre` → segmento dinámico (un segmento). El nombre es **todo** lo que sigue a `:` (p. ej. `:id.json` → param `"id.json"`).
- `*` → splat (solo válido como **último** segmento; captura cero o más segmentos unidos por `/`).
- Cualquier otra cosa → segmento estático literal.
- No hay segmentos opcionales (`:id?`) ni `caseSensitive`.

### 4.3 `generatePath` — el inverso de `matchPath`

`src/helpers/generatePath/`. Interpola params en un patrón usando la gramática compartida (`parsePattern`) y
`encodePathParam` (ambos de `@helpers/pathPattern`):
- Params dinámicos se percent-encodean con semántica RFC 3986 §3.3: escapa `/ ? # %` y no-ASCII, pero
  **preserva** `$ & + , ; = : @` (que `encodeURIComponent` sobre-escapa).
- Splat se encodea por segmento preservando `/`.
- Es el **inverso exacto** de `matchPath`: ya **no lanza** por valor **vacío** (produce barra final que round-tripea)
  ni por `/` (se encodea `%2F`). Solo lanza `Missing ":name" param` cuando falta un param requerido.
- Tipos: `PathParam<Path>` (unión de nombres) y `GeneratePathParams<Path>` (params requeridos + splat opcional +
  extras permitidos). Usa `type` (no `interface`) porque son tipos derivados (condicionales + mapped types).

### 4.4 `useBlocker` / `useBeforeUnload` — detección de aridad

El callback `shouldBlock` puede ser `boolean | () => boolean | ((ctx: BlockerContext) => boolean)`.
La librería decide si recibe `BlockerContext` **inspeccionando cuántos parámetros declara** (`isContextAwareBlocker`).
Un callback sin params se invoca sin argumentos; uno con un param recibe el contexto.

### 4.5 Resolución relativa

`resolvePath(to, fromPathname)` y el prop `relative: "route" | "path"` en `Link`/`NavLink`/`Navigate`/`useNavigate`.
`"route"` (default) resuelve contra la jerarquía de rutas (`routeBase` del `RoutesContext`), `"path"` contra el
pathname completo. `pathnameBase`/`routeBase` se calculan por conteo de segmentos estáticos (`staticCount` del
matcher), no por sufijo de string. `Link`/`useNavigate`/`Navigate` usan `resolvePath` **sin encodear** `to` (el
browser normaliza al hacer `pushState`); `NavLink` normaliza el `to` resuelto con `encodePathname` (idempotente, de
`@helpers/pathPattern`) para compararlo contra el `pathname` encodeado en `isActive`. `to` y los valores de params
se tratan como **decodificados**, pero `encodePathname` es idempotente: un `to` ya encodeado (salida de
`generatePath`) no se doble-encodea.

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

1. **Modelo match-encoded (resuelto)**. Migrado al modelo "match-encoded / decode-params" (React Router v7):
   `Location.pathname` es encodeado, los params se decodifican al capturar, `/` en params está habilitado y
   `//`/slash final se preservan. Ver §4.1.

2. **Gramática unificada (resuelta)**. `parsePattern`, `encodePathParam`/`decodePathParam`, `splitPathname`/
   `joinSegments` y `encodePathname` viven en `@helpers/pathPattern` (fuente única de verdad); el matcher
   (`segments.ts`) y `generatePath` los consumen.

3. `generatePath("/usuarios/:id")` **sin** segundo argumento compila (default `{}`) pero lanza en runtime
   (`Missing ":id" param`) — comportamiento heredado de la firma con default, igual que React Router.

---

## 7. Harness E2E (demo)

Hay un demo autocontenido en un repo aparte (nombre interno `react-navix-e2e`):
- Vite + React 18 + Tailwind + Playwright. Repo git (throwaway).
- **Aliasea `react-navix` directo al source** (`../react-navix/src/index.ts`), así los tests E2E corren contra
  el código vivo, no contra `dist`.
- 4 entry points: `index.html` (BrowserRouter), `hash.html` (HashRouter), `basename-browser.html`, `basename-hash.html`.
- 20 specs Playwright en `__tests__/` (254 pruebas). Es el **criterio de aceptación** para refactors: si un
  refactor del matcher no mantiene `pnpm test` del demo en verde, rompió el contrato público.
- El spec `__tests__/unicode-decoding.spec.ts` fija el comportamiento de `pathname` **encodeado** (con params
  decodificados); `__tests__/encoded-params.spec.ts` cubre params que contienen `/` (`%2F`).

---

## 8. Checklist antes de dar por terminado un cambio

1. `pnpm typecheck` — sin errores.
2. `pnpm test` — suite completa en verde (691 tests).
3. `pnpm lint` — sin errores ni warnings (el `$schema` de `biome.json` debe apuntar a la versión del CLI instalado).
4. `pnpm build` — compila y el bundle no creció desmedidamente (~10.9 kB gzipped).
5. Si tocás API pública o tipos: actualizá `src/index.ts`, `README.md` y `README_ES.md` (siempre ambos idiomas),
   y — si aplica — el demo (`src/pages/docs/Utilidades.tsx` + `src/pages/UtilsTest/UtilsTest.tsx` + `__tests__/utils-edge-cases.spec.ts`).
6. No commitees `dist/` ni `coverage/`.
