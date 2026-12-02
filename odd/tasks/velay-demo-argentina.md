# Velay demo — catálogo argentino del norte, fotos reales y precios en pesos

Extiende el boceto web de Velay (`feat/velay-web-demo`): el catálogo deja de mostrar
"Sin imagen" en todas las filas, pasa a bebidas argentinas comunes en el NOA, y los
importes se muestran en pesos argentinos con su abreviatura.

## Specs

- **S1** — Ninguna pantalla que muestre productos queda con el placeholder "Sin imagen":
  cada producto del catálogo resuelve una foto real.
  Quote: "ubicas que tiene fotos, pero en todo lado dice sin imagen."
- **S2** — Las fotos son reales y de bebidas argentinas, con acento en las comunes en el
  norte argentino (cervezas Salta/Andes/Patagonia/Imperial/Ortuzar, fernet, torrontés y
  Malbec de Cafayate, Paso de los Toros, guaraná, sifón de soda).
  Quote: "quiero que modifiquemos eso, agregando fotos reales de bebidas argentinas, mas comunes en el norte argentino"
- **S3** — Los importes se muestran en pesos argentinos y con su abreviatura (`$`), con
  separador de miles y coma decimal: `$ 52.000,00`. Los campos de entrada siguen
  aceptando el número sin agrupar, como hoy.
  Quote: "ademas de colocar persos argentinos, su abreviatura"
- **S4** — El código de producto de Velay en `vendor/` sigue sin editarse a mano: la marca
  y la moneda se reescriben durante el vendoring, y si un ancla deja de coincidir el sync
  falla en voz alta.
  Quote: (decisión ya tomada en `velay-web-demo.md`, L4/L7)

## Tasks

| ID | Spec | Route | Commit |
| --- | --- | --- | --- |
| T1 | S2 | Curar y descargar fotos reales de Commons, generar `src/mock/photos.generated.ts` con base64 JPEG | `1452e26` |
| T2 | S2 | Reescribir el seed: catálogo argentino del norte y precios en centavos de ARS | `9cdbdc8` |
| T3 | S1 | Servir las fotos desde las rutas mock de imagen (sales thumbnail/original, catalog thumbnail con revisión) | `1452e26` |
| T4 | S3 | `rewireDemoCurrency()` en `scripts/sync-velay.mjs`: `$` con separador de miles, entradas sin agrupar, textos y mensajes | `5bd146b` |
| T5 | S1-S3 | Tests: fotos válidas por producto, moneda en pantalla, entradas siguen parseando | `9cdbdc8` |
| T6 | S1-S4 | README, créditos de fotos y verificación (build, tests, probe de pantallas) | docs |

## Log

**L1** (user, verbatim): "ubicas que tiene fotos, pero en todo lado dice sin imagen. \n\nquiero que modifiquemos eso, agregando fotos reales de bebidas argentinas, mas comunes en el norte argentino, ademas de colocar persos argentinos, su abreviatura"

**L2** (evidence): la capa mock devolvía `{ kind: "unavailable" }` en
`sales_product_image_thumbnail_command` / `sales_product_image_original_command` y un
error `image_unavailable` en `catalog_product_image_thumbnail_command`
(`src/mock/routes/products.ts:174-181`), así que las seis ramas de placeholder "Sin
imagen" de `vendor/velay/ui/catalog/product-browser.ts` y el placeholder del diálogo de
edición siempre ganaban. Contrato aceptado: JPEG base64 con prefijo `/9j/`, ≤ 2 097 152
bytes decodificados; la variante de catálogo además exige `revision` igual a la del
producto (`vendor/velay/commands/catalog.ts:124-228`).

**L3** (decision): las fotos se eligen por disponibilidad real en Wikimedia Commons, no al
revés. El NOA casi no tiene fotografía de producto con licencia libre, así que el catálogo
se arma con las marcas argentinas que sí tienen foto verificada (Quilmes, Andes, Patagonia,
Schneider, Imperial, Ortuzar, Trapiche Torrontés, Malbec de Cafayate, Paso de los Toros,
Guaraná, sifón de soda, fernet) y los importados que un bar norteño igual tiene. Cada foto
se descarga, se reduce y se commitea como base64: la demo no depende de la red.

**L4** (evidence): las 24 fotos del primer lote y las 5 del segundo responden 200 y decodifican
como JPEG (`magick identify`). Sin candidato: Salta Cautiva, Cerveza Norte, Eco de los Andes,
Bonarda y espumante argentino; se resuelven con marcas equivalentes que sí tienen foto
(Ortuzar, Imperial) o se omiten del catálogo en vez de dejar el placeholder.

**L5** (decision): la reescritura de moneda se hace en el vendoring, igual que la marca
(SPELLWARE), porque el código del producto no se toca: `formatBs` conserva su nombre para
no propagar renombres por 10 archivos, pero rinde `$` con separador de miles; las entradas
(`formatBsInput`) siguen sin agrupar para que `parseOptionalBs` / `parseCatalogBs` acepten
lo tecleado.

