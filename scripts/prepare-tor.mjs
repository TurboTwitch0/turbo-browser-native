import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile, rename, rm, mkdtemp, readdir, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TOR_BUNDLE = Object.freeze({
  version: '16.0.3',
  filename: 'tor-expert-bundle-windows-x86_64-16.0.3.tar.gz',
  origin: 'https://dist.torproject.org/torbrowser/16.0.3/',
  // Official sha256sums-signed-build.txt, also matches unsigned-build manifest.
  sha256: 'b70cabe2b93b5b1fd144466e42afaabe7a1a470228912657b3b5776e9cb7a9f1'
});

const MAX_ARCHIVE_BYTES = 80 * 1024 * 1024;

export async function readBoundedArchive(response, maximumBytes = MAX_ARCHIVE_BYTES) {
  if (Number(response.headers.get('content-length')) > maximumBytes || !response.body) {
    await response.body?.cancel();
    throw new Error('The Tor archive download exceeds its size limit or has no body.');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) throw new Error('The Tor archive download exceeds its size limit.');
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, size);
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

export async function controlledDirectory(directory, expectedParent) {
  const prior = await lstat(directory).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (prior && (prior.isSymbolicLink() || !prior.isDirectory())) throw new Error('Tor directories must be regular directories, never links.');
  await mkdir(directory, { recursive: true });
  if (path.dirname(await realpath(directory)) !== await realpath(expectedParent)) {
    throw new Error('The Tor directory must remain inside its controlled parent.');
  }
}

export function validateArchivePaths(names) {
  if (!names.length) throw new Error('The Tor archive is empty.');
  for (const name of names) {
    if (!name || !/^[a-zA-Z0-9_./-]+$/.test(name) || name.startsWith('/') ||
        name.split('/').some(part => part === '..' || part === '.') ||
        !/^(?:tor|data|docs)\//.test(name)) {
      throw new Error(`Unsafe Tor archive entry: ${name}`);
    }
  }
  if (!names.includes('tor/tor.exe') || !names.includes('docs/tor.txt')) throw new Error('The Tor bundle is missing its executable or license notices.');
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function runTar(args) {
  const result = spawnSync('tar', args, { encoding: 'utf8', windowsHide: true, shell: false, maxBuffer: 2 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`Tor bundle archive operation failed: ${result.error?.message || result.stderr}`);
  return result.stdout;
}

async function walkFiles(directory, prefix = '') {
  const result = {};
  for (const item of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${item.name}` : item.name;
    const file = path.join(directory, item.name);
    const metadata = await lstat(file);
    if (metadata.isSymbolicLink()) throw new Error('Links are not allowed in the bundled Tor directory.');
    if (!prefix && item.name === 'bundle-manifest.json' && metadata.isFile()) continue;
    if (metadata.isDirectory()) Object.assign(result, await walkFiles(file, relative));
    else if (metadata.isFile()) result[relative] = await sha256(file);
    else throw new Error('Unsupported Tor bundle file type.');
  }
  return result;
}

export async function prepareTor(projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const vendor = path.resolve(projectRoot, '.vendor');
  const cache = path.join(vendor, 'cache');
  const destination = path.join(vendor, 'tor');
  const archive = path.join(cache, TOR_BUNDLE.filename);
  await controlledDirectory(vendor, projectRoot);
  await controlledDirectory(cache, vendor);
  const archiveInfo = await lstat(archive).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (archiveInfo && (archiveInfo.isSymbolicLink() || !archiveInfo.isFile())) throw new Error('The Tor cache archive must be a regular file, never a link.');
  let validArchive = false;
  try { validArchive = archiveInfo?.size <= MAX_ARCHIVE_BYTES && await sha256(archive) === TOR_BUNDLE.sha256; } catch {}
  if (!validArchive) {
    const response = await fetch(`${TOR_BUNDLE.origin}${TOR_BUNDLE.filename}`, { redirect: 'error', signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`Official Tor download failed (HTTP ${response.status}).`);
    const bytes = await readBoundedArchive(response);
    if (createHash('sha256').update(bytes).digest('hex') !== TOR_BUNDLE.sha256) {
      throw new Error('Official Tor download failed the pinned SHA-256 verification.');
    }
    const temporaryArchive = `${archive}.${randomUUID()}.download`;
    try {
      await writeFile(temporaryArchive, bytes, { flag: 'wx', mode: 0o600 });
      await rename(temporaryArchive, archive);
    } finally { await rm(temporaryArchive, { force: true }); }
  }
  // Re-hash cached bytes each build; a marker file alone never authenticates a bundle.
  if (await sha256(archive) !== TOR_BUNDLE.sha256) throw new Error('Tor cache verification failed.');
  // Always re-extract from authenticated archive bytes. A mutable extracted-file
  // manifest must not be enough to authorize a modified executable for packaging.
  const names = runTar(['-tf', archive]).trim().split(/\r?\n/);
  validateArchivePaths(names);
  const verbose = runTar(['-tvf', archive]).trim().split(/\r?\n/);
  if (verbose.some(line => !/^[d-]/.test(line))) throw new Error('Tor archives containing links or special files are not allowed.');
  const staging = await mkdtemp(path.join(vendor, 'tor-stage-'));
  try {
    runTar(['-xf', archive, '-C', staging]);
    const files = await walkFiles(staging);
    if (!files['tor/tor.exe'] || !files['docs/tor.txt']) throw new Error('The extracted Tor bundle is incomplete.');
    const manifest = JSON.stringify({ ...TOR_BUNDLE, files }, null, 2);
    await writeFile(path.join(staging, 'bundle-manifest.json'), manifest, { flag: 'wx' });
    // Resolved targets are fixed direct children of this project's .vendor directory.
    if (path.dirname(destination) !== vendor || path.dirname(staging) !== vendor) throw new Error('Invalid Tor bundle destination.');
    const priorDestination = await lstat(destination).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
    if (priorDestination && (priorDestination.isSymbolicLink() || !priorDestination.isDirectory())) throw new Error('The Tor bundle destination must be a regular directory, never a link.');
    // Authenticate extracted bytes against a fresh extraction, not a mutable
    // marker. Identical files can remain in place while a dev Tor process runs.
    if (priorDestination && JSON.stringify(await walkFiles(destination)) === JSON.stringify(files) &&
        await readFile(path.join(destination, 'bundle-manifest.json'), 'utf8').catch(() => '') === manifest) {
      await rm(staging, { recursive: true, force: true });
      console.log(`Verified existing official Tor ${TOR_BUNDLE.version} bundle and license notices.`);
      return destination;
    }
    await rm(destination, { recursive: true, force: true });
    await rename(staging, destination);
    console.log(`Prepared SHA-256 verified official Tor ${TOR_BUNDLE.version} bundle, including license notices.`);
    return destination;
  } catch (error) {
    if (path.dirname(staging) === vendor && path.basename(staging).startsWith('tor-stage-')) await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareTor().catch(error => { console.error(error.message); process.exitCode = 1; });
}
