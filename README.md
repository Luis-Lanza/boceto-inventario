# Velay — demo web para clientes

El frontend de **Velay** (la app de escritorio de inventario y ventas) corriendo en el
navegador, con datos de ejemplo de un bar/discoteca. Es un **boceto comercial**: no
hay backend, no hay base de datos y nada de lo que se haga queda guardado.

**Demo publicada:** <https://luis-lanza.github.io/boceto-inventario/>

- Mismas pantallas, mismo CSS y mismos flujos que el producto real: el código de la
  interfaz es el de Velay, sin reescribir.
- Lo único que cambia es la capa nativa: la app de escritorio habla con Rust/SQLite por
  IPC de Tauri, y acá esa misma frontera responde desde un almacén en memoria.
- La marca de la barra lateral dice **SPELLWARE**: se reescribe en el vendoring
  (`DEMO_BRAND` en `scripts/sync-velay.mjs`), no editando el código del producto.

## Correr

```bash
npm install
npm run dev        # http://127.0.0.1:5174
```

Build estático (para mostrar desde cualquier hosting o un pendrive):

```bash
npm run build      # deja dist/
npm run preview    # sirve dist/ en http://127.0.0.1:4173
```

`dist/` es estático: se puede publicar en Netlify, Vercel, GitHub Pages o abrir con
cualquier servidor de archivos. No necesita variables de entorno ni servicios.

La copia publicada se arma sola: cada push a `main` dispara
`.github/workflows/pages.yml`, que compila con `--base=/boceto-inventario/` y sube
`dist/` a GitHub Pages. Ese `--base` es obligatorio para un *project page*, porque el
sitio vive bajo `/boceto-inventario/`; en local el base sigue siendo `/`.

## Qué se puede mostrar

| Pantalla | Qué hace en la demo |
| --- | --- |
| Métricas | Totales del día y del mes, más vendidos, medios de pago, ventas recientes y alertas de stock |
| Ventas | Buscar productos, armar el carrito, revisar y cobrar en efectivo o QR |
| Inventario | Listado con filtros, ingreso de mercadería y conteo físico |
| Catálogo | Productos y categorías, edición de metadatos, precios, imágenes y ubicaciones |
| Alta de productos | Crear categorías y productos con sus campos |
| Historial de ventas | Ventas del período, detalle, devoluciones y anulaciones |
| Reportes | Registro de movimientos y ganancia bruta, con paginación |
| Copia y restauración | Flujo de respaldo simulado (no toca archivos reales) |

Todo lo que se confirma durante la recorrida (una venta, un ingreso de stock, una
devolución) impacta de verdad en las métricas, el historial y los reportes de la
sesión. Al recargar la página, o con el botón **Reiniciar**, vuelve al estado inicial.

## Datos de ejemplo

`src/mock/seed.ts`: 30 productos de bar (whisky, vodka, gin, ron, tequila, cerveza,
vinos, espumantes, mixers e insumos), 5 ubicaciones (barra, terraza, depósito, cava,
freezer) y unas dos semanas de ventas. Algunos productos quedan a propósito en cero o
en su mínimo para que las alertas de stock tengan algo que mostrar.

Los importes están en **centavos** y la interfaz los muestra en **Bs**, que es la
moneda del producto. Si la demo va para un cliente de otra plaza, es el único detalle
de copy a revisar (`formatBs` en las pantallas del producto).

## Cómo se extrajo el frontend

`scripts/sync-velay.mjs` copia `src/ui` y `src/commands` desde el repo de Velay a
`vendor/velay/`, sin tests, y reescribe el import de `@tauri-apps/api/core` hacia
`src/mock/core.ts`. Esa reescritura es la única modificación: es la frontera nativa
completa. Velay nunca se modifica.

```bash
npm run sync:velay                          # usa /home/luis/velay/ventas_inventario
VELAY_ROOT=/ruta/a/ventas_inventario npm run sync:velay
```

Después de sincronizar, correr los tests: si Velay cambió un contrato, el decoder
correspondiente va a rechazar la respuesta del mock y la pantalla lo va a mostrar.

## Tests

```bash
npm test
```

Montan la `App` real contra el mock en jsdom y verifican que las ocho pantallas
rendericen datos, que ninguna llame a un comando sin ruta, y que una venta confirmada
aparezca en el historial y mueva las métricas.

`scripts/probe-screens.ts` es el diagnóstico rápido cuando algo se rompe:

```bash
npx tsx --import ./test/dom.ts scripts/probe-screens.ts
```

Lista qué muestra cada pantalla y qué comandos quedaron sin ruta.
