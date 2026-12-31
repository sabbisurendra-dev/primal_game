const Phaser = window.Phaser;
import { STATE, CONFIG, STATE_CONTROLLER, triggerMilestoneFlash } from './state.js?v=2.0.1';
import { createParallaxBackdrop, renderLivingCell, tracePoints } from './visuals.js?v=2.0.1';

class MembranePoint {
  constructor(angle, baseRadius) {
    this.angle = angle;
    this.baseRadius = baseRadius;
    this.offset = 0;
    this.velocity = 0;
    this.targetOffset = 0;
  }

  update(massScale, delta, time) {
    const k = 0.08;
    const damping = 0.87;
    const dt = Math.min(delta, 50) / 16.6;

    const primaryLobe = Math.sin(time * 0.0014 + this.angle * 2.0) * (6.2 * massScale);
    const secondaryLobe = Math.cos(time * 0.0026 + this.angle * 3.0) * (3.8 * massScale);
    const ripple = Math.sin(time * 0.0052 - this.angle * 5.0) * (1.8 * massScale);

    this.targetOffset = primaryLobe + secondaryLobe + ripple;

    const force = k * (this.targetOffset - this.offset);
    this.velocity += force * dt;
    this.velocity *= Math.pow(damping, dt);
    this.offset += this.velocity * dt;
  }
}

class AbsorptionParticle {
  constructor(startX, startY, endX, endY, color, duration = 760) {
    this.startX = startX;
    this.startY = startY;
    this.endX = endX;
    this.endY = endY;
    this.cpX = startX + (endX - startX) * 0.48;
    this.cpY = startY + (Math.random() - 0.5) * 220;
    this.color = color;
    this.duration = duration;
    this.time = 0;
    this.x = startX;
    this.y = startY;
  }

  update(delta) {
    this.time += delta;
    const t = Math.min(1.0, this.time / this.duration);
    if (t < 0) return true;
    const mt = 1 - t;
    this.x = mt * mt * this.startX + 2 * mt * t * this.cpX + t * t * this.endX;
    this.y = mt * mt * this.startY + 2 * mt * t * this.cpY + t * t * this.endY;
    return t < 1.0;
  }
}

const QUALITY_PALETTE = {
  best: { hex: 0x34f5a8, glow: 0x52ffb8, gold: 0xffd166, tex: 'entity-best' },
  ok: { hex: 0x9fd8ff, glow: 0x7dd3fc, gold: 0xe2e8f0, tex: 'entity-ok' },
  worst: { hex: 0xff3b5c, glow: 0xff6b3d, gold: 0xff9f43, tex: 'entity-worst' }
};

