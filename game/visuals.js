const Phaser = window.Phaser;

/**
 * Generates smooth GPU-friendly procedural textures once at boot:
 * - soft-glow: true exponential radial gradient (replaces banded fillCircle halos)
 * - spark-streak: elongated additive streak for bursts & current motion
 * - caustic-disp: seamless multi-octave sinusoidal displacement map for WebGL refraction
 */
export function createProceduralTextures(scene) {
  // 1. Soft exponential radial glow (256x256)
  if (!scene.textures.exists('soft-glow')) {
    const tex = scene.textures.createCanvas('soft-glow', 256, 256);
    const ctx = tex.getContext();
    const imgData = ctx.createImageData(256, 256);
    const data = imgData.data;
    const cx = 127.5;
    const cy = 127.5;

    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const dx = (x - cx) / 127.5;
        const dy = (y - cy) / 127.5;
        const r = Math.sqrt(dx * dx + dy * dy);
        // Smooth exponential core + soft halo that hits exactly 0 at edge
        let a = 0;
        if (r < 1.0) {
          const falloff = 1.0 - r;
          a = Math.pow(falloff, 2.2) * 0.72 + Math.exp(-r * r * 14.0) * 0.28;
          if (r > 0.85) {
            a *= (1.0 - r) / 0.15;
          }
        }
        const idx = (y * 256 + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
      }
    }
    ctx.putImageData(imgData, 0, 0);
    tex.refresh();
  }

  // 2. Spark streak (128x32)
  if (!scene.textures.exists('spark-streak')) {
    const tex = scene.textures.createCanvas('spark-streak', 128, 32);
    const ctx = tex.getContext();
    const grad = ctx.createLinearGradient(0, 16, 128, 16);
    grad.addColorStop(0.0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    grad.addColorStop(0.75, 'rgba(255,255,255,1)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(64, 16, 60, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft outer glow pass
    const gradY = ctx.createRadialGradient(78, 16, 1, 78, 16, 16);
    gradY.addColorStop(0, 'rgba(255,255,255,0.85)');
    gradY.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradY;
    ctx.fillRect(0, 0, 128, 32);
    tex.refresh();
  }

  // 3. Seamless tileable caustic displacement map (256x256)
  if (!scene.textures.exists('caustic-disp')) {
    const tex = scene.textures.createCanvas('caustic-disp', 256, 256);
    const ctx = tex.getContext();
    const imgData = ctx.createImageData(256, 256);
    const data = imgData.data;
    const TAU = Math.PI * 2;

    for (let y = 0; y < 256; y++) {
      const ny = (y / 256) * TAU;
      for (let x = 0; x < 256; x++) {
        const nx = (x / 256) * TAU;
        const rVal =
          0.5 +
          0.22 * Math.sin(nx * 2 + Math.cos(ny * 2)) +
          0.16 * Math.cos(ny * 3 - nx * 1) +
          0.12 * Math.sin((nx + ny) * 4);
        const gVal =
          0.5 +
          0.22 * Math.cos(ny * 2 + Math.sin(nx * 2)) +
          0.16 * Math.sin(nx * 3 - ny * 1) +
          0.12 * Math.cos((nx - ny) * 4);

        const idx = (y * 256 + x) * 4;
        data[idx] = Math.max(0, Math.min(255, Math.round(rVal * 255)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(gVal * 255)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    tex.refresh();
  }
}

/**
 * Shared seamless 3-layer Nano Banana parallax backdrop + GPU marine snow.
 * Used across CoverScene, IntroScene, and GameScene for unbroken continuity.
 */
export function createParallaxBackdrop(scene, opts = {}) {
  const width = scene.scale.width;
  const height = scene.scale.height;
  const overscan = 1.18;

  const getCoverScale = (texKey, mult = overscan) => {
    const tex = scene.textures.get(texKey);
    const src = tex && tex.getSourceImage();
    const tw = (src && src.width) || 1920;
    const th = (src && src.height) || 1080;
    return Math.max((width * mult) / tw, (height * mult) / th);
  };

  // Layer 0: Deep Archaean abyss plate
  const bgDeep = scene.add.image(width / 2, height / 2, 'bg-abyss-deep');
  bgDeep.setScale(getCoverScale('bg-abyss-deep', overscan));
  bgDeep.setScrollFactor(0);
  bgDeep.setDepth(-40);
  if (opts.deepAlpha !== undefined) bgDeep.setAlpha(opts.deepAlpha);

  // Subtle living underwater caustic refraction filter (Phaser 4 WebGL)
  let dispFilter = null;
  try {
    if (bgDeep.enableFilters && bgDeep.filters && bgDeep.filters.external) {
      bgDeep.enableFilters();
      dispFilter = bgDeep.filters.external.addDisplacement('caustic-disp', 0.0065, 0.0065);
    }
  } catch (e) {
    dispFilter = null;
  }

  // Layer 1: Scrolling hydrothermal mineral plumes & stromatolites
  let bgPlumes = null;
  if (scene.textures.exists('bg-mid-plumes')) {
    bgPlumes = scene.add.tileSprite(width / 2, height / 2, width * 1.24, height * 1.24, 'bg-mid-plumes');
    const pScale = Math.max((width * 1.0) / 1600, (height * 1.0) / 900);
    bgPlumes.tileScaleX = pScale;
    bgPlumes.tileScaleY = pScale;
    bgPlumes.setBlendMode(Phaser.BlendModes.SCREEN);
    bgPlumes.setAlpha(opts.plumesAlpha !== undefined ? opts.plumesAlpha : 0.42);
    bgPlumes.setScrollFactor(0);
    bgPlumes.setDepth(-30);
  }

  // Layer 1.5: Ambient bioluminescent caustic shafts glow (subtle breathing tint)
  const causticGlow = scene.add.image(width * 0.52, height * 0.08, 'soft-glow');
  causticGlow.setScale(Math.max(width, height) / 190, Math.max(width, height) / 340);
  causticGlow.setTint(0x2ef2d6);
  causticGlow.setAlpha(0.08);
  causticGlow.setBlendMode(Phaser.BlendModes.ADD);
  causticGlow.setScrollFactor(0);
  causticGlow.setDepth(-26);

  const ventGlow = scene.add.image(width * 0.58, height * 0.96, 'soft-glow');
  ventGlow.setScale(Math.max(width, height) / 180, Math.max(width, height) / 320);
  ventGlow.setTint(0xffa93a);
  ventGlow.setAlpha(0.11);
  ventGlow.setBlendMode(Phaser.BlendModes.ADD);
  ventGlow.setScrollFactor(0);
  ventGlow.setDepth(-25);

  // Layer 2: GPU marine snow particle emitter (ambient dark-field micro-motes)
  let marineSnow = null;
  if (scene.textures.exists('soft-glow')) {
    try {
      marineSnow = scene.add.particles(0, 0, 'soft-glow', {
        x: { min: 0, max: width + 80 },
        y: { min: -20, max: height + 20 },
        lifespan: { min: 6500, max: 14000 },
        speedX: { min: -36, max: -8 },
        speedY: { min: -12, max: 12 },
        scale: { min: 0.014, max: 0.068 },
        alpha: { start: 0, end: 0.36, ease: 'Sine.easeInOut' },
        tint: [0x9ff7ea, 0x2ef2d6, 0xffd17a, 0xdbeafe],
        frequency: 110,
        quantity: 1,
        maxParticles: 90,
        blendMode: Phaser.BlendModes.ADD
      });
      marineSnow.setScrollFactor(0);
      marineSnow.setDepth(-20);
      // Warm up particles so screen isn't empty on frame 1
      if (marineSnow.fastForward) {
        marineSnow.fastForward(8000);
      }
    } catch (e) {
      marineSnow = null;
    }
  }

  // Layer 3: Foreground out-of-focus microscope bokeh framing
  let bgBokeh = null;
  if (scene.textures.exists('bg-fg-bokeh')) {
    bgBokeh = scene.add.image(width / 2, height / 2, 'bg-fg-bokeh');
    bgBokeh.setScale(getCoverScale('bg-fg-bokeh', 1.12));
    bgBokeh.setBlendMode(Phaser.BlendModes.SCREEN);
    bgBokeh.setAlpha(opts.bokehAlpha !== undefined ? opts.bokehAlpha : 0.42);
    bgBokeh.setScrollFactor(0);
    bgBokeh.setDepth(45);
  }

  let smoothPX = 0;
  let smoothPY = 0;
  let plumeScroll = 0;

  return {
    bgDeep,
    bgPlumes,
    bgBokeh,
    marineSnow,
    causticGlow,
    ventGlow,
    dispFilter,
    update(time, delta, params = {}) {
      const w = params.width || scene.scale.width;
      const h = params.height || scene.scale.height;
      const dt = Math.min(delta, 50) / 16.6;
      const scrollSpeed = params.scrollSpeed !== undefined ? params.scrollSpeed : 0.35;

      // Normalized pointer offset in [-1, 1]
      const targetPX = params.pointerX !== undefined ? (params.pointerX / Math.max(1, w) - 0.5) * 2 : 0;
      const targetPY = params.pointerY !== undefined ? (params.pointerY / Math.max(1, h) - 0.5) * 2 : 0;
      smoothPX += (targetPX - smoothPX) * Math.min(1, 0.06 * dt);
      smoothPY += (targetPY - smoothPY) * Math.min(1, 0.06 * dt);

      // Gentle parallax + slow breathing drift
      const driftX = Math.sin(time * 0.00018) * 14;
      const driftY = Math.cos(time * 0.00014) * 10;

      bgDeep.setPosition(w / 2 - smoothPX * 22 + driftX * 0.4, h / 2 - smoothPY * 16 + driftY * 0.4);

      // Gently animate underwater caustic displacement strength
      if (dispFilter) {
        const wave = 0.0045 + Math.sin(time * 0.0007) * 0.0022;
        dispFilter.x = wave;
        dispFilter.y = 0.0045 + Math.cos(time * 0.00055) * 0.0022;
      }

      if (bgPlumes) {
        plumeScroll += scrollSpeed * 0.45 * dt;
        bgPlumes.tilePositionX = plumeScroll;
        bgPlumes.tilePositionY = Math.sin(time * 0.00025) * 18;
        bgPlumes.setPosition(w / 2 - smoothPX * 44, h / 2 - smoothPY * 28);
      }

      // Breathing caustic & hydrothermal glow pools
      causticGlow.setPosition(
        w * 0.52 + Math.sin(time * 0.00028) * w * 0.06 - smoothPX * 16,
        h * 0.06 - smoothPY * 10
      );
      causticGlow.setAlpha(0.065 + Math.sin(time * 0.0009) * 0.028);

      ventGlow.setPosition(
        w * 0.58 + Math.cos(time * 0.00022) * w * 0.05 - smoothPX * 26,
        h * 0.96 - smoothPY * 14
      );
      ventGlow.setAlpha(0.09 + Math.sin(time * 0.0012 + 1.4) * 0.035);

      if (bgBokeh) {
        bgBokeh.setPosition(w / 2 - smoothPX * 62 - driftX * 0.6, h / 2 - smoothPY * 40 - driftY * 0.5);
      }
    },
    resize(w, h) {
      bgDeep.setScale(getCoverScale('bg-abyss-deep', overscan));
      bgDeep.setPosition(w / 2, h / 2);

      if (bgPlumes) {
        bgPlumes.setSize(w * 1.24, h * 1.24);
        const pScale = Math.max((w * 1.0) / 1600, (h * 1.0) / 900);
        bgPlumes.tileScaleX = pScale;
        bgPlumes.tileScaleY = pScale;
        bgPlumes.setPosition(w / 2, h / 2);
      }

      causticGlow.setScale(Math.max(w, h) / 190, Math.max(w, h) / 340);
      ventGlow.setScale(Math.max(w, h) / 180, Math.max(w, h) / 320);

      if (bgBokeh) {
        bgBokeh.setScale(getCoverScale('bg-fg-bokeh', 1.12));
        bgBokeh.setPosition(w / 2, h / 2);
      }
    }
  };
}

/**
 * Evaluates a closed or open Catmull-Rom spline into smooth points and strokes/fills on Phaser Graphics.
 */
export function buildCatmullRomPoints(pts, closed = true, subdivisions = 5) {
  const n = pts.length;
  if (n < 3) return pts;
  const out = [];
  const count = closed ? n : n - 1;

  for (let i = 0; i < count; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  if (!closed) {
    out.push(pts[n - 1]);
  }
  return out;
}

export function tracePoints(graphics, pts, closed = true) {
  if (!pts || pts.length === 0) return;
  graphics.beginPath();
  graphics.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    graphics.lineTo(pts[i].x, pts[i].y);
  }
  if (closed) graphics.closePath();
}

/**
 * Shared dark-field translucent living cell renderer used across IntroScene and GameScene.
 * - Smooth 64+ segment Catmull-Rom membrane (zero faceted polygons)
 * - 5 continuously animated fluid flagella strands (never collapse to a stub)
 * - Fresnel double rim, translucent abyssal cytoplasm, curved crescent specular arc
 * - Always clearly legible even at critical health (shifts to bright distress crimson-violet)
 */
export function renderLivingCell(graphics, opts) {
  const {
    x,
    y,
    radius,
    time,
    scale = 1.0,
    opacity = 1.0,
    glowHex = 0x2ef2d6,
    secondaryHex = 0xffbe42,
    vy = 0,
    flowSpeed = 1.75,
    rippleOffset = 0,
    rippleAlphaAdd = 0,
    reproPct = 0.1,
    healthPct = 0.5,
    membranePoints = null,
    swimSquash = 1.0,
    isDistress = false
  } = opts;

  const baseRad = (radius + rippleOffset) * scale;
  const clampedVy = Math.max(-12, Math.min(12, vy));

  // 1. Multi-strand fluid flagella (always flowing with current speed + vertical inertia)
  const strandCount = 5;
  for (let s = 0; s < strandCount; s++) {
    const spread = (s - (strandCount - 1) / 2);
    const length = (baseRad * (1.85 + (s % 2) * 0.48)) + Math.abs(spread) * -baseRad * 0.16;
    const segments = 22;
    const freq = 0.0085 + flowSpeed * 0.0022;
    const phase = s * 1.15;
    const attachAngle = Math.PI + spread * 0.19;
    const startX = x + Math.cos(attachAngle) * baseRad * 0.86 * swimSquash;
    const startY = y + Math.sin(attachAngle) * baseRad * 0.86 * (2.0 - swimSquash);

    const strandPts = [];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const dist = u * length;
      const waveAmp = (4 + u * 16) * (0.65 + flowSpeed * 0.16) * (s === 2 ? 1.15 : 0.82);
      const wave = Math.sin(time * freq - u * 5.8 + phase) * waveAmp;
      const dragY = -clampedVy * u * u * 3.2;
      const fanY = spread * u * baseRad * 0.24;
      strandPts.push({
        x: startX - dist,
        y: startY + wave + dragY + fanY
      });
    }

    // Soft outer sheath stroke
    tracePoints(graphics, strandPts, false);
    graphics.lineStyle((s === 2 ? 5.2 : 3.2) * scale, glowHex, (s === 2 ? 0.20 : 0.12) * opacity);
    graphics.strokePath();

    // Crisp luminous core filament tapering near tip
    const midIdx = Math.floor(strandPts.length * 0.55);
    tracePoints(graphics, strandPts.slice(0, midIdx + 1), false);
    graphics.lineStyle((s === 2 ? 2.0 : 1.25) * scale, 0xe8fffa, (s === 2 ? 0.78 : 0.46) * opacity);
    graphics.strokePath();

    tracePoints(graphics, strandPts.slice(midIdx), false);
    graphics.lineStyle((s === 2 ? 1.1 : 0.75) * scale, glowHex, (s === 2 ? 0.52 : 0.28) * opacity);
    graphics.strokePath();
  }

  // 2. Build smooth organic membrane contour control points
  const ctrlCount = membranePoints ? membranePoints.length : 18;
  const makeScaledContour = (rMult = 1.0, offsetScale = 1.0) => {
    const ctrl = [];
    for (let i = 0; i < ctrlCount; i++) {
      const angle = membranePoints ? membranePoints[i].angle : (i / ctrlCount) * Math.PI * 2;
      let deform = 0;
      if (membranePoints) {
        deform = membranePoints[i].offset * scale * offsetScale;
      } else {
        deform =
          (Math.sin(time * 0.0018 + angle * 2.0) * 0.065 +
            Math.cos(time * 0.0029 + angle * 3.0) * 0.042 +
            Math.sin(time * 0.0044 - angle * 5.0) * 0.018) *
          baseRad *
          offsetScale;
      }
      const r = baseRad * rMult + deform;
      const sx = x + Math.cos(angle) * r * swimSquash;
      const sy = y + Math.sin(angle) * r * (2.0 - swimSquash);
      ctrl.push({ x: sx, y: sy });
    }
    return buildCatmullRomPoints(ctrl, true, 4);
  };

  const outerContour = makeScaledContour(1.0, 0.85);
  const innerRimContour = makeScaledContour(0.88, 0.72);
  const cytoplasmContour = makeScaledContour(0.70, 0.55);

  const pulseDistress = isDistress ? 0.72 + Math.sin(time * 0.012) * 0.28 : 1.0;

  // 3. Soft translucent Fresnel aura contour (paired with real additive Sprite glow outside)
  tracePoints(graphics, outerContour, true);
  graphics.lineStyle(11 * scale, glowHex, Math.min(0.45, (0.17 + rippleAlphaAdd * 0.35) * opacity * pulseDistress));
  graphics.strokePath();

  // 4. Translucent dark-field gelatinous cytoplasm body (not opaque flat black!)
  tracePoints(graphics, outerContour, true);
  graphics.fillStyle(0x04121d, 0.78 * opacity);
  graphics.fillPath();

  // Inner refractive veil
  tracePoints(graphics, innerRimContour, true);
  graphics.fillStyle(glowHex, 0.14 * opacity);
  graphics.fillPath();

  // Deeper translucent teal-amber fluid core
  tracePoints(graphics, cytoplasmContour, true);
  graphics.fillStyle(secondaryHex, (0.09 + healthPct * 0.09) * opacity);
  graphics.fillPath();

  // 5. Internal luminous organelles (soft orbital motion)
  const orbitT = time * 0.0014;
  const orgDefs = [
    { a: orbitT, r: 0.36, size: 0.085, hex: glowHex, alpha: 0.52 },
    { a: -orbitT * 1.25 + 2.1, r: 0.42, size: 0.068, hex: 0xffd17a, alpha: 0.48 },
    { a: orbitT * 0.78 + 4.0, r: 0.28, size: 0.055, hex: 0x9ff7ea, alpha: 0.44 }
  ];
  orgDefs.forEach((o) => {
    const ox = x + Math.cos(o.a) * baseRad * o.r;
    const oy = y + Math.sin(o.a * 1.15) * baseRad * o.r * 0.85;
    graphics.fillStyle(o.hex, o.alpha * 0.35 * opacity);
    graphics.fillCircle(ox, oy, baseRad * o.size * 1.9);
    graphics.fillStyle(o.hex, o.alpha * opacity);
    graphics.fillCircle(ox, oy, baseRad * o.size * 0.85);
  });

  // 6. Bioluminescent nucleus / mitosis spark core
  const reproSpeed = 0.0038 + reproPct * 0.016;
  const nucPulse = 1.0 + Math.sin(time * reproSpeed) * (0.14 + reproPct * 0.18);
  const nucRad = baseRad * (0.20 + reproPct * 0.08) * nucPulse;
  const nucColor = reproPct > 0.55 ? 0xffbe42 : glowHex;

  graphics.fillStyle(nucColor, 0.22 * opacity);
  graphics.fillCircle(x, y, nucRad * 1.85);
  graphics.fillStyle(0xffffff, 0.72 * opacity);
  graphics.fillCircle(x, y, nucRad * 0.58);
  graphics.lineStyle(1.4 * scale, nucColor, 0.65 * opacity);
  graphics.strokeCircle(x, y, nucRad);

  // 7. Crisp refractive Fresnel membrane rim (guaranteed >= 0.68 visibility even at low HP!)
  tracePoints(graphics, outerContour, true);
  graphics.lineStyle(2.4 * scale, glowHex, Math.min(1.0, Math.max(0.68, 0.90 + rippleAlphaAdd) * opacity * pulseDistress));
  graphics.strokePath();

  // Inner bright glass rim line
  tracePoints(graphics, innerRimContour, true);
  graphics.lineStyle(0.95 * scale, 0xe8fffb, 0.30 * opacity);
  graphics.strokePath();

  // 8. Curved glass crescent specular reflection (upper-left)
  const specArc = [];
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI * 0.86 + (i / 10) * (Math.PI * 0.44);
    specArc.push({
      x: x + Math.cos(a) * baseRad * 0.73 * swimSquash,
      y: y + Math.sin(a) * baseRad * 0.73 * (2.0 - swimSquash)
    });
  }
  tracePoints(graphics, specArc, false);
  graphics.lineStyle(4.2 * scale, 0xffffff, 0.18 * opacity);
  graphics.strokePath();
  tracePoints(graphics, specArc, false);
  graphics.lineStyle(1.8 * scale, 0xf0fffd, 0.56 * opacity);
  graphics.strokePath();
}

/**
 * Smooth easing helpers for cinematic pacing.
 */
export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
