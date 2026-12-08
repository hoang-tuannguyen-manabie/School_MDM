import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { generateDesktopIcon } from './generate-icon.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const desktopDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(desktopDir, '../..');

const apiDir = path.join(rootDir, 'apps/api');
const webDir = path.join(rootDir, 'apps/web');
const toolsAdbDir = path.join(rootDir, 'tools/platform-tools');
const resourcesDir = path.join(desktopDir, 'resources');
const iconPath = path.join(desktopDir, 'assets/icon.ico');

function runCommand(cmd, cwd) {
  console.log(`\n[prepare-bundle] Running: ${cmd} (in ${cwd})`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

async function main() {
  if (!fs.existsSync(iconPath)) {
    console.log('[prepare-bundle] Generating Windows icon...');
    generateDesktopIcon(iconPath);
  }

  // 1. Build backend API and frontend React SPA
  runCommand('pnpm --filter @school-mdm/api build', rootDir);
  runCommand('pnpm --filter @school-mdm/web build', rootDir);

  // 2. Clean and recreate resources directories
  fs.rmSync(resourcesDir, { recursive: true, force: true });
  const outApiDir = path.join(resourcesDir, 'api');
  const outWebDir = path.join(resourcesDir, 'web');
  const outPlatformToolsDir = path.join(resourcesDir, 'platform-tools');
  fs.mkdirSync(outApiDir, { recursive: true });
  fs.mkdirSync(outWebDir, { recursive: true });
  fs.mkdirSync(outPlatformToolsDir, { recursive: true });

  // 3. Bundle NestJS API into a standalone CJS file for Electron's embedded Node runtime
  console.log('[prepare-bundle] Bundling NestJS API into resources/api/server.cjs...');
  await esbuild.build({
    entryPoints: [path.join(apiDir, 'dist/main.js')],
    outfile: path.join(outApiDir, 'server.cjs'),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: false,
    logLevel: 'info',
    external: [
      '@nestjs/microservices',
      '@nestjs/microservices/microservices-module',
      '@nestjs/platform-fastify',
      '@fastify/static',
      'cache-manager',
      'class-transformer',
      'class-validator',
      'pg-native',
      'bufferutil',
      'utf-8-validate',
      'fsevents',
    ],
  });

  // 4. Copy compiled React static frontend
  console.log('[prepare-bundle] Copying built web frontend into resources/web...');
  fs.cpSync(path.join(webDir, 'dist'), outWebDir, { recursive: true });

  // 5. Copy Windows ADB binaries and required DLLs
  console.log('[prepare-bundle] Copying ADB binaries into resources/platform-tools...');
  const adbFiles = ['adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll', 'libwinpthread-1.dll'];
  for (const fileName of adbFiles) {
    const src = path.join(toolsAdbDir, fileName);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(outPlatformToolsDir, fileName));
    } else {
      console.warn(`[prepare-bundle] Warning: Missing ${src}`);
    }
  }

  // 6. Copy shared central .env (Supabase DATABASE_URL + secrets) into bundled runtime.env
  const rootEnvPath = path.join(rootDir, '.env');
  const targetEnvPath = path.join(resourcesDir, 'runtime.env');
  if (fs.existsSync(rootEnvPath)) {
    fs.copyFileSync(rootEnvPath, targetEnvPath);
    console.log('[prepare-bundle] Copied root .env -> resources/runtime.env');
  } else {
    fs.writeFileSync(
      targetEnvPath,
      '# Configure shared Supabase DATABASE_URL here or in %APPDATA%\\School MDM Portal\\runtime.env\nNODE_ENV=production\nAPI_PORT=4000\nAPI_HOST=0.0.0.0\n',
      'utf8',
    );
    console.warn('[prepare-bundle] Warning: Root .env not found; wrote placeholder runtime.env');
  }

  console.log('\n[prepare-bundle] Desktop bundle prepared successfully!');
}

main().catch((err) => {
  console.error('[prepare-bundle] Failed:', err);
  process.exit(1);
});
