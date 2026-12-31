const Phaser = window.Phaser;
import { createParallaxBackdrop } from './visuals.js?v=2.0.0';

export default class CoverScene extends Phaser.Scene {
  constructor() {
    super('CoverScene');
    this.backdrop = null;
    this.cryoCore = null;
    this.coreGlowOuter = null;
    this.coreGlowInner = null;
    this.crackGraphics = null;
    this.sparkEmitter = null;
    this.pointerPos = { x: 0, y: 0 };
    this.smoothPX = 0;
    this.smoothPY = 0;
    this._onWindowPointerMove = null;
  }

  create() {
    const width = this.scale.width;
    const height = this.scale.height;
    this.pointerPos.x = width * 0.5;
    this.pointerPos.y = height * 0.45;

    // 1. Shared 3-layer Nano Banana parallax backdrop + caustic refraction + marine snow
    this.backdrop = createParallaxBackdrop(this, {
      deepAlpha: 1.0,
      plumesAlpha: 0.46,
      bokehAlpha: 0.46
    });

    const coreX = width * 0.5;
    const coreY = height * 0.44;
    const coreTargetSize = Math.min(width, height) * 0.44;
    const coreScale = coreTargetSize / 768;

    // 2. Real additive volumetric glow halos behind the Nano Banana cryo-core
    this.coreGlowOuter = this.add.image(coreX, coreY, 'soft-glow');
    this.coreGlowOuter.setScale((coreTargetSize * 2.1) / 256);
    this.coreGlowOuter.setTint(0x2ef2d6);
    this.coreGlowOuter.setAlpha(0.26);
    this.coreGlowOuter.setBlendMode(Phaser.BlendModes.ADD);
    this.coreGlowOuter.setDepth(-4);

    this.coreGlowInner = this.add.image(coreX, coreY, 'soft-glow');
    this.coreGlowInner.setScale((coreTargetSize * 0.95) / 256);
    this.coreGlowInner.setTint(0xffb84d);
    this.coreGlowInner.setAlpha(0.36);
    this.coreGlowInner.setBlendMode(Phaser.BlendModes.ADD);
    this.coreGlowInner.setDepth(-2);

    // 3. Centerpiece Nano Banana dormant cryo-mineral cocoon
    this.cryoCore = this.add.image(coreX, coreY, 'cryo-core');
    this.cryoCore.setScale(coreScale);
    this.cryoCore.setDepth(2);

    // 4. Delicate bioluminescent fracture filaments reacting to cursor proximity
    this.crackGraphics = this.add.graphics();
    this.crackGraphics.setDepth(3);

    // 5. Rising GPU ember/ice micro-sparks around the cocoon
    try {
      this.sparkEmitter = this.add.particles(coreX, coreY, 'soft-glow', {
        x: { min: -coreTargetSize * 0.35, max: coreTargetSize * 0.35 },
        y: { min: -coreTargetSize * 0.25, max: coreTargetSize * 0.35 },
        speedY: { min: -38, max: -12 },
        speedX: { min: -14, max: 14 },
        scale: { start: 0.055, end: 0.0 },
        alpha: { start: 0.72, end: 0.0 },
        lifespan: { min: 1800, max: 3600 },
        tint: [0x2ef2d6, 0x9ff7ea, 0xffc857],
        frequency: 130,
        quantity: 1,
        maxParticles: 40,
        blendMode: Phaser.BlendModes.ADD
      });
      this.sparkEmitter.setDepth(4);
    } catch (e) {
      this.sparkEmitter = null;
    }

    // Listen to window pointermove because #modal-awaken overlay sits above canvas
    this._onWindowPointerMove = (e) => {
      this.pointerPos.x = e.clientX;
      this.pointerPos.y = e.clientY;
    };
    window.addEventListener('pointermove', this._onWindowPointerMove, { passive: true });

    this.scale.on('resize', this.handleResize, this);
    this.events.once('shutdown', () => {
      if (this._onWindowPointerMove) {
        window.removeEventListener('pointermove', this._onWindowPointerMove);
      }
      this.scale.off('resize', this.handleResize, this);
    });
  }

  handleResize(gameSize) {
    const width = gameSize.width;
    const height = gameSize.height;
    if (this.backdrop) this.backdrop.resize(width, height);

    const coreTargetSize = Math.min(width, height) * 0.44;
    if (this.cryoCore) this.cryoCore.setScale(coreTargetSize / 768);
    if (this.coreGlowOuter) this.coreGlowOuter.setScale((coreTargetSize * 2.1) / 256);
    if (this.coreGlowInner) this.coreGlowInner.setScale((coreTargetSize * 0.95) / 256);
  }

