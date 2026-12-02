# Velay demo — precio fijo: fuera el mínimo de venta y la edición de precio

La demo muestra hoy tres precios por producto (compra, venta y **mínimo de venta**) y deja
editar el precio unitario al cobrar. Se reduce a dos precios y la venta siempre sale al
precio de venta.

## Specs

- **S1** — El campo "precio mínimo de venta" no aparece en ninguna pantalla: alta de
  producto, edición de catálogo, ingreso de stock, detalle de producto, carrito y reportes.
  Quote: "se elimina precio minimo"
- **S2** — La venta no permite modificar el precio: cada línea se cobra al precio de venta
  del producto y no hay campo editable en el carrito ni en el checkout.
  Quote: "ya no se puede modificar precio ne la venta, solo se vende al precio de venta"
- **S3** — Quedan sólo dos precios por producto: precio de compra y precio de venta.
  Quote: "solo precio de venta y precio de compra"
- **S4** — Se aplica sólo a la demo: `vendor/velay` se sigue generando desde Velay con
  `scripts/sync-velay.mjs`, y el repositorio del producto no se toca.
  Quote: "Sólo la demo" (respuesta del usuario)
- **S5** — El contrato con los decoders del producto no se rompe: `vendor/velay/commands`
  exige `minimum_sale_price_centavos` en las respuestas de browse/detalle/alta y
  `captured_unit_price_centavos` en `confirm_sale`, así que la demo sigue enviando esas
  claves (el mínimo siempre igual al precio de venta), en vez de reescribir los decoders.

## Tasks

| ID | Spec | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1, S3, S5 | Mock sin piso: se elimina la derivación del mínimo en el seed, la validación de mínimo en catálogo/alta/stock y el chequeo `minimum_price_violation` al confirmar; las respuestas siguen enviando `minimum_sale_price_centavos` = precio de venta | `3155d3c` |
| T2 | S1, S3 | Reglas de vendoring que quitan el campo mínimo del diálogo de catálogo, del alta de producto, del diálogo de stock, del detalle de producto y de la línea del carrito | `5a1d5ad` |
| T3 | S2 | Reglas de vendoring que quitan el precio editable de la venta: el carrito cobra siempre el precio de venta y desaparecen el input, el "Mín.:" y los errores de precio | `5a1d5ad` |
| T4 | S1-S3 | Tests: ninguna pantalla muestra "Precio mínimo", el carrito no ofrece editar el precio y una venta cobra exactamente el precio de venta (aunque se intente mandar otro) | `5a1d5ad` |
| T5 | S1-S4 | README/docs, verificación (tests, tsc, build, probe) y revisión nativa | este commit |

## Log

**L1** (user, verbatim): "hay una opcion que es precio minimo de venta no? \n\nahora quiero no exista, que sea un precio fijo. tanto en el carrito, como al crear el producto, como en todo luegar. \n\nsolo precio de venta y precio de compra. \n\nvamos master nos ponemos al dia, mergamos todo y empezamos con esto"

**L2** (user decisions, verbatim): "se elimina precio minimo, y solo se usa el precio de venta, ya no se puede modificar precio ne la venta, solo se vende al precio de venta" / "Sólo la demo"

**L3** (evidence): el mínimo vive en 11 archivos de `vendor/velay/ui` (33 líneas), 3 de
`vendor/velay/commands` (23) y 8 de `src/mock` (22). Los decoders **exigen** la clave
(`catalog.ts:63,119,157,175`, `onboarding.ts:106`) y `confirm_sale` exige
`captured_unit_price_centavos` (`confirm-sale.ts:82`), mientras
`final_unit_price_centavos` es opcional en ambos lados (`confirm-sale.ts:83`,
`routes/sales.ts:81-83`). Eso permite dejar el mínimo siempre igual al precio de venta sin
tocar los decoders.

**L4** (decision): el piso se quita del lado demo, no del contrato: el mock responde
siempre `minimum_sale_price_centavos` = `sale_price_centavos`, deja de validar mínimos en
catálogo/alta/stock y borra el chequeo `minimum_price_violation`. El vendoring elimina los
campos y la edición de precio, así que el payload de venta sigue mandando
`captured_unit_price_centavos` (= precio de venta) y `final_unit_price_centavos` ya no
puede diferir.

**L5** (evidence): el mock ya no tiene piso: el seed deja el mínimo igual al precio de venta,
catálogo/alta/stock ignoran el mínimo que venga en el payload, y confirmar una venta cuyo
`captured_unit_price_centavos` no sea el precio de venta devuelve `stale_catalog_record` sin
tocar stock ni historial. Las respuestas siguen enviando `minimum_sale_price_centavos` igual
al precio de venta, así que los decoders del producto no se tocan.

**L6** (evidence): `scripts/sync-velay.mjs` reproduce `vendor/velay` **byte por byte** desde
Velay (59 reglas de precio fijo en 12 archivos) y `--rewire-only` es idempotente (segunda
corrida: 0 reglas, manifiesto igual). `npm test` 13/13, `npx tsc --noEmit` 0, `npx vite build`
0 (616 kB JS / 173 kB CSS), `scripts/probe-screens.ts` con 0 rutas faltantes y **0**
apariciones de "Precio mínimo", "precio mínimo" y "Mín.:".

**L7** (delivery shape): la entrega son tres commits — `3155d3c` (mock, 9 archivos),
`5a1d5ad` (reglas de vendoring + `vendor/velay` regenerado + tests, 14 archivos) y
este commit (README + este documento). Son ~1.050 líneas juntas, así que al publicar el
slice se parte en esos dos cortes, no en un único diff.
