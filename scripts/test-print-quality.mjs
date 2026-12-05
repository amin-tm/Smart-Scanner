import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

await build({ entryPoints: ['tests/print-quality/run.ts'], outfile: '.test-output/print-quality.mjs', bundle: true, platform: 'node', format: 'esm' });
const result = spawnSync(process.execPath, ['.test-output/print-quality.mjs'], { stdio: 'inherit' });
if (result.status !== 0) process.exitCode = 1;