**L6** (evidence, RED → GREEN): el test de fotos falla contra la capa mock original con
`CER-001 (Quilmes Cristal 1 L) has no catalog thumbnail: {"kind":"error","code":"image_unavailable",...}`
y pasa con las rutas nuevas: las 30 fotos se decodifican por los decoders reales del
producto (`catalogProductImageCommands.thumbnail` / `salesThumbnail` / `salesOriginal`),
todas JPEG `data:` URL. `npx tsc --noEmit` 0, `npm test` 6/6, `npx vite build` 0
(1 154 kB JS, 575 kB gzip; las fotos a 360 px y calidad 70 son 521 kB de base64),
`scripts/probe-screens.ts` recorre las 8 pantallas con **0** rutas faltantes, **0**
apariciones de "Sin imagen" y **0** de "Bs", y muestra importes como `$ 347.700,00`.

**L7** (decision): la foto se resuelve por SKU (`src/mock/photos.generated.ts`), porque el
producto no tiene tabla de imágenes en la demo y el SKU es la identidad estable que
comparten el seed y el set de fotos. `choose_product_image_command` sigue devolviendo
`cancelled`: en el navegador no hay selector de archivos del escritorio, y la demo no
finge una edición de imagen que después no podría persistir.

**L8** (decision): la revisión nativa de este candidato paró en `lens_context_budget_exceeded`
porque `src/mock/photos.generated.ts` metía 521 kB de base64 en el diff, así que las fotos
pasaron a ser JPEG binarios en `src/mock/photos/<SKU>.jpg` con un índice de 37 líneas
(`DEMO_PHOTO_URLS`, un `new URL(..., import.meta.url)` por SKU) y la codificación base64 se
hace en runtime en `src/mock/photos.ts` (rama `file:` para tsx, `fetch` para el navegador).
Mismo comportamiento observable: los decoders siguen recibiendo JPEG base64 y las pantallas
el mismo `data:` URL. Efecto lateral bueno: el JS de la demo bajó de 1 154 kB a 624 kB
(179 kB gzip) y cada foto es un asset con hash propio.

**L9** (review outcome): la revisión nativa (`review-6f4d105bc95b39c2`, tier high, 787 líneas
originales) cerró **aprobada**. Un hallazgo CRITICAL corregido dentro del presupuesto
(R1-001: `--rewire-only` no llamaba a `rewireDemoBranding`, o sea que el atajo documentado
para reaplicar marca y moneda sólo reaplicaba la moneda). Advisories no bloqueantes: R2-001
(comentario del tamaño decía 420 px y el código usa 360) y R3-002 (la aserción de "sin Bs"
sólo miraba el dashboard) y R2-002 (las constantes de moneda parecían configuración pero las
reglas tenían literales) quedaron aplicadas en el commit siguiente; R2-003 (el nombre
`formatBs` sobrevive a la moneda nueva) es deliberado y está documentado en L5.

**L10** (evidence, follow-up): el diálogo "Editar" del Catálogo fallaba para los 30
productos con "No se pudo cargar el detalle del registro seleccionado". Causa: el mock
respondía `{kind:"success", detail:{…}}` y el decoder del producto
(`vendor/velay/commands/catalog.ts:113`) lee el registro en el nivel superior, así que
`detail()` devolvía `null` y la pantalla caía en `persistence_failure`. Es previo a este
feature (idéntico en `f3ffa03`). Arreglado en `2dfccc9`: la ruta devuelve el registro plano
y un test maneja el diálogo por la App real (RED con `persistence_failure`, GREEN con el
nombre y la categoría cargados y sin banner de error). Guardar también verifica: el nombre
editado aparece en el listado y no se dispara ningún banner.

**L11** (review outcome): la revisión del candidato `e218e29..HEAD` cerró aprobada
(`review-0e627da2d065b9d5`, tier medium, 79 líneas). Tres advisories no bloqueantes, todas
aplicadas: R2-001 y R3-001 (mismo hallazgo, dos lentes: la regla `Moneda:` todavía tenía el
`$` literal, así que el comentario "todo sale de las constantes" era mentira; ahora el patrón
se arma con `escapeForRegExp(CURRENCY_SYMBOL)`) y R3-002 (L10 decía que el test verificaba
guardar y el test sólo abría el diálogo: ahora edita el nombre, guarda y exige que el cambio
llegue al listado sin banner de error).

**L12** (review outcome): la revisión del fix de alineación cerró aprobada
(`review-adbe7a27875ba878`, tier medium). Advisories aplicadas: el test se llama por lo que
hace (abre, alinea y guarda), y el guard de CSS ahora fija la regla en `src/demo.css` y su
import en `src/main.ts`, porque jsdom no aplica el stylesheet importado y borrar la regla
dejaba el test en verde.
