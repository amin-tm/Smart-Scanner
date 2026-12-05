import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

await build({ entryPoints: ['tests/architecture/desktop-bridge.ts'], outfile: '.test-output/desktop-bridge.mjs', bundle: true, platform: 'node', format: 'esm' });
for (const test of ['.test-output/desktop-bridge.mjs', 'tests/architecture/scanner-lifecycle.mjs']) {
  const result = spawnSync(process.execPath, [test], { stdio: 'inherit' });
  if (result.status !== 0) process.exitCode = 1;
}
