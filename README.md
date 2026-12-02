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

`src/mock/seed.ts`: 30 productos de un bar del norte argentino — Quilmes, Andes Origen,
Patagonia, Schneider, Imperial y Ortuzar por unidad, fernet (y el combo con Coca-Cola),
whisky, vodka, gin, ron y tequila de barra, torrontés y Malbec de Cafayate para la cava,
mixers (Coca-Cola, Sprite, tónica, Paso de los Toros, guaraná, sifón de soda, Red Bull)
e insumos — con 5 ubicaciones (barra, terraza, depósito, cava, freezer) y unas dos
semanas de ventas. Algunos productos quedan a propósito en cero o en su mínimo para que
las alertas de stock tengan algo que mostrar.

La demo maneja **dos precios por producto**: el de compra y el de venta. No hay precio
mínimo ni edición del precio al cobrar: la venta sale siempre al precio de venta, y el
mock rechaza cualquier intento de cobrar otro valor (el mínimo que exigen los decoders del
producto se responde siempre igual al precio de venta).

Los importes están en **centavos de peso argentino** y se muestran como `$ 52.000,00`:
símbolo del peso, separador de miles y coma decimal. El producto original está pensado
para bolivianos (`Bs`), así que el símbolo y el agrupado los aplica el vendoring
(`rewireDemoCurrency()` en `scripts/sync-velay.mjs`), no una edición a mano del código
de Velay. Los campos de entrada siguen trabajando sin agrupar (`52000,00`) para que el
parser acepte lo que se teclea.

## Fotos de productos

Cada producto tiene una foto real de su marca. Vienen de Wikimedia Commons (licencias CC
y dominio público, con autoría en [`PHOTO-CREDITS.md`](PHOTO-CREDITS.md)), se normalizan
a JPEG de 360 px y se commitean como binarios en `src/mock/photos/<SKU>.jpg`: la demo
publicada no depende de la red ni de un servicio de imágenes.

`src/mock/photos.generated.ts` es el índice generado: una entrada
`new URL("./photos/CER-001.jpg", import.meta.url)` por producto, que Vite resuelve a la
URL de un asset con hash y tsx a una `file:` URL. La base64 que exigen los comandos se
codifica en runtime, una vez por SKU, en `src/mock/photos.ts`, así que las fotos se
revisan como imágenes en vez de como una cadena enorme.

Se responden por los mismos comandos que usa el escritorio
(`sales_product_image_thumbnail_command`, `sales_product_image_original_command`,
`catalog_product_image_thumbnail_command`), así que las pantallas reciben un `data:` URL
igual que en producción y ninguna queda con el cartel "Sin imagen".

```bash
npm run photos             # regenera las que falten (cachea en .cache/)
npm run photos -- --fresh  # vuelve a bajar todas
```

Si hace falta sumar un producto, agregá su fila en `PHOTOS` dentro de
`scripts/fetch-drink-photos.mjs` con el título exacto del archivo en Commons y volvé a
correr `npm run photos`.

## Cómo se extrajo el frontend

`scripts/sync-velay.mjs` copia `src/ui` y `src/commands` desde el repo de Velay a
`vendor/velay/`, sin tests, y reescribe el import de `@tauri-apps/api/core` hacia
`src/mock/core.ts`: esa es la frontera nativa completa. En la misma pasada cambia la
marca de la barra lateral (SPELLWARE) y la moneda (`$` en pesos argentinos). Velay nunca
se modifica, y si un ancla deja de coincidir el sync falla en vez de mostrar algo
equivocado.

```bash
node scripts/sync-velay.mjs --rewire-only     # reaplica marca y moneda sin leer Velay
```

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
