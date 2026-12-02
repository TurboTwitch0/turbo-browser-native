import { spawn, execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, access, mkdir, writeFile, readdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = process.argv.slice(2);
const packaged = options.includes('--packaged');
const tor = options.includes('--tor');
const screenshots = options.includes('--screenshots');
const destination = options.find(value => value.startsWith('--output='))?.slice('--output='.length);
if (options.some(value => !['--packaged', '--tor', '--screenshots'].includes(value) && !value.startsWith('--output='))) throw new Error('Unsupported smoke-test option.');
if (destination !== undefined && !path.isAbsolute(destination)) throw new Error('--output requires an absolute JSON file path.');
if (screenshots && !destination) throw new Error('--screenshots requires --output so captures have a retained destination.');
const metadata = require('../package.json');
const temporaryRoot = path.resolve(tmpdir());
const directory = await mkdtemp(path.join(temporaryRoot, 'turbo-browser-smoke-'));
const outputPath = destination || path.join(directory, 'result.json');
const childEnvironment = { ...process.env, TURBO_PROFILE_DIR: path.join(directory, 'profile') };
delete childEnvironment.ELECTRON_RUN_AS_NODE;

async function verifyPackagedSources() {
  const builderRequire = createRequire(require.resolve('app-builder-lib'));
  const asar = builderRequire('@electron/asar');
  const resources = path.join(root, 'artifacts', 'win-unpacked', 'resources');
  const archive = path.join(resources, 'app.asar');
  const compare = async relative => {
    if (!(await readFile(path.join(root, relative))).equals(asar.extractFile(archive, relative))) throw new Error(`The packaged source is stale or incomplete: ${relative}`);
  };
  const walk = async relative => {
    for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) await compare(next);
      else throw new Error(`Unexpected source file type: ${next}`);
    }
  };
  await walk('desktop');
  await compare('LICENSE');
  const expected = JSON.parse(await readFile(path.join(root, '.vendor', 'tor', 'bundle-manifest.json'), 'utf8'));
  const included = JSON.parse(await readFile(path.join(resources, 'tor', 'bundle-manifest.json'), 'utf8'));
  if (JSON.stringify(expected) !== JSON.stringify(included)) throw new Error('The packaged Tor manifest does not match the prepared official bundle.');
  for (const [relative, digest] of Object.entries(expected.files)) {
    if (!/^(tor|data|docs)\/[a-zA-Z0-9_./-]+$/.test(relative) || relative.split('/').some(part => ['.', '..'].includes(part))) throw new Error('Invalid packaged Tor manifest path.');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path.join(resources, 'tor', relative))) hash.update(chunk);
    if (hash.digest('hex') !== digest) throw new Error(`Packaged Tor bytes do not match the authenticated bundle: ${relative}`);
  }
  console.log('Packaged browser source, Tor executable, and bundled notices match the current prepared build.');
}

let passed = false;
try {
  if (packaged && process.platform !== 'win32') throw new Error('Packaged smoke tests currently require the Windows x64 build.');
  const executable = packaged ? path.join(root, 'artifacts', 'win-unpacked', 'TurboBrowser.exe') : require('electron');
  await access(executable);
  if (packaged) await access(path.join(root, 'artifacts', 'win-unpacked', 'resources', 'tor', 'tor', 'tor.exe'));
  if (packaged) await verifyPackagedSources();
  // The child always writes inside its own temporary directory. Copy the final
  // result only after it exits, so stale output cannot make a failed launch pass.
  const childOutput = path.join(directory, 'result.json');
  const childArguments = [...(packaged ? [] : [root]), '--smoke-test', `--smoke-output=${childOutput}`];
  if (tor) childArguments.push('--smoke-tor');
  if (screenshots) childArguments.push('--smoke-screenshots');
  console.log(`Opening ${packaged ? 'the packaged' : 'the source'} Chromium browser with an isolated test profile${tor ? ' and a live Tor routing check' : ''}…`);
  const child = spawn(executable, childArguments, {
    cwd: root,
    env: childEnvironment,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', data => { logs = (logs + String(data)).slice(-60000); });
  }
  let timedOut = false;
  const limit = tor ? 300000 : 90000;
  const timer = setTimeout(() => {
    timedOut = true;
    // Kill only the test process tree that this invocation created. On Windows
    // this also stops its owned Tor process when the browser cannot clean up.
    if (process.platform === 'win32' && child.pid) execFile('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
    else child.kill();
  }, limit);
  timer.unref();
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolve(signal ? -1 : code));
  }).finally(() => clearTimeout(timer));
  if (timedOut) throw new Error(`The embedded browser smoke test exceeded ${limit / 1000} seconds.`);

  let result;
  try { result = JSON.parse(await readFile(childOutput, 'utf8')); }
  catch { throw new Error(`The browser did not write a valid smoke-test result (exit ${exitCode}).\n${logs}`); }
  if (destination) {
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, JSON.stringify(result, null, 2));
    if (screenshots) for (const name of ['browser-rendered.png', 'browser-newtab.png']) {
      await writeFile(path.join(path.dirname(outputPath), name), await readFile(path.join(directory, name)));
    }
  }
  console.log(JSON.stringify({ passed: result.passed, appVersion: result.appVersion, packaged: result.packaged, checks: result.checks, electron: result.versions?.electron, chromium: result.versions?.chrome }, null, 2));
  if (exitCode !== 0 || result.passed !== true || !Array.isArray(result.checks) || !result.checks.length) {
    throw new Error(`Embedded browser smoke test failed (exit ${exitCode}).\n${logs}`);
  }
  if (result.packaged !== packaged || result.appVersion !== metadata.version || result.versions?.electron !== metadata.devDependencies.electron) throw new Error('The smoke test ran a different package, app version, or Electron version than the current source.');
  if (tor && !result.checks.some(check => check.includes('IsTor=true'))) throw new Error('The requested live Tor routing verification did not run.');
  passed = true;
  console.log('Embedded browser smoke test passed.');
} catch (error) {
  console.error(error?.message || String(error));
  console.error(`Test profile and diagnostics retained at: ${directory}`);
  process.exitCode = 1;
} finally {
  // Delete only the unique temporary directory this invocation just created.
  const resolvedDirectory = path.resolve(directory);
  if (passed && path.dirname(resolvedDirectory) === temporaryRoot && path.basename(resolvedDirectory).startsWith('turbo-browser-smoke-')) {
    await rm(resolvedDirectory, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}
