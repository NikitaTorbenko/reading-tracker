import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { build } from 'rolldown';

// Kept inside the project so bundled code resolves dependencies from local node_modules.
const outDir = resolve('.test-output');

function isBareOrBuiltin(id) {
  return id.startsWith('node:') || (!id.startsWith('.') && !isAbsolute(id) && !/^[a-zA-Z]:[\\/]/.test(id));
}

try {
  await build({
    input: 'tests/logic.test.ts',
    external: isBareOrBuiltin,
    output: {
      format: 'esm',
      dir: outDir,
      entryFileNames: 'logic.test.mjs',
    },
  });

  const result = spawnSync(process.execPath, ['--test', join(outDir, 'logic.test.mjs')], {
    stdio: 'inherit',
  });
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