  update(time, delta) {
    const width = this.scale.width;
    const height = this.scale.height;
    const dt = Math.min(delta, 50) / 16.6;

    // Update seamless parallax backdrop
    if (this.backdrop) {
      this.backdrop.update(time, delta, {
        scrollSpeed: 0.28,
        pointerX: this.pointerPos.x,
        pointerY: this.pointerPos.y,
        width,
        height
      });
    }

    // Smooth parallax coordinates
    const targetPX = (this.pointerPos.x / Math.max(1, width) - 0.5) * 2;
    const targetPY = (this.pointerPos.y / Math.max(1, height) - 0.5) * 2;
    this.smoothPX += (targetPX - this.smoothPX) * Math.min(1, 0.06 * dt);
    this.smoothPY += (targetPY - this.smoothPY) * Math.min(1, 0.06 * dt);

    const baseX = width * 0.5;
    const baseY = height * 0.44;
    const floatY = Math.sin(time * 0.0012) * 9;
    const cx = baseX - this.smoothPX * 28;
    const cy = baseY - this.smoothPY * 20 + floatY;

    // Cursor proximity warmth intensifies heartbeat when hovering the cocoon
    const dist = Math.hypot(this.pointerPos.x - baseX, this.pointerPos.y - baseY);
    const coreTargetSize = Math.min(width, height) * 0.44;
    const hoverFactor = Math.max(0, 1.0 - dist / (coreTargetSize * 0.95));
    const breath = Math.sin(time * (0.0022 + hoverFactor * 0.0025));

    if (this.cryoCore) {
      this.cryoCore.setPosition(cx, cy);
      this.cryoCore.setRotation(Math.sin(time * 0.0005) * 0.035 + this.smoothPX * 0.04);
      const scalePulse = (coreTargetSize / 768) * (1.0 + breath * 0.018 + hoverFactor * 0.045);
      this.cryoCore.setScale(scalePulse);
    }

    if (this.coreGlowOuter) {
      this.coreGlowOuter.setPosition(cx, cy);
      this.coreGlowOuter.setScale(((coreTargetSize * 2.15) / 256) * (1.0 + breath * 0.06 + hoverFactor * 0.14));
      this.coreGlowOuter.setAlpha(0.22 + breath * 0.06 + hoverFactor * 0.16);
    }

    if (this.coreGlowInner) {
      this.coreGlowInner.setPosition(cx, cy);
      this.coreGlowInner.setScale(((coreTargetSize * 0.96) / 256) * (1.0 + breath * 0.09 + hoverFactor * 0.18));
      this.coreGlowInner.setAlpha(0.28 + breath * 0.10 + hoverFactor * 0.25);
    }

    if (this.sparkEmitter) {
      this.sparkEmitter.setPosition(cx, cy);
    }

    // Draw subtle bioluminescent hairline filament rays pulsing from the cocoon on hover
    this.crackGraphics.clear();
    const rayAlpha = 0.08 + hoverFactor * 0.34;
    if (rayAlpha > 0.09) {
      const rayCount = 8;
      for (let i = 0; i < rayCount; i++) {
        const baseA = (i / rayCount) * Math.PI * 2 + time * 0.00018;
        const rStart = coreTargetSize * 0.30;
        const rEnd = coreTargetSize * (0.48 + hoverFactor * 0.24 + 0.04 * Math.sin(time * 0.003 + i * 1.7));
        const midA = baseA + Math.sin(time * 0.002 + i) * 0.08;
        const rMid = (rStart + rEnd) * 0.5;
        this.crackGraphics.lineStyle(1.4, i % 2 === 0 ? 0x2ef2d6 : 0xffbe42, rayAlpha * (0.65 + 0.35 * Math.sin(time * 0.004 + i)));
        this.crackGraphics.beginPath();
        this.crackGraphics.moveTo(cx + Math.cos(baseA) * rStart, cy + Math.sin(baseA) * rStart);
        this.crackGraphics.lineTo(cx + Math.cos(midA) * rMid, cy + Math.sin(midA) * rMid);
        this.crackGraphics.lineTo(cx + Math.cos(baseA) * rEnd, cy + Math.sin(baseA) * rEnd);
        this.crackGraphics.strokePath();
      }
    }
  }
}
