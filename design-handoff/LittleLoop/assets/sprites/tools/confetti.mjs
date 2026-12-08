// Draw a small burst from LittleLoop's UI tokens. Opposite particles share
// their distance from the origin and rotate together, so the effect stays centred.
const particles = [
  { angle: 8, distance: 159, color: "#A5F3D3", shape: '<circle r="9"/>' },
  { angle: 37, distance: 129, color: "#FFE58A", shape: '<path d="M0 -14Q2 -14 5 -5L13 -2Q16 0 12 2L5 5 2 12Q0 16 -2 12L-5 5 -12 2Q-16 0 -12 -2L-5 -5 -2 -12Q-1 -14 0 -14Z"/>' },
  { angle: 68, distance: 174, color: "#E6D8F2", shape: '<path d="M-12 1Q-6 -14 12 -2Q6 12 -12 1Z"/>' },
  { angle: 98, distance: 109, color: "#C44C55", shape: '<circle r="5"/>' },
  { angle: 126, distance: 167, color: "#FFE58A", shape: '<circle r="8"/>' },
  { angle: 153, distance: 138, color: "#A5F3D3", shape: '<path d="M-12 1Q-6 -14 12 -2Q6 12 -12 1Z"/>' },
];

export async function confettiFrames(sharp, size) {
  const frames = [];
  let maxCentreErrorPx = 0;
  for (const [index, spread] of [0.16, 0.39, 0.62, 0.78, 0.9, 0.97, 1, 1].entries()) {
    const alpha = [0.55, 1, 1, 1, 0.96, 0.68, 0.35, 0][index];
    const shapes = particles.map(({ angle, distance, color, shape }) =>
      [angle, angle + 180].map((direction) =>
        `<g fill="${color}" transform="rotate(${direction}) translate(${distance * spread} 0) rotate(${index * 9})">${shape}</g>`,
      ).join(""),
    ).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-256 -256 512 512">${shapes}</svg>`;
    const frame = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
    const visible = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4 + 3;
        frame[i] = Math.round(frame[i] * alpha);
        if (frame[i] >= 32) visible.push({ x, y });
      }
    }
    // Empty end cel clears the effect. Measure every visible cel on both axes.
    if (visible.length) {
      for (const axis of ["x", "y"]) {
        const values = visible.map((pixel) => pixel[axis]);
        const midpoint = (Math.max(...values) + Math.min(...values)) / 2;
        maxCentreErrorPx = Math.max(maxCentreErrorPx, Math.round(Math.abs(midpoint - (size - 1) / 2)));
      }
    }
    frames.push(frame);
  }
  return { frames, drift: { maxCentreErrorPx, maxBaselineErrorPx: null } };
}
