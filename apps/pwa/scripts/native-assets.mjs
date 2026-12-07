// Icônes et écrans de démarrage des apps Android et iOS (US-MOB-002), dessinés depuis le logo
// docs/design/brand/bazila-icon.svg. À relancer si le logo change : `pnpm native:assets`.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const icon = readFileSync(join(root, '../../docs/design/brand/bazila-icon.svg'), 'utf8');
const GREEN = '#0B6B3A';

/** Le logo blanc dans un carré de `w`×`h`, sur fond vert ou transparent ; `scale` = taille du logo. */
function art(w, h, scale, bg = GREEN) {
  const s = Math.min(w, h);
  const logo = icon
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<rect[^>]*\/>/, '')
    .replace('scale(0.66)', `scale(${scale})`);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      (bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : '') +
      `<svg x="${(w - s) / 2}" y="${(h - s) / 2}" width="${s}" height="${s}" viewBox="0 0 1024 1024">${logo}</svg></svg>`,
  );
}
const write = (svg, file) => sharp(svg).png().toFile(join(root, file));
const circle = (n) =>
  Buffer.from(
    `<svg width="${n}" height="${n}"><circle cx="${n / 2}" cy="${n / 2}" r="${n / 2}"/></svg>`,
  );

// Android : icône classique, ronde, et adaptative (logo dans la zone sûre de 66 %).
const res = 'android/app/src/main/res';
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  const n = 48 * k;
  await write(art(n, n, 0.66), `${res}/mipmap-${d}/ic_launcher.png`);
  await sharp(art(n, n, 0.6))
    .composite([{ input: circle(n), blend: 'dest-in' }])
    .png()
    .toFile(join(root, `${res}/mipmap-${d}/ic_launcher_round.png`));
  await write(art(108 * k, 108 * k, 0.42, null), `${res}/mipmap-${d}/ic_launcher_foreground.png`);
  await write(art(320 * k, 480 * k, 0.35), `${res}/drawable-port-${d}/splash.png`);
  await write(art(480 * k, 320 * k, 0.35), `${res}/drawable-land-${d}/splash.png`);
}
await write(art(480, 320, 0.35), `${res}/drawable/splash.png`);

// iOS : icône 1024 (sans transparence) et écran de démarrage 2732.
const xc = 'ios/App/App/Assets.xcassets';
await sharp(art(1024, 1024, 0.66))
  .flatten({ background: GREEN })
  .png()
  .toFile(join(root, `${xc}/AppIcon.appiconset/AppIcon-512@2x.png`));
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'])
  await write(art(2732, 2732, 0.18), `${xc}/Splash.imageset/${f}`);
console.log('Icônes et écrans de démarrage générés.');
