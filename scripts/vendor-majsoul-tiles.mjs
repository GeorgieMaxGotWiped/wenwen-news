import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const BASE = "https://game.maj-soul.com/1";
const OUT_DIR = path.join(process.cwd(), "public", "media", "tiles");

const FALLBACK_ATLAS_URL = `${BASE}/v0.10.1.w/res/atlas/myres2/mjp/mjp_default/ui.atlas`;
const FALLBACK_PNG_URL = `${BASE}/v0.10.87.w/res/atlas/myres2/mjp/mjp_default/ui.png`;

async function resolveUrls() {
  try {
    const versionRes = await fetch(`${BASE}/version.json`);
    if (versionRes.ok) {
      const { version } = await versionRes.json();
      const resVerRes = await fetch(`${BASE}/resversion${version}.json`);
      if (resVerRes.ok) {
        const { res } = await resVerRes.json();
        const atlasKey = "res/atlas/myres2/mjp/mjp_default/ui.atlas";
        const pngKey = "res/atlas/myres2/mjp/mjp_default/ui.png";
        if (res?.[atlasKey]?.prefix && res?.[pngKey]?.prefix) {
          return {
            atlasUrl: `${BASE}/${res[atlasKey].prefix}/${atlasKey}`,
            pngUrl: `${BASE}/${res[pngKey].prefix}/${pngKey}`,
          };
        }
      }
    }
  } catch {
    // 使用内置版本作为兜底
  }
  return { atlasUrl: FALLBACK_ATLAS_URL, pngUrl: FALLBACK_PNG_URL };
}

async function main() {
  const { atlasUrl, pngUrl } = await resolveUrls();
  console.log("Fetching atlas:", atlasUrl);
  console.log("Fetching texture:", pngUrl);

  const [atlasRes, pngRes] = await Promise.all([fetch(atlasUrl), fetch(pngUrl)]);
  if (!atlasRes.ok) throw new Error(`Failed to fetch atlas: ${atlasRes.status}`);
  if (!pngRes.ok) throw new Error(`Failed to fetch texture: ${pngRes.status}`);

  const atlas = await atlasRes.json();
  const pngBuffer = Buffer.from(await pngRes.arrayBuffer());

  await mkdir(OUT_DIR, { recursive: true });

  const frames = atlas.frames ?? {};
  let count = 0;

  for (const [name, entry] of Object.entries(frames)) {
    const clean = name.replace(/\.png$/i, "").toLowerCase();
    if (!/^(?:[0-9][mps]|[1-7]z|back)$/.test(clean)) continue;
    const rect = entry?.frame;
    if (!rect || !rect.w || !rect.h) continue;

    const outPath = path.join(OUT_DIR, `${clean}.webp`);
    await sharp(pngBuffer)
      .extract({
        left: Math.round(rect.x),
        top: Math.round(rect.y),
        width: Math.round(rect.w),
        height: Math.round(rect.h),
      })
      .webp({ quality: 92, alphaQuality: 100 })
      .toFile(outPath);
    count += 1;
  }

  console.log(`Vendored ${count} official Mahjong Soul tiles to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
