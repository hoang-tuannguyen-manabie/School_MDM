import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const desktopDir = path.resolve(__dirname, '..');

function main() {
  execSync('node scripts/prepare-bundle.mjs', {
    cwd: desktopDir,
    stdio: 'inherit',
  });

  console.log('\n[build-win] Packaging Windows NSIS installer (.exe)...');
  execSync('pnpm exec electron-builder --win nsis --x64', {
    cwd: desktopDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    },
  });
}

main();
