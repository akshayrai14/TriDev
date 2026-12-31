// Downloads the CC0 reference material used for realistic lighting and props.
//
//   node scripts\fetch_reference_assets.mjs
//
// Everything comes from Poly Haven, which publishes under CC0 1.0 (public
// domain). Nothing here is required to run the app: the world falls back to its
// original procedural sky and geometry when a file is missing.
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.polyhaven.com';

// Sky captures chosen so the light direction and colour match each mood.
const SKIES = [
  { mood: 'dawn', slug: 'qwantani_sunrise_puresky', resolution: '1k' },
  { mood: 'day', slug: 'qwantani_noon_puresky', resolution: '1k' },
  { mood: 'evening', slug: 'qwantani_dusk_2_puresky', resolution: '1k' },
];

// Photogrammetry and scanned props that stand in for the hand-built boxes:
// brass and clay vessels, baskets, stools, crates, shrubs and river stones.
const MODELS = [
  'brass_diya_lantern', 'brass_pot_01', 'brass_vase_02', 'metal_jug',
  'planter_pot_clay', 'ceramic_pot', 'wicker_basket_01', 'wicker_basket_02',
  'wooden_bucket_01', 'wooden_crate_01', 'folding_wooden_stool', 'wooden_stool_01',
  'tea_set_01', 'painted_wooden_bench', 'shrub_01', 'shrub_03',
  'boulder_01', 'rock_moss_set_01',
];
const MODEL_RESOLUTION = '1k';

async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response.json();
}

async function download(url, destination) {
  const existing = await stat(destination).catch(() => null);
  if (existing && existing.size > 0) return existing.size;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
  return bytes.length;
}

const megabytes = bytes => `${(bytes / 1048576).toFixed(1)} MB`;

async function main() {
  const provenance = { source: 'https://polyhaven.com', licence: 'CC0 1.0 Universal (public domain)', skies: [], models: [] };
  let total = 0;

  for (const sky of SKIES) {
    const files = await json(`${API}/files/${sky.slug}`);
    const file = files.hdri?.[sky.resolution]?.hdr;
    if (!file) throw new Error(`No ${sky.resolution} HDR for ${sky.slug}`);
    const destination = join(root, 'public', 'hdri', `${sky.mood}.hdr`);
    total += await download(file.url, destination);
    const info = await json(`${API}/info/${sky.slug}`);
    provenance.skies.push({
      mood: sky.mood, file: `hdri/${sky.mood}.hdr`, slug: sky.slug,
      name: info.name, authors: Object.keys(info.authors ?? {}), page: `https://polyhaven.com/a/${sky.slug}`,
    });
    console.log(`sky  ${sky.mood.padEnd(8)} ${sky.slug}`);
  }

  for (const slug of MODELS) {
    const files = await json(`${API}/files/${slug}`);
    const entry = files.gltf?.[MODEL_RESOLUTION]?.gltf;
    if (!entry) throw new Error(`No ${MODEL_RESOLUTION} glTF for ${slug}`);
    // The raw download stays outside public/ so the 40 MB of source glTF is
    // never published; scripts/optimize_reference_models.mjs packs it down.
    const folder = join(root, '.reference-cache', 'models', slug);
    total += await download(entry.url, join(folder, `${slug}.gltf`));
    for (const [relative, include] of Object.entries(entry.include ?? {})) {
      total += await download(include.url, join(folder, relative));
    }
    const info = await json(`${API}/info/${slug}`);
    provenance.models.push({
      slug, file: `props/${slug}.glb`, name: info.name,
      authors: Object.keys(info.authors ?? {}), page: `https://polyhaven.com/a/${slug}`,
    });
    console.log(`model          ${slug}`);
  }

  await writeFile(join(root, 'public', 'reference-assets.json'), `${JSON.stringify(provenance, null, 2)}\n`);
  console.log(`\n${provenance.skies.length} skies and ${provenance.models.length} models, ${megabytes(total)} on disk.`);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
