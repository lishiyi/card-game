import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  computeExpectedCoreMediaManifest,
  computeExpectedLazyMediaManifest,
  computeExpectedLazyPrecacheUrls,
  computeExpectedPrecacheUrls,
} from './build-standalone.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRECACHE_BLOCK_RE = /const PRECACHE_URLS = \[[\s\S]*?\];/;
const LAZY_PRECACHE_BLOCK_RE = /const LAZY_PRECACHE_URLS = \[[\s\S]*?\];/;
const CORE_MEDIA_BLOCK_RE = /const CORE_MEDIA_MANIFEST = \{[\s\S]*?\};/;
const LAZY_MEDIA_BLOCK_RE = /const LAZY_MEDIA_MANIFEST = \{[\s\S]*?\};/;

export function computeFileSha256Short(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

export function computeCodeHashesManifest(repoRoot = REPO_ROOT) {
  const urls = [
    ...computeExpectedPrecacheUrls(repoRoot),
    ...computeExpectedLazyPrecacheUrls(repoRoot),
  ];
  const hashes = {};
  for (const url of urls) {
    const rel = url.replace(/^\.\//, '');
    if (!rel) continue;
    const abs = path.resolve(repoRoot, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      hashes[url] = computeFileSha256Short(abs);
    }
  }
  return hashes;
}

export function buildVersionManifest(
  repoRoot = REPO_ROOT,
  { buildId = 'dev', builtAt = new Date().toISOString() } = {}
) {
  const codeHashes = computeCodeHashesManifest(repoRoot);
  const coreMedia = computeExpectedCoreMediaManifest(repoRoot);
  const lazyMedia = computeExpectedLazyMediaManifest(repoRoot);
  return {
    buildId,
    builtAt,
    codeHashes,
    assetHashes: { ...coreMedia, ...lazyMedia },
  };
}

export function formatPrecacheBlock(urls, varName = 'PRECACHE_URLS') {
  const lines = urls.map((u) => `  '${u}',`);
  return `const ${varName} = [\n${lines.join('\n')}\n];`;
}

export function formatMediaManifestBlock(manifest, varName = 'CORE_MEDIA_MANIFEST') {
  const lines = Object.entries(manifest).map(([url, hash]) => `  '${url}': '${hash}',`);
  return `const ${varName} = {\n${lines.join('\n')}\n};`;
}

export function extractSwPrecacheUrls(swText) {
  const match = swText.match(PRECACHE_BLOCK_RE);
  if (!match) return [];
  return [...match[0].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

export function extractSwLazyPrecacheUrls(swText) {
  const match = swText.match(LAZY_PRECACHE_BLOCK_RE);
  if (!match) return [];
  return [...match[0].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

function extractManifestEntries(swText, regex) {
  const match = swText.match(regex);
  if (!match) return {};
  const out = {};
  for (const m of match[0].matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g)) {
    out[m[1]] = m[2];
  }
  return out;
}

export function extractSwCoreMediaManifest(swText) {
  return extractManifestEntries(swText, CORE_MEDIA_BLOCK_RE);
}

export function extractSwLazyMediaManifest(swText) {
  return extractManifestEntries(swText, LAZY_MEDIA_BLOCK_RE);
}

function manifestsEqual(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, idx) => k === keysB[idx] && a[k] === b[k]);
}

export function syncSwPrecache(repoRoot = REPO_ROOT, { checkOnly = false } = {}) {
  const swPath = path.resolve(repoRoot, 'sw.js');
  const swText = fs.readFileSync(swPath, 'utf8');
  if (!PRECACHE_BLOCK_RE.test(swText)) {
    throw new Error('Could not locate PRECACHE_URLS block in sw.js');
  }
  if (!LAZY_PRECACHE_BLOCK_RE.test(swText)) {
    throw new Error('Could not locate LAZY_PRECACHE_URLS block in sw.js');
  }
  if (!CORE_MEDIA_BLOCK_RE.test(swText)) {
    throw new Error('Could not locate CORE_MEDIA_MANIFEST block in sw.js');
  }
  if (!LAZY_MEDIA_BLOCK_RE.test(swText)) {
    throw new Error('Could not locate LAZY_MEDIA_MANIFEST block in sw.js');
  }

  const expected = computeExpectedPrecacheUrls(repoRoot);
  const current = extractSwPrecacheUrls(swText);
  const expectedLazy = computeExpectedLazyPrecacheUrls(repoRoot);
  const currentLazy = extractSwLazyPrecacheUrls(swText);
  const expectedCoreMedia = computeExpectedCoreMediaManifest(repoRoot);
  const currentCoreMedia = extractSwCoreMediaManifest(swText);
  const expectedLazyMedia = computeExpectedLazyMediaManifest(repoRoot);
  const currentLazyMedia = extractSwLazyMediaManifest(swText);

  const coreInSync =
    current.length === expected.length && expected.every((url, idx) => current[idx] === url);
  const lazyInSync =
    currentLazy.length === expectedLazy.length &&
    expectedLazy.every((url, idx) => currentLazy[idx] === url);
  const coreMediaInSync = manifestsEqual(currentCoreMedia, expectedCoreMedia);
  const lazyMediaInSync = manifestsEqual(currentLazyMedia, expectedLazyMedia);
  const inSync = coreInSync && lazyInSync && coreMediaInSync && lazyMediaInSync;

  if (!checkOnly && !inSync) {
    let nextText = swText.replace(PRECACHE_BLOCK_RE, () =>
      formatPrecacheBlock(expected, 'PRECACHE_URLS')
    );
    nextText = nextText.replace(LAZY_PRECACHE_BLOCK_RE, () =>
      formatPrecacheBlock(expectedLazy, 'LAZY_PRECACHE_URLS')
    );
    nextText = nextText.replace(CORE_MEDIA_BLOCK_RE, () =>
      formatMediaManifestBlock(expectedCoreMedia, 'CORE_MEDIA_MANIFEST')
    );
    nextText = nextText.replace(LAZY_MEDIA_BLOCK_RE, () =>
      formatMediaManifestBlock(expectedLazyMedia, 'LAZY_MEDIA_MANIFEST')
    );
    fs.writeFileSync(swPath, nextText, 'utf8');
  }
  return {
    inSync,
    expected,
    current,
    expectedLazy,
    currentLazy,
    expectedCoreMedia,
    currentCoreMedia,
    expectedLazyMedia,
    currentLazyMedia,
  };
}

const isDirectCli =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectCli) {
  const emitIdx = process.argv.indexOf('--emit-version');
  if (emitIdx >= 0) {
    const outPath = path.resolve(REPO_ROOT, process.argv[emitIdx + 1] || 'version.json');
    const buildIdIdx = process.argv.indexOf('--build-id');
    const buildId =
      buildIdIdx >= 0 && process.argv[buildIdIdx + 1]
        ? process.argv[buildIdIdx + 1]
        : `local-${Date.now()}`;
    const manifest = buildVersionManifest(REPO_ROOT, { buildId });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(
      `Emitted version manifest (${Object.keys(manifest.codeHashes).length} code + ${Object.keys(manifest.assetHashes).length} media hashes) -> ${outPath}`
    );
    process.exit(0);
  }

  const checkOnly = process.argv.includes('--check');
  const res = syncSwPrecache(REPO_ROOT, { checkOnly });
  if (checkOnly && !res.inSync) {
    console.error(
      'sw.js precache / media manifests are out of sync! Run `npm run sync:sw`.'
    );
    process.exit(1);
  }
  const coreMediaCount = Object.keys(res.expectedCoreMedia).length;
  const lazyMediaCount = Object.keys(res.expectedLazyMedia).length;
  console.log(
    checkOnly
      ? `sw.js manifests verified (${res.expected.length} shell + ${res.expectedLazy.length} lazy JS + ${coreMediaCount} core media + ${lazyMediaCount} lazy media).`
      : `Synced sw.js manifests (${res.expected.length} shell + ${res.expectedLazy.length} lazy JS + ${coreMediaCount} core media + ${lazyMediaCount} lazy media).`
  );
}