export default class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
    this.backdrop = null;
    this.streamGraphics = null;
    this.graphics = null;
    this.overlayGraphics = null;
    this.playerGlowSprite = null;
    this.absorptionParticles = [];
    this.membranePoints = [];
    this.entityPool = [];
    this.sporePool = [];
    this.player = null;
    this.barrelFilter = null;
    this.barrelPulse = 0;
    this.burstEmitter = null;
    this.streakEmitter = null;
    this.wakeEmitter = null;
    this.showcaseScale = 1.45;
    this.pointerDownPos = null;
    this.pointerDownTime = 0;
    this.lastPointer = { x: 0, y: 0 };
    this.buttonHoveredIndex = null;
    this.worldHoveredIndex = null;
  }

  create() {
    const width = this.scale.width;
    const height = this.scale.height;
    const isMobile = width <= 768;

    this.lastPointer.x = width * 0.5;
    this.lastPointer.y = height * 0.5;

    // 1. Seamless Nano Banana 3-layer parallax backdrop + caustic refraction + marine snow
    this.backdrop = createParallaxBackdrop(this, {
      deepAlpha: 1.0,
      plumesAlpha: 0.45,
      bokehAlpha: 0.42
    });

    // Graphics layers (clean depth separation)
    this.streamGraphics = this.add.graphics();
    this.streamGraphics.setDepth(2);

    this.graphics = this.add.graphics();
    this.graphics.setDepth(12);

    this.overlayGraphics = this.add.graphics();
    this.overlayGraphics.setDepth(18);

    // Real additive volumetric glow halo behind the player cell
    this.playerGlowSprite = this.add.image(width * 0.26, height / 2, 'soft-glow');
    this.playerGlowSprite.setBlendMode(Phaser.BlendModes.ADD);
    this.playerGlowSprite.setTint(0x2ef2d6);
    this.playerGlowSprite.setAlpha(0.32);
    this.playerGlowSprite.setDepth(10);

    // Optional Phaser 4 WebGL Barrel warp filter for acid impact feedback
    try {
      if (this.cameras.main.filters && this.cameras.main.filters.external) {
        this.barrelFilter = this.cameras.main.filters.external.addBarrel(1.0);
      }
    } catch (e) {
      this.barrelFilter = null;
    }

    // GPU Particle Emitters (replaces flat fillCircle splashes)
    try {
      this.burstEmitter = this.add.particles(0, 0, 'soft-glow', {
        speed: { min: 70, max: 290 },
        angle: { min: 0, max: 360 },
        scale: { start: 0.14, end: 0.0 },
        alpha: { start: 0.85, end: 0.0 },
        lifespan: { min: 380, max: 900 },
        drag: 160,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false
      });
      this.burstEmitter.setDepth(20);

      this.streakEmitter = this.add.particles(0, 0, 'spark-streak', {
        speed: { min: 140, max: 420 },
        angle: { min: 0, max: 360 },
        rotate: { onEmit: (p) => Math.atan2(p.velocityY, p.velocityX) * (180 / Math.PI) },
        scaleX: { start: 0.85, end: 0.15 },
        scaleY: { start: 0.45, end: 0.08 },
        alpha: { start: 0.88, end: 0.0 },
        lifespan: { min: 280, max: 620 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false
      });
      this.streakEmitter.setDepth(21);

      this.wakeEmitter = this.add.particles(0, 0, 'soft-glow', {
        speed: { min: 30, max: 95 },
        angle: { min: 160, max: 200 },
        scale: { start: 0.06, end: 0.0 },
        alpha: { start: 0.55, end: 0.0 },
        lifespan: { min: 300, max: 650 },
        tint: [0x2ef2d6, 0x9ff7ea, 0xffd166],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false
      });
      this.wakeEmitter.setDepth(9);
    } catch (e) {
      this.burstEmitter = null;
      this.streakEmitter = null;
      this.wakeEmitter = null;
    }

    // Spawn at IntroScene's Act 3 landing position for zero-jump handoff
    const startShowcaseX = isMobile ? width * 0.24 : width * 0.26;
    const baseRadius = isMobile ? 42 : 68;
    this.showcaseScale = STATE.isPlaying ? 1.0 : 1.45;

    this.player = {
      x: STATE.isPlaying ? (isMobile ? width * 0.16 : 190) : startShowcaseX,
      y: height / 2,
      targetY: height / 2,
      vx: 0,
      vy: 0,
      ax: 0,
      ay: 0,
      mass: 1.0,
      radius: baseRadius,
      targetRadius: baseRadius,
      massScale: 1.0,
      steerOffset: 0,
      rippleTime: 0,
      rippleDuration: 380,
      reproOrganelleAlpha: 0,
      ghosts: [],
      glowColorRGB: { r: 46, g: 242, b: 214 },
      glowHex: 0x2ef2d6
    };

    this.ringPulseScale = 0.0;
    this.ringPulseAlpha = 0.0;
    this.cameraZoom = 1.0;

    // Power-up spores
    this.lastSporeSpawnTime = 0;
    this.spores = [];

    // Screen shake decay
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
    this.shakeDecay = 0;

    // Pre-build reusable sprite pools for path entities (3 streams * 12 items = 36) & spores (6)
    this.buildSpritePools();

    this.initMembrane();

    // Inputs
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys({
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      d: Phaser.Input.Keyboard.KeyCodes.D
    });

    // Dual Controls: Direct In-World Stream Hover & Click + Hold-to-Steer
    this.input.on('pointermove', (pointer) => {
      this.lastPointer.x = pointer.x;
      this.lastPointer.y = pointer.y;
      if (STATE.isPlaying && !STATE.isTransitioning) {
        this.updateWorldStreamHover(pointer.x, pointer.y);
      } else {
        this.setWorldHover(null);
      }
    });

    this.input.on('pointerdown', (pointer) => {
      this.pointerDownPos = { x: pointer.x, y: pointer.y };
      this.pointerDownTime = performance.now();
    });

    this.input.on('pointerup', (pointer) => {
      if (!STATE.isPlaying || STATE.isTransitioning) {
        this.pointerDownPos = null;
        return;
      }
      const downPos = this.pointerDownPos;
      this.pointerDownPos = null;
      if (!downPos) return;

      const elapsed = performance.now() - this.pointerDownTime;
      const moved = Math.hypot(pointer.x - downPos.x, pointer.y - downPos.y);

      // Quick tap/click directly on one of the glowing Bezier currents selects it!
      if (elapsed < 280 && moved < 16) {
        const hitIdx = this.findClosestPathAtPoint(pointer.x, pointer.y, 74);
        if (hitIdx !== null) {
          STATE_CONTROLLER.choosePath(hitIdx);
        }
      }
    });

    // Expose hook for main.js HUD directional buttons to highlight in-world currents
    window.renderer = this;
    window.setHUDPathHover = (idx) => {
      this.buttonHoveredIndex = idx;
      this.syncActiveHoverState();
    };

    this.scale.on('resize', this.resize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.resize, this);
    });

    if (STATE.isPlaying) {
      this.generatePaths();
    }
  }

  buildSpritePools() {
    this.entityPool = [];
    for (let i = 0; i < 42; i++) {
      const glow = this.add.image(-200, -200, 'soft-glow');
      glow.setBlendMode(Phaser.BlendModes.ADD);
      glow.setVisible(false);
      glow.setDepth(5);

      const spr = this.add.image(-200, -200, 'entity-ok');
      spr.setVisible(false);
      spr.setDepth(7);

      this.entityPool.push({ sprite: spr, glow });
    }

    this.sporePool = [];
    for (let i = 0; i < 6; i++) {
      const glow = this.add.image(-200, -200, 'soft-glow');
      glow.setBlendMode(Phaser.BlendModes.ADD);
      glow.setVisible(false);
      glow.setDepth(8);

      const spr = this.add.image(-200, -200, 'spore-speed');
      spr.setVisible(false);
      spr.setDepth(9);

      this.sporePool.push({ sprite: spr, glow });
    }
  }

  enterGameplayTransition() {
    const height = this.scale.height;
    if (this.player) {
      this.player.targetY = height / 2;
      this.player.steerOffset = 0;
    }
    this.generatePaths();
  }

  setWorldHover(idx) {
    if (this.worldHoveredIndex === idx) return;
    this.worldHoveredIndex = idx;
    this.syncActiveHoverState();
  }

  syncActiveHoverState() {
    const activeIdx = this.buttonHoveredIndex !== null ? this.buttonHoveredIndex : this.worldHoveredIndex;
    STATE.hoveredPathIndex = activeIdx;

    if (this.game && this.game.canvas) {
      this.game.canvas.style.cursor =
        STATE.isPlaying && !STATE.isTransitioning && this.worldHoveredIndex !== null ? 'pointer' : 'default';
    }

    const btnIds = ['btn-up', 'btn-forward', 'btn-down'];
    btnIds.forEach((id, i) => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.toggle('is-hovered', activeIdx === i);
      }
    });
  }

  findClosestPathAtPoint(px, py, maxDist = 70) {
    if (!STATE.paths || STATE.paths.length === 0 || !this.player) return null;
    if (px < this.player.x + 56) return null;

    let bestIdx = null;
    let minDist = maxDist;

    STATE.paths.forEach((p, idx) => {
      for (let s = 1; s <= 24; s++) {
        const t = s / 24;
        const pt = this.getBezierPoint(p, t, 0);
        const d = Math.hypot(px - pt.x, py - pt.y);
        if (d < minDist) {
          minDist = d;
          bestIdx = idx;
        }
      }
    });
    return bestIdx;
  }

  updateWorldStreamHover(px, py) {
    const hitIdx = this.findClosestPathAtPoint(px, py, 70);
    this.setWorldHover(hitIdx);
  }

  initMembrane() {
    this.membranePoints = [];
    const numPoints = 18;
    for (let i = 0; i < numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2;
      this.membranePoints.push(new MembranePoint(angle, this.player.radius));
    }
  }

  emitSplash(x, y, hex, count = 22, includeStreaks = false) {
    if (this.burstEmitter) {
      this.burstEmitter.setParticleTint([hex, 0xffffff]);
      this.burstEmitter.setPosition(x, y);
      this.burstEmitter.explode(count);
    }
    if (includeStreaks && this.streakEmitter) {
      this.streakEmitter.setParticleTint([hex, 0xffd166]);
      this.streakEmitter.setPosition(x, y);
      this.streakEmitter.explode(Math.round(count * 0.65));
    }
  }

  spawnBestPathBurst(x, y) {
    this.emitSplash(x, y, 0x34f5a8, 18, true);
  }

  spawnChoiceSplash(x, y, quality) {
    const pal = QUALITY_PALETTE[quality] || QUALITY_PALETTE.ok;
    this.emitSplash(x, y, pal.hex, 28, quality !== 'ok');
  }

  spawnNutrientAbsorptionTrail() {
    const width = this.scale.width;
    const height = this.scale.height;
    for (let i = 0; i < 8; i++) {
      const startX = width + 10;
      const startY = Math.random() * height;
      const delay = i * 55;
      const p = new AbsorptionParticle(startX, startY, this.player.x, this.player.y, 0x34f5a8, 760);
      p.time = -delay;
      this.absorptionParticles.push(p);
    }
  }

  triggerMembraneRipple() {
    this.player.rippleTime = 380;
  }

  triggerRingPulse() {
    this.ringPulseScale = 0.0;
    this.ringPulseAlpha = 0.92;
  }

  resize(gameSize) {
    const width = gameSize.width;
    const height = gameSize.height;
    const isMobile = width <= 768;

    if (this.backdrop) this.backdrop.resize(width, height);

    const baseRad = isMobile ? 42 : 68;
    this.player.radius = baseRad;
    this.player.targetRadius = baseRad;
    this.player.x = STATE.isPlaying ? (isMobile ? width * 0.16 : 190) : (isMobile ? width * 0.24 : width * 0.26);

    const minY = isMobile ? 150 : 190;
    const maxY = height - 135;
    this.player.y = Math.max(minY, Math.min(maxY, this.player.y));
    this.player.targetY = Math.max(minY, Math.min(maxY, this.player.targetY));

    if (STATE.isPlaying) {
      this.generatePaths();
    }
  }

  generatePaths() {
    const width = this.scale.width;
    const height = this.scale.height;
    const startX = this.player.x;
    const startY = this.player.y;
    const endX = width - (width <= 768 ? 50 : 115);

    const qualities = ['best', 'ok', 'worst'];
    if (STATE.hasLifeline) {
      qualities[0] = 'best';
    }

    for (let i = qualities.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [qualities[i], qualities[j]] = [qualities[j], qualities[i]];
    }

    const isMobile = width <= 768;
    const minY = isMobile ? 172 : 225;
    const maxY = height - (isMobile ? 150 : 145);
    const gap = Math.min(185, (maxY - minY) * 0.35);
    const middleY = Math.max(minY + gap, Math.min(maxY - gap, startY));
    const endYPositions = [middleY - gap, middleY, middleY + gap];

    STATE.paths = [];
    for (let i = 0; i < 3; i++) {
      const endY = endYPositions[i];
      const cp1X = startX + (endX - startX) * 0.34;
      const cp1Y = startY + (endY - startY) * 0.44;
      const cp2X = startX + (endX - startX) * 0.66;
      const cp2Y = endY;

      STATE.paths.push({
        index: i,
        quality: qualities[i],
        startY,
        endY,
        cp1X,
        cp1Y,
        cp2X,
        cp2Y,
        endX,
        particles: this.generatePathNutrients(qualities[i])
      });
    }

    this.pathGenerationTime = Date.now();
    if (window.updateButtonVisuals) {
      window.updateButtonVisuals();
    }
  }

  generatePathNutrients(quality) {
    const list = [];
    const count = 9;
    for (let i = 0; i < count; i++) {
      list.push({
        t: (i + 0.35) / count,
        scaleBase: quality === 'best' ? 0.165 + Math.random() * 0.04 : 0.145 + Math.random() * 0.035,
        pulseOffset: Math.random() * Math.PI * 2,
        rotOffset: Math.random() * Math.PI * 2,
        rotSpeed: (0.0005 + Math.random() * 0.0008) * (Math.random() > 0.5 ? 1 : -1)
      });
    }
    return list;
  }

  getBezierPoint(p, t, shiftX = 0) {
    const mt = 1 - t;
    const mt2 = mt * mt;
    const mt3 = mt2 * mt;
    const t2 = t * t;
    const t3 = t2 * t;

    const x =
      mt3 * (this.player.x - shiftX) +
      3 * mt2 * t * (p.cp1X - shiftX) +
      3 * mt * t2 * (p.cp2X - shiftX) +
      t3 * (p.endX - shiftX);
    const y = mt3 * p.startY + 3 * mt2 * t * p.cp1Y + 3 * mt * t2 * p.cp2Y + t3 * p.endY;

    return { x, y };
  }

  hideSpritePools() {
    this.entityPool.forEach((e) => {
      e.sprite.setVisible(false);
      e.glow.setVisible(false);
    });
    this.sporePool.forEach((s) => {
      s.sprite.setVisible(false);
      s.glow.setVisible(false);
    });
  }

  drawStreamRibbons(time, trT) {
    this.streamGraphics.clear();
    if (!STATE.isPlaying || !STATE.paths || STATE.paths.length === 0) return;

    const hoveredIdx = STATE.hoveredPathIndex;

    STATE.paths.forEach((p, idx) => {
      const shiftX = trT * (p.endX - this.player.x);
      const pal = QUALITY_PALETTE[p.quality] || QUALITY_PALETTE.ok;
      const isHovered = hoveredIdx === idx;
      const isDimmed = hoveredIdx !== null && hoveredIdx !== idx;

      const pts = [];
      const steps = 38;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const pt = this.getBezierPoint(p, t, shiftX);
        if (p.quality === 'worst') {
          const wob = Math.sin(time * 0.006 + t * 14) * 3.5 * Math.sin(t * Math.PI);
          pt.y += wob;
        }
        pts.push(pt);
      }

      const alphaMult = isHovered ? 1.85 : isDimmed ? 0.55 : 1.0;

      // Render smooth feathered ribbons so currents dissolve organically into the abyss (zero flat cut-off!)
      for (let i = 0; i < pts.length - 1; i++) {
        const u = i / (pts.length - 1);
        const startFade = Math.min(1, u / 0.08);
        const endFade = Math.min(1, (1 - u) / 0.24);
        const segFade = startFade * endFade;
        if (segFade <= 0.01) continue;

        const a = pts[i];
        const b = pts[i + 1];

        this.streamGraphics.lineStyle(isHovered ? 34 : 22, pal.hex, Math.min(0.28, 0.068 * alphaMult) * segFade);
        this.streamGraphics.lineBetween(a.x, a.y, b.x, b.y);

        this.streamGraphics.lineStyle(isHovered ? 7.5 : 4.2, pal.glow, Math.min(0.42, 0.14 * alphaMult) * segFade);
        this.streamGraphics.lineBetween(a.x, a.y, b.x, b.y);

        this.streamGraphics.lineStyle(isHovered ? 2.1 : 1.15, pal.gold, Math.min(0.75, 0.24 * alphaMult) * segFade);
        this.streamGraphics.lineBetween(a.x, a.y, b.x, b.y);
      }

      // Flowing traveling highlight pulse along each ribbon (calm pace so reading stays effortless)
      const flowHead = 1.0 - ((time * (0.00011 + STATE.currentSpeed * 0.000035) + idx * 0.33) % 1.0);
      const i0 = Math.max(0, Math.floor((flowHead - 0.12) * steps));
      const i1 = Math.min(steps, Math.ceil(flowHead * steps));
      if (i1 > i0) {
        tracePoints(this.streamGraphics, pts.slice(i0, i1 + 1), false);
        this.streamGraphics.lineStyle(isHovered ? 3.0 : 1.9, 0xffffff, Math.min(0.62, 0.22 * alphaMult));
        this.streamGraphics.strokePath();
      }
    });
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 16.6;
    const width = this.scale.width;
    const height = this.scale.height;
    const isMobile = width <= 768;

    this.graphics.clear();
    this.overlayGraphics.clear();

    // Update seamless Nano Banana parallax backdrop
    if (this.backdrop) {
      this.backdrop.update(time, delta, {
        scrollSpeed: STATE.isPlaying ? STATE.currentSpeed * 0.48 : 0.26,
        pointerX: this.lastPointer.x,
        pointerY: this.lastPointer.y,
        width,
        height
      });
    }

    // Update fork selection timer
    if (STATE.isPlaying && !STATE.isTransitioning) {
      STATE.distanceTraveled += STATE.currentSpeed * (delta / 1000) * 10;

      STATE.forkTimer -= delta / 1000;
      if (STATE.forkTimer <= 0 && STATE.paths && STATE.paths.length > 0) {
        let closestPathIndex = 1;
        let minDist = Infinity;
        STATE.paths.forEach((p, idx) => {
          const dist = Math.abs(this.player.y - p.endY);
          if (dist < minDist) {
            minDist = dist;
            closestPathIndex = idx;
          }
        });
        STATE_CONTROLLER.choosePath(closestPathIndex, true);
      }
    }

    // 1. Continuous vector propulsion physics
    this.player.ax = 0;
    this.player.ay = 0;

    const isImmune = STATE.activeMutation === 'immune' && Date.now() < STATE.mutationExpiration;
    const isSpeedy = STATE.activeMutation === 'speed' && Date.now() < STATE.mutationExpiration;

    let appliedThrust = false;
    let pushDirectionX = 0;
    let pushDirectionY = 0;

    if (STATE.isPlaying) {
      if (this.cursors && this.keys) {
        if (this.cursors.up.isDown || this.keys.w.isDown) {
          pushDirectionY = -1;
          appliedThrust = true;
        } else if (this.cursors.down.isDown || this.keys.s.isDown) {
          pushDirectionY = 1;
          appliedThrust = true;
        }
        if (this.cursors.left.isDown) {
          pushDirectionX = -1;
          appliedThrust = true;
        } else if (this.cursors.right.isDown || this.keys.d.isDown || this.cursors.space.isDown) {
          pushDirectionX = 1;
          appliedThrust = true;
        }
      }

      const pointer = this.input.activePointer;
      // Only steer continuously toward pointer after brief press/drag (so quick clicks cleanly choose streams!)
      const holdElapsed = this.pointerDownPos ? performance.now() - this.pointerDownTime : 0;
      if (pointer && pointer.isDown && holdElapsed > 120) {
        const dx = pointer.x - this.player.x;
        const dy = pointer.y - this.player.y;
        const len = Math.hypot(dx, dy);
        if (len > 14) {
          pushDirectionX = dx / len;
          pushDirectionY = dy / len;
          appliedThrust = true;
        }
      }
    }

    if (appliedThrust) {
      const currentForce = CONFIG.propulsionForce * (isSpeedy ? 2.0 : 1.0);
      this.player.ax = pushDirectionX * currentForce * 0.02;
      this.player.ay = pushDirectionY * currentForce;
      this.player.mass = Math.max(0.4, this.player.mass - CONFIG.propulsionMassCost * dt * 0.01);

      if (this.wakeEmitter && Math.random() < 0.45) {
        this.wakeEmitter.setPosition(this.player.x - this.player.radius * 0.85, this.player.y);
        this.wakeEmitter.explode(1);
      }
    }

    this.player.vx = Phaser.Math.Clamp(this.player.vx + this.player.ax * dt, -0.021, 0.021);
    this.player.vy += this.player.ay * dt;
    this.player.vx *= Math.pow(CONFIG.frictionFactor, dt);
    this.player.vy *= Math.pow(CONFIG.frictionFactor, dt);
    this.player.x += this.player.vx * dt;
    this.player.y += this.player.vy * dt;

    if (STATE.isTransitioning && this.player.targetY !== undefined) {
      this.player.y += (this.player.targetY - this.player.y) * 0.12 * dt;
      this.player.vy = 0;
    }

    // Smoothly transition from Title Showcase position/scale to Gameplay home position/scale
    const targetShowcaseScale = STATE.isPlaying ? 1.0 : 1.45;
    this.showcaseScale += (targetShowcaseScale - this.showcaseScale) * Math.min(1, 0.06 * dt);

    const homeX = STATE.isPlaying
      ? (isMobile ? width * 0.16 : 190)
      : (isMobile ? width * 0.24 : width * 0.26);
    this.player.x += (homeX - this.player.x) * Math.min(1, (STATE.isPlaying ? 0.06 : 0.08) * dt);

    if (!STATE.isPlaying) {
      const idleY = height * 0.5 + Math.sin(time * 0.0011) * 14;
      this.player.y += (idleY - this.player.y) * Math.min(1, 0.05 * dt);
    }

    // Shake decay
    if (this.shakeDecay > 0) {
      this.shakeOffsetX = (Math.random() - 0.5) * this.shakeDecay;
      this.shakeOffsetY = (Math.random() - 0.5) * this.shakeDecay;
      this.shakeDecay *= Math.pow(0.85, dt);
      if (this.shakeDecay < 0.2) {
        this.shakeDecay = 0;
        this.shakeOffsetX = 0;
        this.shakeOffsetY = 0;
      }
    }

    // Optional barrel impact warp decay
    if (this.barrelFilter) {
      if (this.barrelPulse > 0.001) {
        this.barrelPulse *= Math.pow(0.86, dt);
        this.barrelFilter.amount = 1.0 + Math.sin(time * 0.04) * this.barrelPulse;
      } else {
        this.barrelPulse = 0;
        this.barrelFilter.amount = 1.0;
      }
    }

    const minY = isMobile ? 150 : 190;
    const maxY = height - (isMobile ? 120 : 115);
    this.player.y = Phaser.Math.Clamp(this.player.y, minY, maxY);
    this.player.x = Phaser.Math.Clamp(this.player.x, isMobile ? 60 : 95, width - 100);

    // Smooth radius scaling based on health (always legible size even at low HP!)
    const targetRadius = (isMobile ? 34 : 52) + (STATE.health / 100) * (isMobile ? 14 : 22);
    this.player.radius += (targetRadius - this.player.radius) * Math.min(1, 0.05 * dt);

    // Color temperature shift (ALWAYS high contrast against obsidian abyss!)
    let targetRGB = { r: 46, g: 242, b: 214 }; // Stable bioluminescent cyan
    if (STATE.health > 65) {
      targetRGB = { r: 255, g: 196, b: 70 }; // Thriving liquid gold
    } else if (STATE.health < 35) {
      targetRGB = { r: 255, g: 77, b: 109 }; // High-visibility distress crimson-rose
    }
    const lerpSpeed = Math.min(1, 0.045 * dt);
    this.player.glowColorRGB.r += (targetRGB.r - this.player.glowColorRGB.r) * lerpSpeed;
    this.player.glowColorRGB.g += (targetRGB.g - this.player.glowColorRGB.g) * lerpSpeed;
    this.player.glowColorRGB.b += (targetRGB.b - this.player.glowColorRGB.b) * lerpSpeed;
    this.player.glowHex =
      (Math.round(this.player.glowColorRGB.r) << 16) +
      (Math.round(this.player.glowColorRGB.g) << 8) +
      Math.round(this.player.glowColorRGB.b);

    // Ring pulse
    if (this.ringPulseAlpha > 0) {
      this.ringPulseScale += 0.042 * dt;
      this.ringPulseAlpha = Math.max(0, this.ringPulseAlpha - 0.024 * dt);
    }

    // Time-based milestones
    if (STATE.isPlaying && STATE.sessionStartTime > 0) {
      const elapsedSec = (Date.now() - STATE.sessionStartTime) / 1000;
      if (elapsedSec >= 30 && !STATE.milestone30) {
        STATE.milestone30 = true;
        triggerMilestoneFlash('ADAPTING');
      }
      if (elapsedSec >= 60 && !STATE.milestone60) {
        STATE.milestone60 = true;
        triggerMilestoneFlash('ENDURING');
      }
      if (elapsedSec >= 90 && !STATE.milestone90) {
        STATE.milestone90 = true;
        triggerMilestoneFlash('THRIVING');
      }
    }

    // Subtle motion trail ghosts
    if (!this.player.ghosts) this.player.ghosts = [];
    this.player.ghosts.unshift({ x: this.player.x, y: this.player.y });
    if (this.player.ghosts.length > 5) this.player.ghosts.pop();

    // Threat camera shake
    if (STATE.isThreatWarning && Math.random() < 0.07) {
      this.cameras.main.shake(90, 0.0018);
    }

    // Apply micro shake offset smoothly via camera scroll
    this.cameras.main.scrollX = this.shakeOffsetX;
    this.cameras.main.scrollY = this.shakeOffsetY;

    // Grazing & collision check on closest/chosen path
    if (STATE.isPlaying && STATE.paths && STATE.paths.length > 0) {
      let closestPathIdx = 1;
      let minDist = Infinity;
      STATE.paths.forEach((p, idx) => {
        const d = Math.abs(this.player.y - p.endY);
        if (d < minDist) {
          minDist = d;
          closestPathIdx = idx;
        }
      });

      STATE.paths.forEach((p) => {
        if (STATE.isTransitioning) {
          if (p.index !== STATE.chosenPathIndex) return;
        } else {
          if (p.index !== closestPathIdx) return;
        }

        p.particles.forEach((nut) => {
          if (nut.consumed) return;
          const nutPt = this.getBezierPoint(p, nut.t);
          if (p.quality === 'worst') {
            const factor = Math.sin(nut.t * Math.PI);
            nutPt.y += Math.sin(time * 0.015 + nut.t * 48) * 6.5 * factor;
          }

          const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, nutPt.x, nutPt.y);
          if (dist < this.player.radius * 0.78) {
            nut.consumed = true;
            if (p.quality === 'best') {
              audio.playGrazingEat();
              this.player.mass += 0.25;
              STATE.repro = Math.min(100, STATE.repro + 8);
              this.spawnChoiceSplash(nutPt.x, nutPt.y, 'best');
              this.spawnNutrientAbsorptionTrail();
            } else if (p.quality === 'worst') {
              if (!isImmune) {
                audio.playHazardHit();
                STATE.health = Math.max(5, STATE.health - 15);
                this.spawnChoiceSplash(nutPt.x, nutPt.y, 'worst');
                STATE_CONTROLLER.checkDDAEffects();
                this.shakeDecay = 16;
                this.barrelPulse = 0.095;
                document.documentElement.style.setProperty('--vignette-scale', '68%');
                document.documentElement.style.setProperty('--vignette-opacity', '0.52');
                document.documentElement.style.setProperty('--vignette-color', '36, 4, 10');
                setTimeout(() => STATE_CONTROLLER.checkDDAEffects(), 380);
              }
            } else {
              audio.playGrazingEat();
              this.player.mass += 0.10;
              STATE.repro = Math.min(100, STATE.repro + 4);
              this.spawnChoiceSplash(nutPt.x, nutPt.y, 'ok');
            }
            STATE_CONTROLLER.updateHUD();
          }
        });
      });
    }

    // Random Spore Spawning Loop
    if (STATE.isPlaying) {
      if (time - this.lastSporeSpawnTime > CONFIG.sporeMutationInterval) {
        this.lastSporeSpawnTime = time;
        const chosenPathIdx = Math.floor(Math.random() * 3);
        if (STATE.paths[chosenPathIdx]) {
          this.spores.push({
            t: 0.92,
            pathIndex: chosenPathIdx,
            type: Math.random() > 0.5 ? 'speed' : 'immune',
            consumed: false
          });
        }
      }

      this.spores.forEach((spore) => {
        spore.t -= 0.00050 * STATE.currentSpeed * dt;
        if (spore.t <= 0) spore.consumed = true;
        if (!spore.consumed && STATE.paths[spore.pathIndex]) {
          const pt = this.getBezierPoint(STATE.paths[spore.pathIndex], spore.t);
          const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, pt.x, pt.y);
          if (dist < this.player.radius * 0.85) {
            spore.consumed = true;
            STATE.activeMutation = spore.type;
            STATE.mutationExpiration = Date.now() + CONFIG.sporeMutationDuration;
            audio.playSelect('best');
            this.emitSplash(pt.x, pt.y, spore.type === 'speed' ? 0x00f5ff : 0xc084fc, 22, true);
            if (window.spawnFloatingTextHTML) {
              window.spawnFloatingTextHTML(
                spore.type === 'speed' ? 'MUTATION: SPEED 2X' : 'MUTATION: ACID IMMUNITY',
                this.player.x,
                this.player.y - this.player.radius - 26
              );
            }
          }
        }
      });
      this.spores = this.spores.filter((s) => !s.consumed);
    }

    // Update nutrients scrolling along paths
    let trT = 0;
    if (STATE.isTransitioning && STATE.transitionStart) {
      trT = Math.min(1.0, (Date.now() - STATE.transitionStart) / 450);
    }

    if (STATE.isPlaying && STATE.paths && STATE.paths.length > 0) {
      STATE.paths.forEach((p) => {
        p.particles.forEach((nut) => {
          nut.t -= 0.00036 * STATE.currentSpeed * dt;
          if (nut.t < 0) {
            nut.t = 1.0;
            nut.consumed = false;
          }
        });
      });
    }

    STATE.currentSpeed += (STATE.targetSpeed - STATE.currentSpeed) * Math.min(1, 0.08 * dt);

    // Update membrane spring points & absorption trails
    this.player.massScale = 0.96 + (STATE.repro / 100) * 0.28;
    this.membranePoints.forEach((pt) => pt.update(this.player.massScale, delta, time));

    if (this.player.rippleTime > 0) {
      this.player.rippleTime = Math.max(0, this.player.rippleTime - delta);
    }

    this.absorptionParticles.forEach((p) => {
      p.endX = this.player.x;
      p.endY = this.player.y;
      p.update(delta);
    });
    this.absorptionParticles = this.absorptionParticles.filter((p) => p.time < p.duration);

    // 2. Render flowing Bezier current ribbons
    this.drawStreamRibbons(time, trT);

    // 3. Render Nano Banana entity & spore sprites from reusable pool
    this.hideSpritePools();
    if (STATE.isPlaying && STATE.paths && STATE.paths.length > 0) {
      let poolIdx = 0;
      const hoveredIdx = STATE.hoveredPathIndex;

      STATE.paths.forEach((p, pathIdx) => {
        const shiftX = trT * (p.endX - this.player.x);
        const pal = QUALITY_PALETTE[p.quality] || QUALITY_PALETTE.ok;
        const isHovered = hoveredIdx === pathIdx;
        const isDimmed = hoveredIdx !== null && hoveredIdx !== pathIdx;

        p.particles.forEach((nut) => {
          if (nut.consumed || poolIdx >= this.entityPool.length) return;
          const pt = this.getBezierPoint(p, nut.t, shiftX);
          if (p.quality === 'worst') {
            const factor = Math.sin(nut.t * Math.PI);
            pt.y += Math.sin(time * 0.014 + nut.t * 48) * 6.5 * factor;
            pt.x += Math.cos(time * 0.011 + nut.t * 36) * 2.5 * factor;
          }

          const fadeAlpha = Math.min(1.0, nut.t * 3.2) * Math.min(1.0, (1.0 - nut.t) * 3.2);
          const visAlpha = fadeAlpha * (isDimmed ? 0.58 : 1.0);
          const pulse = 1.0 + Math.sin(time * 0.0045 + nut.pulseOffset) * 0.1;
          const hoverBoost = isHovered ? 1.24 : 1.0;

          const slot = this.entityPool[poolIdx++];
          slot.sprite.setTexture(pal.tex);
          slot.sprite.setPosition(pt.x, pt.y);
          slot.sprite.setScale(nut.scaleBase * pulse * hoverBoost * (isMobile ? 0.78 : 1.0));
          slot.sprite.setRotation(nut.rotOffset + time * nut.rotSpeed);
          slot.sprite.setAlpha(Math.min(1, visAlpha));
          slot.sprite.setVisible(true);

          slot.glow.setPosition(pt.x, pt.y);
          slot.glow.setTint(pal.glow);
          slot.glow.setScale((isHovered ? 0.44 : 0.30) * pulse * (isMobile ? 0.8 : 1.0));
          slot.glow.setAlpha(Math.min(0.62, (isHovered ? 0.46 : 0.28) * visAlpha));
          slot.glow.setVisible(true);
        });
      });

      // Render active Nano Banana mutagen spores
      this.spores.forEach((spore, idx) => {
        if (idx >= this.sporePool.length || !STATE.paths[spore.pathIndex]) return;
        const pt = this.getBezierPoint(STATE.paths[spore.pathIndex], spore.t, trT * (STATE.paths[spore.pathIndex].endX - this.player.x));
        const slot = this.sporePool[idx];
        const isSpd = spore.type === 'speed';
        const pulse = 1.0 + Math.sin(time * 0.007 + idx) * 0.14;

        slot.sprite.setTexture(isSpd ? 'spore-speed' : 'spore-immune');
        slot.sprite.setPosition(pt.x, pt.y);
        slot.sprite.setScale((isMobile ? 0.22 : 0.28) * pulse);
        slot.sprite.setRotation(time * 0.0012);
        slot.sprite.setAlpha(0.96);
        slot.sprite.setVisible(true);

        slot.glow.setPosition(pt.x, pt.y);
        slot.glow.setTint(isSpd ? 0x00f5ff : 0xc084fc);
        slot.glow.setScale((isMobile ? 0.48 : 0.62) * pulse);
        slot.glow.setAlpha(0.45);
        slot.glow.setVisible(true);
      });
    }

    // 4. Render curved absorption trails
    this.absorptionParticles.forEach((p) => {
      if (p.time < 0) return;
      const a = 0.85 * (1.0 - (p.time / p.duration) * 0.4);
      this.overlayGraphics.fillStyle(p.color, a * 0.35);
      this.overlayGraphics.fillCircle(p.x, p.y, 5.5);
      this.overlayGraphics.fillStyle(0xffffff, a);
      this.overlayGraphics.fillCircle(p.x, p.y, 2.2);
    });

    // 5. Render hero living cell with shared dark-field renderer + additive glow sprite
    const sizeScale = this.showcaseScale * this.player.massScale;
    let rippleOffset = 0;
    let rippleAlphaAdd = 0;
    if (this.player.rippleTime > 0) {
      const t = 1.0 - this.player.rippleTime / this.player.rippleDuration;
      rippleOffset = 9 * Math.sin(t * Math.PI);
      rippleAlphaAdd = 0.35 * Math.sin(t * Math.PI);
    }

    const baseRad = (this.player.radius + rippleOffset) * sizeScale;
    const isDistress = STATE.isPlaying && STATE.health <= 32;

    if (this.playerGlowSprite) {
      this.playerGlowSprite.setPosition(this.player.x, this.player.y);
      this.playerGlowSprite.setTint(this.player.glowHex);
      this.playerGlowSprite.setScale((baseRad * 4.5) / 256);
      this.playerGlowSprite.setAlpha(isDistress ? 0.28 + Math.sin(time * 0.012) * 0.14 : 0.32);
    }

    // Subtle motion wake ghosts
    if (STATE.isPlaying && this.player.ghosts.length > 2 && Math.abs(this.player.vy) > 0.6) {
      this.player.ghosts.slice(1).forEach((g, idx) => {
        this.graphics.fillStyle(this.player.glowHex, (1 - idx / 5) * 0.06);
        this.graphics.fillCircle(g.x - idx * 5, g.y, baseRad * 0.65);
      });
    }

    // Expanding milestone / streak pulse ring
    if (this.ringPulseAlpha > 0) {
      this.overlayGraphics.lineStyle(5, this.player.glowHex, this.ringPulseAlpha * 0.35);
      this.overlayGraphics.strokeCircle(this.player.x, this.player.y, baseRad * (1.0 + this.ringPulseScale));
      this.overlayGraphics.lineStyle(1.6, 0xfff3d1, this.ringPulseAlpha * 0.8);
      this.overlayGraphics.strokeCircle(this.player.x, this.player.y, baseRad * (1.0 + this.ringPulseScale));
    }

    renderLivingCell(this.graphics, {
      x: this.player.x,
      y: this.player.y,
      radius: this.player.radius,
      time,
      scale: sizeScale,
      opacity: 1.0,
      glowHex: this.player.glowHex,
      secondaryHex: STATE.health > 65 ? 0xffd166 : 0x2ef2d6,
      vy: this.player.vy,
      flowSpeed: STATE.isPlaying ? STATE.currentSpeed : 1.5,
      rippleOffset,
      rippleAlphaAdd,
      reproPct: STATE.repro / 100,
      healthPct: STATE.health / 100,
      membranePoints: this.membranePoints,
      swimSquash: 1.0 + Math.sin(time * 0.0085) * 0.042,
      isDistress
    });

    // Active mutation shield ring indicator
    if (isImmune || isSpeedy) {
      const mColor = isImmune ? 0xc084fc : 0x00f5ff;
      this.overlayGraphics.lineStyle(2.4, mColor, 0.55 + Math.sin(time * 0.012) * 0.25);
      this.overlayGraphics.strokeCircle(this.player.x, this.player.y, baseRad + 16);
    }

    // 6. Diegetic micro-filament rings around cell during active gameplay
    if (STATE.isPlaying) {
      const healthPct = Math.max(0.03, STATE.health / 100);
      const hpColor = healthPct > 0.65 ? 0x34f5a8 : healthPct > 0.32 ? 0xffbe42 : 0xff4d6d;
      const hpAlpha = healthPct < 0.32 ? 0.52 + 0.35 * Math.sin(time * 0.014) : 0.72;

      // Subtle track ring
      this.overlayGraphics.lineStyle(1.2, 0xffffff, 0.12);
      this.overlayGraphics.strokeCircle(this.player.x, this.player.y, baseRad + 9);

      // Health arc
      this.overlayGraphics.lineStyle(2.6, hpColor, hpAlpha);
      this.overlayGraphics.beginPath();
      this.overlayGraphics.arc(
        this.player.x,
        this.player.y,
        baseRad + 9,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * healthPct,
        false
      );
      this.overlayGraphics.strokePath();

      // Fork countdown outer hairline arc
      if (!STATE.isTransitioning) {
        const timerPct = Math.max(0, STATE.forkTimer / (CONFIG.forkDuration || 10.0));
        this.overlayGraphics.lineStyle(1.4, STATE.isThreatWarning ? 0xff3b5c : 0xe2f6f3, STATE.isThreatWarning ? 0.65 : 0.28);
        this.overlayGraphics.beginPath();
        this.overlayGraphics.arc(
          this.player.x,
          this.player.y,
          baseRad + 16,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * timerPct,
          false
        );
        this.overlayGraphics.strokePath();
      }
    }
  }
}
