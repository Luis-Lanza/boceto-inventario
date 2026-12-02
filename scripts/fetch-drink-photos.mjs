#!/usr/bin/env node
// Builds the demo photo set from real product photos on Wikimedia Commons: one normalized
// JPEG per SKU under `src/mock/photos/`, plus `src/mock/photos.generated.ts` with a
// `new URL(...)` entry per photo.
//
// The demo shows product pictures through the same IPC boundary the desktop app uses:
// the mock answers `sales_product_image_thumbnail_command` and friends with base64 JPEG
// bytes, which `src/mock/photos.ts` derives from these files at runtime. Downloading at
// build time and committing the result keeps the published demo independent from the
// network, and keeps every photo attributable (see PHOTO-CREDITS.md).
//
// Usage: npm run photos            # reuses .cache/velay-photos, downloads the missing ones
//        npm run photos -- --fresh # ignores the cache and downloads everything again
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const CACHE = join(ROOT, ".cache/velay-photos");
const PHOTO_DIR = join(ROOT, "src/mock/photos");
const OUTPUT = join(ROOT, "src/mock/photos.generated.ts");
const CREDITS = join(ROOT, "PHOTO-CREDITS.md");
const USER_AGENT = "VelayDemo/1.0 (client demo build; https://github.com/Luis-Lanza/boceto-inventario)";

// The product shot is displayed in thumbnails of roughly 120-260 px and in a detail
// dialog, so 360 px on the long side is the point where it stops paying for bytes.
const MAX_EDGE = 360;
const JPEG_QUALITY = 70;

// One row per seeded product. `title` is the exact Wikimedia Commons file title, so the
// build fails loudly instead of silently shipping a wrong or missing picture.
const PHOTOS = [
  { sku: "CER-001", title: "File:Quilmes14.jpg", author: "Miguel Andrade", license: "CC BY-SA 4.0" },
  { sku: "CER-002", title: "File:Cerveza Andes Origen Negra (1).jpg", author: "Just a Man", license: "CC BY 4.0" },
  { sku: "CER-003", title: "File:Cerveza Patagonia Amber Lager.jpg", author: "Just a Man", license: "CC BY 4.0" },
  { sku: "CER-004", title: "File:SchneiderLager.jpg", author: "Miguel Andrade", license: "CC0" },
  { sku: "CER-005", title: "File:Imperial Golden, Extra Lager, IPA bottles.jpg", author: "Just a Man", license: "CC BY 4.0" },
  { sku: "CER-006", title: "File:BirraBrahma.JPG", author: "Maxx1972", license: "Public domain" },
  { sku: "CER-007", title: "File:Cerveza Ortuzar Lager - (1).jpg", author: "Just a Man", license: "CC BY 4.0" },
  { sku: "WKY-001", title: "File:Johnnie Walker Black Label.jpg", author: "Iceman7840", license: "CC BY-SA 3.0" },
  { sku: "WKY-002", title: "File:Chivas regal 12yo.jpg", author: "Keeezawa", license: "CC BY-SA 4.0" },
  { sku: "VDK-001", title: "File:Absolut Vodka 01.jpg", author: "Indrajit Das", license: "CC BY-SA 4.0" },
  { sku: "GIN-001", title: "File:Tanqueray bottle.JPG", author: "Argus fin", license: "CC BY-SA 4.0" },
  { sku: "RON-001", title: "File:Bacardi rum bottle.jpg", author: "Deepak G Goswami", license: "CC BY-SA 3.0" },
  { sku: "TEQ-001", title: "File:Jose cuervo.jpg", author: "Belenois", license: "CC BY-SA 4.0" },
  { sku: "FER-001", title: "File:Fernetbranca.jpg", author: "Didier Descouens", license: "CC BY-SA 4.0" },
  { sku: "FER-002", title: "File:Fernet and Coke (Fernet con Coca).jpg", author: "Will Shenton", license: "CC BY-SA 3.0" },
  { sku: "VIN-001", title: "File:Torrontes de Trapiche.jpg", author: "Beatrice Murch", license: "CC BY 2.0" },
  { sku: "VIN-002", title: "File:Pietro Marini Malbec 2004.jpg", author: "einalem", license: "CC BY-SA 2.0" },
  { sku: "VIN-003", title: "File:RASA Cabernet Sauvignon.jpg", author: "Princerocky2021", license: "CC BY-SA 4.0" },
  { sku: "ESP-001", title: "File:Chandon California Brut sparkling wine.JPG", author: "Agne27", license: "CC BY-SA 3.0" },
  { sku: "MIX-001", title: "File:Coca-Cola glass bottle.jpg", author: "Oleg Yunakov", license: "CC BY-SA 4.0" },
  { sku: "MIX-002", title: "File:Sprite Glass Bottle.jpg", author: "Ayakln", license: "CC BY-SA 4.0" },
  { sku: "MIX-003", title: "File:Schweppes Indian Tonic Water (front).jpg", author: "Reedy", license: "CC BY-SA 3.0" },
  { sku: "MIX-004", title: "File:Paso de los Toros (drink).jpg", author: "JacobinoWunsh", license: "CC BY-SA 4.0" },
  { sku: "MIX-005", title: "File:Lata de Guaraná Antarctica.jpg", author: "Cabeza2000", license: "CC BY-SA 4.0" },
  { sku: "MIX-006", title: "File:Sifón de soda.jpg", author: "Sangianense", license: "CC BY-SA 4.0" },
  { sku: "MIX-007", title: "File:Red Bull energy drinks.jpg", author: "Oto Zapletal", license: "CC BY-SA 4.0" },
  { sku: "INS-001", title: "File:Ice cubes with shovel.jpg", author: "Achim Schleuning", license: "CC BY-SA 4.0" },
  { sku: "INS-002", title: "File:Lemon - whole and split.jpg", author: "Ivar Leidus", license: "CC BY-SA 4.0" },
  { sku: "INS-003", title: "File:Azúcar blanco.jpg", author: "Juan Emilio Prades Bel", license: "CC BY 4.0" },
  { sku: "INS-004", title: "File:Party red plastic cup.jpg", author: "Heylenny", license: "CC BY-SA 4.0" },
];

