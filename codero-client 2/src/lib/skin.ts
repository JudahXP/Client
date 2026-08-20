function imageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

function alphaInRegion(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): { nonTransparent: number; colored: number; pixels: number } {
  const data = ctx.getImageData(x, y, w, h).data;
  let nonTransparent = 0;
  let colored = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 8) {
      nonTransparent++;
      if (data[i] > 8 || data[i + 1] > 8 || data[i + 2] > 8) colored++;
    }
  }
  return { nonTransparent, colored, pixels: data.length / 4 };
}

export async function validateMinecraftSkin(file: File): Promise<boolean> {
  if (!file.name.toLowerCase().endsWith('.png') || (file.type && file.type !== 'image/png')) {
    throw new Error('Skin must be a PNG file.');
  }
  const img = await imageFromFile(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!((w === 64 && h === 64) || (w === 64 && h === 32))) {
    throw new Error('Skin must be a Minecraft 64x64 skin or legacy 64x32 skin.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not validate skin image.');
  ctx.drawImage(img, 0, 0);
  const required = [
    ['Head', 8, 8, 8, 8],
    ['Body', 20, 20, 8, 12],
    ['Right arm', 44, 20, 4, 12],
    ['Right leg', 4, 20, 4, 12],
  ] as const;
  for (const [name, x, y, rw, rh] of required) {
    const stat = alphaInRegion(ctx, x, y, rw, rh);
    if (stat.nonTransparent < stat.pixels * 0.35 || stat.colored < 6) {
      throw new Error(
        `${name} area is missing or transparent. This does not look like a valid Minecraft skin layout.`
      );
    }
  }
  if (h === 64) {
    const leftArm = alphaInRegion(ctx, 36, 52, 4, 12);
    const leftLeg = alphaInRegion(ctx, 20, 52, 4, 12);
    if (
      leftArm.nonTransparent < leftArm.pixels * 0.25 ||
      leftLeg.nonTransparent < leftLeg.pixels * 0.25
    ) {
      throw new Error(
        'Modern 64x64 skins need valid second-layer arm/leg layout areas. Try a normal Minecraft skin PNG.'
      );
    }
  }
  return true;
}

export async function validateMinecraftCape(file: File): Promise<boolean> {
  if (!file.name.toLowerCase().endsWith('.png') || (file.type && file.type !== 'image/png')) {
    throw new Error('Cape must be a PNG file.');
  }
  const img = await imageFromFile(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const validRatio = w >= 64 && h >= 32 && w / h === 2 && w % 64 === 0 && h % 32 === 0;
  if (!validRatio) {
    throw new Error('Cape must use a Minecraft-style 2:1 cape layout, such as 64x32, 128x64, or 256x128.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not validate cape image.');
  ctx.drawImage(img, 0, 0);
  const scale = w / 64;
  const core = alphaInRegion(ctx, 1 * scale, 1 * scale, 10 * scale, 16 * scale);
  if (core.nonTransparent < core.pixels * 0.25 || core.colored < 16) {
    throw new Error(
      'Cape texture area is blank or transparent. This does not look like a valid Minecraft cape layout.'
    );
  }
  return true;
}
