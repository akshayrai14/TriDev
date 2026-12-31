import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PROP_SLUGS } from './ReferenceAssets';

/**
 * The scanned props and captured skies are real files on disk, and the world
 * asks for them by name. A rename or a missed pack step would quietly strip the
 * riverfront back to bare boxes, so check the shipped folder honours the list.
 */

const publicDir = join(process.cwd(), 'public');
const manifest = JSON.parse(readFileSync(join(publicDir, 'reference-assets.json'), 'utf8')) as {
  licence: string;
  skies: { mood: string; file: string; authors: string[]; page: string }[];
  models: { slug: string; file: string; authors: string[]; page: string }[];
};

describe('bundled reference assets', () => {
  it('ships a packed model for every prop the world can place', () => {
    for (const slug of PROP_SLUGS) {
      const file = join(publicDir, 'props', `${slug}.glb`);
      expect(statSync(file).size, `${slug}.glb is empty`).toBeGreaterThan(1024);
    }
  });

  it('ships a sky for each time of day', () => {
    for (const mood of ['dawn', 'day', 'evening']) {
      const sky = manifest.skies.find(entry => entry.mood === mood);
      expect(sky, `no ${mood} sky recorded`).toBeDefined();
      expect(statSync(join(publicDir, sky!.file)).size).toBeGreaterThan(1024);
    }
  });

  it('credits every prop, so the licence terms are actually met', () => {
    expect(manifest.licence).toContain('CC0');
    for (const slug of PROP_SLUGS) {
      const entry = manifest.models.find(model => model.slug === slug);
      expect(entry, `${slug} is missing from reference-assets.json`).toBeDefined();
      expect(entry!.file).toBe(`props/${slug}.glb`);
      expect(entry!.authors.length, `${slug} has no author credited`).toBeGreaterThan(0);
      expect(entry!.page).toContain('polyhaven.com');
    }
  });
});
