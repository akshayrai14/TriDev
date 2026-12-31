// Packs the downloaded Poly Haven glTF props into small .glb files the browser
// can stream quickly: dense scans simplified, shared vertices welded, unused
// data pruned, every texture resized to 512 px WebP, and the geometry quantized
// then meshopt-compressed (EXT_meshopt_compression, decoded by ReferenceAssets).
// Run after scripts\fetch_reference_assets.mjs.
//
//   node scripts\optimize_reference_models.mjs
import { readdir, mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, weld, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, '.reference-cache', 'models');
const output = join(root, 'public', 'props');
const TEXTURE_SIZE = 512;

// Scanned rocks and shrubs arrive with far more triangles than a prop seen from
// three metres away can show. These are scattered in numbers, so the saving is
// worth more than the detail that goes with it.
const SIMPLIFY_RATIO = {
  shrub_01: 0.18,
  shrub_03: 0.3,
  boulder_01: 0.08,
  rock_moss_set_01: 0.12,
  painted_wooden_bench: 0.5,
  tea_set_01: 0.5,
  wicker_basket_01: 0.5,
  wicker_basket_02: 0.5,
};

async function main() {
  await mkdir(output, { recursive: true });
  await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const folders = (await readdir(source, { withFileTypes: true })).filter(entry => entry.isDirectory());
  let total = 0;
  for (const folder of folders) {
    const input = join(source, folder.name, `${folder.name}.gltf`);
    if (!await stat(input).catch(() => null)) continue;
    const document = await io.read(input);
    const ratio = SIMPLIFY_RATIO[folder.name];
    await document.transform(
      weld(),
      ...(ratio ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 })] : []),
      dedup(),
      prune({ keepAttributes: false }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEXTURE_SIZE, TEXTURE_SIZE], quality: 82 }),
      // 'medium' keeps these exact quantization bits and adds only lossless coding,
      // so the props look the same while downloading far less geometry.
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    );
    const bytes = await io.writeBinary(document);
    const destination = join(output, `${folder.name}.glb`);
    await writeFile(destination, bytes);
    total += bytes.length;
    console.log(`${folder.name.padEnd(24)} ${(bytes.length / 1024).toFixed(0)} kB`);
  }
  console.log(`\n${folders.length} props, ${(total / 1048576).toFixed(1)} MB total.`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
