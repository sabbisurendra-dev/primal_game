const Phaser = window.Phaser;
import { STATE } from './state.js?v=2.0.0';
import { audio } from './audio.js?v=2.0.0';
import {
  createParallaxBackdrop,
  renderLivingCell,
  easeInOutCubic,
  easeOutCubic
} from './visuals.js?v=2.0.0';

/**
 * 3-Act 3.6s Micro-Cinematic Awakening:
 * Act 1 (0 - 1450ms):   Thaw & Surge — camera glides in, cocoon warms & pulses, hairline fissures glow.
 * Act 2 (1450 - 2150ms): Hit-Stop & Refraction Shockwave — WebGL barrel pressure warp, additive flash,
 *                        tumbling Nano Banana crystal shards, golden/cyan spark streaks.
 * Act 3 (2150 - 3600ms): Emergence Glide — camera eases back, translucent living cell emerges and
 *                        glides seamlessly to GameScene's idle showcase position.
 */
export default class IntroScene extends Phaser.Scene {
  constructor() {
    super('IntroScene');
    this.isActive = false;
    this.startTime = 0;
    this.hasTriggeredBoom = false;
    this.backdrop = null;
    this.cryoCore = null;
    this.coreGlowOuter = null;
    this.coreGlowInner = null;
    this.flashSprite = null;
    this.cellGlowSprite = null;
    this.fxGraphics = null;
    this.shards = [];
    this.barrelFilter = null;
    this.streakEmitter = null;
    this.emberEmitter = null;
    this.inwardEmitter = null;
    this.totalDuration = 3600;
    this.boomTime = 1450;
  }

