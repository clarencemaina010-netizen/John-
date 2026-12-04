import * as THREE from 'three';

/**
 * Generates a high-resolution regulation penalty area & mowed-stripe turf texture.
 * World plane dimensions: 68m wide (X: -34..34) by 60m long (Z: -25..35)
 * Goal line sits at z = -16.5, Penalty spot at z = -5.5 (11m).
 */
export function createPitchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const worldW = 68;
  const worldH = 60;
  const zMin = -25; // Top edge of plane (UV y=0 in canvas top)

  const toPxX = (wx: number) => ((wx + worldW / 2) / worldW) * width;
  const toPxY = (wz: number) => ((wz - zMin) / worldH) * height;
  const toPxLenX = (m: number) => (m / worldW) * width;
  const toPxLenY = (m: number) => (m / worldH) * height;

  // 1. Mowed alternating horizontal grass bands (5.5m bands)
  const stripeDepth = 5.5;
  for (let z = zMin; z < zMin + worldH; z += stripeDepth) {
    const idx = Math.floor((z - zMin) / stripeDepth);
    const y0 = toPxY(z);
    const h = toPxLenY(stripeDepth);
    ctx.fillStyle = idx % 2 === 0 ? '#1b5e2b' : '#216e34';
    ctx.fillRect(0, y0, width, h + 1);
  }

  // 2. Subtle organic turf grain
  const imgData = ctx.getImageData(0, 0, width, height);
  const px = imgData.data;
  for (let i = 0; i < px.length; i += 4) {
    const grain = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 14 - 7;
    px[i] = Math.max(0, Math.min(255, px[i] + grain * 0.5));
    px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + grain));
    px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + grain * 0.4));
  }
  ctx.putImageData(imgData, 0, 0);

  // 3. Subtle darker turf wear around goal mouth & penalty spot
  const goalWear = ctx.createRadialGradient(
    toPxX(0),
    toPxY(-16.2),
    4,
    toPxX(0),
    toPxY(-16.2),
    toPxLenX(4.8),
  );
  goalWear.addColorStop(0, 'rgba(65, 52, 32, 0.25)');
  goalWear.addColorStop(1, 'rgba(65, 52, 32, 0)');
  ctx.fillStyle = goalWear;
  ctx.fillRect(0, 0, width, height);

  // 4. Crisp chalk white field markings
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = 4;

  const goalZ = -16.5;
  const spotZ = -5.5;

  // Touchlines & Goal line
  ctx.beginPath();
  ctx.moveTo(toPxX(-32), toPxY(goalZ));
  ctx.lineTo(toPxX(32), toPxY(goalZ));
  ctx.moveTo(toPxX(-32), toPxY(goalZ));
  ctx.lineTo(toPxX(-32), toPxY(34));
  ctx.moveTo(toPxX(32), toPxY(goalZ));
  ctx.lineTo(toPxX(32), toPxY(34));
  ctx.stroke();

  // 18-yard Penalty Box (40.32m wide x 16.5m deep)
  const boxHalfW = 20.16;
  const boxFrontZ = goalZ + 16.5; // z = 0
  ctx.strokeRect(
    toPxX(-boxHalfW),
    toPxY(goalZ),
    toPxLenX(boxHalfW * 2),
    toPxLenY(16.5),
  );

  // 6-yard Goal Area (18.32m wide x 5.5m deep)
  const sixHalfW = 9.16;
  ctx.strokeRect(
    toPxX(-sixHalfW),
    toPxY(goalZ),
    toPxLenX(sixHalfW * 2),
    toPxLenY(5.5),
  );

  // Penalty Arc (radius 9.15m from penalty spot, clipped outside penalty box)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, toPxY(boxFrontZ), width, height - toPxY(boxFrontZ));
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(
    toPxX(0),
    toPxY(spotZ),
    toPxLenX(9.15),
    toPxLenY(9.15),
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();
  ctx.restore();

  // Penalty Spot
  ctx.beginPath();
  ctx.ellipse(toPxX(0), toPxY(spotZ), toPxLenX(0.24), toPxLenY(0.24), 0, 0, Math.PI * 2);
  ctx.fill();

  // Corner arcs
  const cornerR = toPxLenX(1.1);
  ctx.beginPath();
  ctx.arc(toPxX(-32), toPxY(goalZ), cornerR, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(toPxX(32), toPxY(goalZ), cornerR, Math.PI * 0.5, Math.PI);
  ctx.stroke();

  // Center Circle hint near z = 34
  ctx.beginPath();
  ctx.ellipse(toPxX(0), toPxY(34), toPxLenX(9.15), toPxLenY(9.15), 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a high-contrast modern match football texture (hexagonal/pentagonal geometric panels + seams).
 */
export function createBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Clean pearl-white panel base
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  // Subtle leather grain
  ctx.fillStyle = 'rgba(15, 23, 42, 0.03)';
  for (let i = 0; i < 1200; i++) {
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  // Draw bold geometric pentagon/star championship patches across equirectangular grid
  const drawPatch = (cx: number, cy: number, r: number, color: string, accent: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Inner graphic chevron
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * (r * 0.55);
      const py = Math.sin(a) * (r * 0.55);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  };

  // Equirectangular seam grid
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  for (let y = 0; y <= 4; y++) {
    ctx.beginPath();
    ctx.moveTo(0, (y / 4) * size);
    ctx.lineTo(size, (y / 4) * size);
    ctx.stroke();
  }

  const cols = 6;
  for (let c = 0; c <= cols; c++) {
    const x = (c / cols) * size;
    drawPatch(x, size * 0.5, 28, '#0f172a', '#22c55e');
    drawPatch(x + size / (cols * 2), size * 0.25, 24, '#0f172a', '#38bdf8');
    drawPatch(x + size / (cols * 2), size * 0.75, 24, '#0f172a', '#38bdf8');
  }
  // Polar patches
  drawPatch(size * 0.5, 22, 22, '#0f172a', '#22c55e');
  drawPatch(size * 0.5, size - 22, 22, '#0f172a', '#22c55e');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a crisp semi-transparent diamond-weave goal net texture.
 */
export function createNetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.lineWidth = 4;

  // Square/hex mesh lines
  const step = 32;
  for (let x = 0; x <= size; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Knot intersections
  ctx.fillStyle = '#ffffff';
  for (let x = 0; x <= size; x += step) {
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates clean stadium perimeter LED board graphics.
 */
export function createAdBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#091526';
  ctx.fillRect(0, 0, w, h);

  // Subtle green & cyan stadium stripes
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(0, 0, w, 8);
  ctx.fillRect(0, h - 8, w, 8);

  const labels = ['PREMIER CUP', 'PENALTY ARENA', 'MATCHDAY LIVE', 'CHAMPIONS SERIES'];
  const segW = w / labels.length;
  ctx.font = '700 38px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  labels.forEach((label, i) => {
    const x0 = i * segW;
    ctx.fillStyle = i % 2 === 0 ? '#0d1f36' : '#0a192c';
    ctx.fillRect(x0 + 4, 12, segW - 8, h - 24);

    ctx.fillStyle = i % 2 === 0 ? '#4ade80' : '#f8fafc';
    ctx.fillText(label, x0 + segW / 2, h / 2 + 2);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft radial contact shadow texture for grounding ball & goalkeeper.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
