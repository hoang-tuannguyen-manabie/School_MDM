const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const icoPath = path.resolve(__dirname, '../assets/icon.ico');
  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) return;

  const pnpmStoreDir = path.resolve(__dirname, '../../../node_modules/.pnpm');
  const reseditDir = fs.readdirSync(pnpmStoreDir).find((d) => d.startsWith('resedit@'));
  if (!reseditDir) {
    console.warn('[after-pack] resedit not found in .pnpm; skipping exe icon patch');
    return;
  }

  const reseditEntry = path.join(pnpmStoreDir, reseditDir, 'node_modules', 'resedit');
  const ResEdit = createRequire(__filename)(reseditEntry);

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));

  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((item) => item.data),
  );

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`[after-pack] Embedded custom icon (${iconFile.icons.length} sizes) into ${exeName}`);
};