  create() {
    const width = this.scale.width;
    const height = this.scale.height;

    this.backdrop = createParallaxBackdrop(this, {
      deepAlpha: 1.0,
      plumesAlpha: 0.48,
      bokehAlpha: 0.48
    });

    const coreX = width * 0.5;
    const coreY = height * 0.44;
    const coreTargetSize = Math.min(width, height) * 0.44;

    this.coreGlowOuter = this.add.image(coreX, coreY, 'soft-glow');
    this.coreGlowOuter.setScale((coreTargetSize * 2.1) / 256);
    this.coreGlowOuter.setTint(0x2ef2d6);
    this.coreGlowOuter.setAlpha(0.28);
    this.coreGlowOuter.setBlendMode(Phaser.BlendModes.ADD);
    this.coreGlowOuter.setDepth(-4);

    this.coreGlowInner = this.add.image(coreX, coreY, 'soft-glow');
    this.coreGlowInner.setScale((coreTargetSize * 0.96) / 256);
    this.coreGlowInner.setTint(0xffb84d);
    this.coreGlowInner.setAlpha(0.38);
    this.coreGlowInner.setBlendMode(Phaser.BlendModes.ADD);
    this.coreGlowInner.setDepth(-2);

    this.cryoCore = this.add.image(coreX, coreY, 'cryo-core');
    this.cryoCore.setScale(coreTargetSize / 768);
    this.cryoCore.setDepth(2);

    this.flashSprite = this.add.image(coreX, coreY, 'soft-glow');
    this.flashSprite.setBlendMode(Phaser.BlendModes.ADD);
    this.flashSprite.setTint(0xfff5db);
    this.flashSprite.setAlpha(0);
    this.flashSprite.setDepth(20);

    this.cellGlowSprite = this.add.image(coreX, coreY, 'soft-glow');
    this.cellGlowSprite.setBlendMode(Phaser.BlendModes.ADD);
    this.cellGlowSprite.setTint(0x2ef2d6);
    this.cellGlowSprite.setAlpha(0);
    this.cellGlowSprite.setDepth(1);

    this.fxGraphics = this.add.graphics();
    this.fxGraphics.setDepth(5);

    // Optional Phaser 4 WebGL Barrel shockwave filter on camera
    try {
      if (this.cameras.main.filters && this.cameras.main.filters.external) {
        this.barrelFilter = this.cameras.main.filters.external.addBarrel(1.0);
      }
    } catch (e) {
      this.barrelFilter = null;
    }

    // Prepare GPU particle emitters for shatter burst
    try {
      this.streakEmitter = this.add.particles(coreX, coreY, 'spark-streak', {
        speed: { min: 180, max: 620 },
        angle: { min: 0, max: 360 },
        rotate: { onEmit: (p) => Math.atan2(p.velocityY, p.velocityX) * (180 / Math.PI) },
        scaleX: { start: 1.4, end: 0.2 },
        scaleY: { start: 0.75, end: 0.1 },
        alpha: { start: 0.95, end: 0.0 },
        lifespan: { min: 450, max: 1100 },
        tint: [0xfff0c2, 0xffb84d, 0x2ef2d6, 0xb8fff5],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false
      });
      this.streakEmitter.setDepth(12);

      this.emberEmitter = this.add.particles(coreX, coreY, 'soft-glow', {
        speed: { min: 60, max: 340 },
        angle: { min: 0, max: 360 },
        scale: { start: 0.18, end: 0.0 },
        alpha: { start: 0.9, end: 0.0 },
        lifespan: { min: 900, max: 2100 },
        drag: 160,
        tint: [0xffbe42, 0x2ef2d6, 0xe8fffb],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false
      });
      this.emberEmitter.setDepth(11);
    } catch (e) {
      this.streakEmitter = null;
      this.emberEmitter = null;
    }

    this.game.events.off('trigger-awaken');
    this.game.events.on('trigger-awaken', () => {
      this.startIntroSequence();
    });

    if (STATE.isIntro && !STATE.isCoverScreen && !this.isActive) {
      this.startIntroSequence();
    }

    this.scale.on('resize', this.handleResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.handleResize, this);
      this.clearShards();
    });
  }

  clearShards() {
    this.shards.forEach((s) => s.sprite.destroy());
    this.shards = [];
  }

  handleResize(gameSize) {
    if (this.backdrop) this.backdrop.resize(gameSize.width, gameSize.height);
  }

  startIntroSequence() {
    this.isActive = true;
    this.startTime = this.time.now;
    this.hasTriggeredBoom = false;
    this.clearShards();

    const width = this.scale.width;
    const height = this.scale.height;
    const coreX = width * 0.5;
    const coreY = height * 0.44;

    // Build pool of 26 Nano Banana crystal shard sprites ready to shatter radially
    for (let i = 0; i < 26; i++) {
      const key = i % 2 === 0 ? 'ice-shard-1' : 'ice-shard-2';
      const angle = (i / 26) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      const depth = 0.55 + Math.random() * 1.15;
      const dist = 16 + Math.random() * 48;
      const sp = this.add.image(coreX + Math.cos(angle) * dist, coreY + Math.sin(angle) * dist, key);
      sp.setVisible(false);
      sp.setDepth(depth < 0.85 ? 14 : 6);
      sp.setBlendMode(Phaser.BlendModes.ADD);
      const baseScale = (0.14 + Math.random() * 0.22) / depth;
      sp.setScale(baseScale);
      sp.setRotation(angle + Math.random() * Math.PI);

      this.shards.push({
        sprite: sp,
        angle,
        depth,
        vx: 0,
        vy: 0,
        rotSpeed: 0,
        alpha: 1.0,
        baseScale
      });
    }
  }

  triggerShatter(coreX, coreY) {
    this.hasTriggeredBoom = true;
    audio.playAwakeningBoom();

    // Hide frozen cocoon
    if (this.cryoCore) this.cryoCore.setVisible(false);
    if (this.coreGlowOuter) this.coreGlowOuter.setAlpha(0.18);
    if (this.coreGlowInner) this.coreGlowInner.setAlpha(0.0);

    // Subtle cinematic micro-shake
    this.cameras.main.shake(380, 0.0085);

    // Launch tumbling Nano Banana crystal shards with viscous underwater drag
    this.shards.forEach((s) => {
      s.sprite.setVisible(true);
      const speed = (6.5 + Math.random() * 14.5) / s.depth;
      s.vx = Math.cos(s.angle) * speed;
      s.vy = Math.sin(s.angle) * speed;
      s.rotSpeed = ((Math.random() - 0.5) * 0.14) / s.depth;
      s.alpha = 1.0;
    });

    // Fire GPU additive light streaks & golden-cyan embers (no rainbow confetti!)
    if (this.streakEmitter) {
      this.streakEmitter.setPosition(coreX, coreY);
      this.streakEmitter.explode(42);
    }
    if (this.emberEmitter) {
      this.emberEmitter.setPosition(coreX, coreY);
      this.emberEmitter.explode(85);
    }
  }

  update(time, delta) {
    if (!this.isActive) return;

    const width = this.scale.width;
    const height = this.scale.height;
    const elapsed = time - this.startTime;
    const dt = Math.min(delta, 50) / 16.6;

    const coreX = width * 0.5;
    const coreY = height * 0.44;
    const coreTargetSize = Math.min(width, height) * 0.44;
    const isMobile = width <= 768;

    // Seamless backdrop update
    if (this.backdrop) {
      this.backdrop.update(time, delta, {
        scrollSpeed: elapsed >= this.boomTime ? 0.95 : 0.32,
        pointerX: coreX,
        pointerY: coreY,
        width,
        height
      });
    }

    this.fxGraphics.clear();

    // --- ACT 1: THAW & SURGE (0 - 1450ms) ---
    if (elapsed < this.boomTime) {
      const u = Math.min(1, elapsed / this.boomTime);
      const easeU = easeInOutCubic(u);

      // Smooth cinematic zoom-in
      this.cameras.main.setZoom(1.0 + easeU * 0.22);

      // Rising micro-vibration as spark fights free of the ice
      const vib = Math.pow(u, 2.4) * 5.2;
      const vx = (Math.random() - 0.5) * vib;
      const vy = (Math.random() - 0.5) * vib;

      if (this.cryoCore) {
        this.cryoCore.setPosition(coreX + vx, coreY + vy);
        this.cryoCore.setScale((coreTargetSize / 768) * (1.0 + easeU * 0.14));
        this.cryoCore.setRotation(Math.sin(time * 0.015) * 0.025 * u);
      }
      if (this.coreGlowOuter) {
        this.coreGlowOuter.setPosition(coreX, coreY);
        this.coreGlowOuter.setScale(((coreTargetSize * 2.1) / 256) * (1.0 + easeU * 0.55));
        this.coreGlowOuter.setAlpha(0.28 + easeU * 0.45);
      }
      if (this.coreGlowInner) {
        this.coreGlowInner.setPosition(coreX, coreY);
        this.coreGlowInner.setScale(((coreTargetSize * 0.96) / 256) * (1.0 + easeU * 0.75));
        this.coreGlowInner.setAlpha(0.38 + easeU * 0.58);
      }

      // Luminous branching fissure filaments radiating across the cocoon
      const fissures = 10;
      const fissureReach = coreTargetSize * (0.28 + easeU * 0.36);
      for (let k = 0; k < fissures; k++) {
        const a = (k / fissures) * Math.PI * 2 + 0.18;
        const color = k % 2 === 0 ? 0xffd166 : 0x7efce8;
        this.fxGraphics.lineStyle(1.4 + easeU * 1.8, color, 0.25 + easeU * 0.72);
        this.fxGraphics.beginPath();
        let px = coreX;
        let py = coreY;
        this.fxGraphics.moveTo(px, py);
        for (let seg = 1; seg <= 4; seg++) {
          const st = seg / 4;
          const jitter = Math.sin(k * 7.3 + seg * 3.1) * 16 * st;
          px = coreX + Math.cos(a) * fissureReach * st + Math.cos(a + Math.PI / 2) * jitter;
          py = coreY + Math.sin(a) * fissureReach * st + Math.sin(a + Math.PI / 2) * jitter;
          this.fxGraphics.lineTo(px, py);
        }
        this.fxGraphics.strokePath();
      }
      return;
    }

    // --- ACT 2 & 3 TRIGGER ---
    if (!this.hasTriggeredBoom) {
      this.triggerShatter(coreX, coreY);
    }

    const post = elapsed - this.boomTime;
    const postDur = this.totalDuration - this.boomTime;
    const pU = Math.min(1, post / postDur);

    // Subtle 60ms visual flash peak + smooth exponential falloff
    if (this.flashSprite) {
      const flashAlpha = post < 65 ? 0.92 : Math.max(0, 0.92 * Math.pow(1 - Math.min(1, (post - 65) / 480), 2.4));
      this.flashSprite.setPosition(coreX, coreY);
      this.flashSprite.setScale(1.8 + Math.min(1, post / 480) * 5.2);
      this.flashSprite.setAlpha(flashAlpha);
    }

    // Phaser 4 WebGL Barrel shockwave distortion pulse (1.0 -> 1.24 -> 0.97 -> 1.0)
    if (this.barrelFilter) {
      const wT = Math.min(1, post / 700);
      if (wT < 1) {
        const warp = 1.0 + Math.sin(wT * Math.PI * 1.45) * 0.24 * Math.pow(1 - wT, 1.8);
        this.barrelFilter.amount = warp;
      } else {
        this.barrelFilter.amount = 1.0;
      }
    }

    // Smooth soft-glow expanding pressure ring (replaces flat 2px red circle)
    if (post < 950) {
      const rT = easeOutCubic(post / 950);
      const ringR = coreTargetSize * (0.25 + rT * 2.4);
      const ringAlpha = (1.0 - rT) * 0.62;
      this.fxGraphics.lineStyle(12 * (1 - rT * 0.6), 0x2ef2d6, ringAlpha * 0.28);
      this.fxGraphics.strokeCircle(coreX, coreY, ringR);
      this.fxGraphics.lineStyle(2.4 * (1 - rT * 0.5), 0xfff0c2, ringAlpha * 0.85);
      this.fxGraphics.strokeCircle(coreX, coreY, ringR);
    }

    // Update tumbling Nano Banana crystal shards with viscous drag
    this.shards.forEach((s) => {
      if (!s.sprite.visible || s.alpha <= 0.01) return;
      s.vx *= Math.pow(0.955, dt);
      s.vy *= Math.pow(0.955, dt);
      s.sprite.x += s.vx * dt;
      s.sprite.y += s.vy * dt;
      s.sprite.rotation += s.rotSpeed * dt;
      s.alpha = Math.max(0, s.alpha - 0.014 * dt);
      s.sprite.setAlpha(s.alpha);
      if (s.alpha <= 0.01) s.sprite.setVisible(false);
    });

    // Camera eases smoothly back to 1.0
    const zoomEase = easeOutCubic(Math.min(1, post / 1100));
    this.cameras.main.setZoom(1.22 - zoomEase * 0.22);

    // --- ACT 3: EMERGENCE GLIDE TO GAMESCENE IDLE SHOWCASE ---
    const destX = isMobile ? width * 0.24 : width * 0.26;
    const destY = height * 0.5;
    const glideT = easeInOutCubic(Math.max(0, Math.min(1, (post - 220) / 1700)));

    const cellX = coreX + (destX - coreX) * glideT;
    const cellY = coreY + (destY - coreY) * glideT;
    const baseRadius = isMobile ? 42 : 68;
    const emergeScale = (0.55 + easeOutCubic(Math.min(1, post / 520)) * 0.90) * (1.0 + 0.0 * glideT);
    const cellAlpha = Math.min(1, post / 360);

    if (this.cellGlowSprite) {
      this.cellGlowSprite.setPosition(cellX, cellY);
      this.cellGlowSprite.setScale((baseRadius * emergeScale * 4.4) / 256);
      this.cellGlowSprite.setAlpha(0.32 * cellAlpha);
    }

    renderLivingCell(this.fxGraphics, {
      x: cellX,
      y: cellY,
      radius: baseRadius,
      time,
      scale: emergeScale,
      opacity: cellAlpha,
      glowHex: 0x2ef2d6,
      secondaryHex: 0xffbe42,
      vy: (destY - coreY) * (1 - glideT) * 0.04,
      flowSpeed: 2.4 - glideT * 0.9,
      reproPct: 0.15,
      healthPct: 0.55,
      swimSquash: 1.0 + Math.sin(time * 0.008) * 0.045
    });

    if (pU >= 1.0) {
      this.isActive = false;
      if (this.barrelFilter) this.barrelFilter.amount = 1.0;
      this.game.events.emit('intro-complete');
    }
  }
}