const fresh = process.argv.includes("--fresh");

function filePathUrl(title) {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(title.replace(/^File:/, "").replace(/ /g, "_"))}`;
}

function download(sku, title) {
  const cached = join(CACHE, `${sku}.source`);
  if (!fresh && existsSync(cached)) return cached;
  execFileSync("curl", [
    "-sSL", "--fail", "--max-time", "60", "-A", USER_AGENT, "-o", cached, filePathUrl(title),
  ]);
  return cached;
}

// Normalizes every source to a stripped, sRGB JPEG the demo can embed directly.
function normalize(sku, source) {
  const target = join(CACHE, `${sku}.jpg`);
  execFileSync("magick", [
    source, "-auto-orient", "-resize", `${MAX_EDGE}x${MAX_EDGE}>`,
    "-background", "white", "-alpha", "remove", "-alpha", "off",
    "-strip", "-sampling-factor", "4:2:0", "-quality", String(JPEG_QUALITY), target,
  ]);
  return target;
}

mkdirSync(CACHE, { recursive: true });
mkdirSync(PHOTO_DIR, { recursive: true });

const entries = [];
for (const photo of PHOTOS) {
  const normalized = normalize(photo.sku, download(photo.sku, photo.title));
  const bytes = readFileSync(normalized);
  // The IPC contract only accepts JPEG, and the UI checks the JPEG magic prefix, so a
  // conversion that produced anything else must stop the build here.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error(`${photo.sku}: ${photo.title} did not convert to JPEG`);
  const asset = join(PHOTO_DIR, `${photo.sku}.jpg`);
  writeFileSync(asset, bytes);
  entries.push({ ...photo, bytes: bytes.length });
  console.log(`${photo.sku.padEnd(8)} ${String(bytes.length).padStart(7)} B  ${photo.title}`);
}

const generated = [
  "// Generated by scripts/fetch-drink-photos.mjs — do not edit by hand.",
  "// Real product photos from Wikimedia Commons, committed as binary JPEGs under",
  "// src/mock/photos/ so the mock answers the image commands exactly like the desktop app",
  "// does: Vite resolves each URL to a hashed asset, tsx to a file: URL. The base64 the",
  "// commands return is encoded at runtime by src/mock/photos.ts. Attribution: PHOTO-CREDITS.md.",
  "export const DEMO_PHOTO_URLS: Record<string, URL> = {",
  ...entries.map((entry) => `  ${JSON.stringify(entry.sku)}: new URL(${JSON.stringify(`./photos/${entry.sku}.jpg`)}, import.meta.url),`),
  "};",
  "",
].join("\n");
writeFileSync(OUTPUT, generated);

const credits = [
  "# Photo credits",
  "",
  "Product photos in this demo come from Wikimedia Commons and are reproduced here under",
  "the license noted for each file. The catalog is a commercial mock-up; brand names and",
  "labels belong to their owners.",
  "",
  "| SKU | Wikimedia Commons file | Author | License |",
  "| --- | --- | --- | --- |",
  ...entries.map((entry) => `| ${entry.sku} | [${entry.title.replace(/^File:/, "")}](${filePathUrl(entry.title)}) | ${entry.author} | ${entry.license} |`),
  "",
].join("\n");
writeFileSync(CREDITS, credits);

const total = entries.reduce((sum, entry) => sum + entry.bytes, 0);
console.log(`\n${entries.length} photos → ${PHOTO_DIR.replace(`${ROOT}/`, "")} (${(total / 1024).toFixed(0)} kB of JPEG)`);
console.log(`urls → ${OUTPUT.replace(`${ROOT}/`, "")}`);
console.log(`credits → ${CREDITS.replace(`${ROOT}/`, "")}`);
