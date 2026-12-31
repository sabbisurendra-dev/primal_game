const Phaser = window.Phaser;
import BootScene from './game/BootScene.js?v=2.0.0';
import CoverScene from './game/CoverScene.js?v=2.0.0';
import IntroScene from './game/IntroScene.js?v=2.0.0';
import GameScene from './game/GameScene.js?v=2.0.0';
import { STATE, STATE_CONTROLLER } from './game/state.js?v=2.0.0';
import { audio } from './game/audio.js?v=2.0.0';
import { setupDesignerTweaker, setupUrgentStartHook } from './game/tweaker.js?v=2.0.0';

// Expose modules globally for designer/dev-tools access
window.audio = audio;
window.STATE = STATE;
window.STATE_CONTROLLER = STATE_CONTROLLER;

let gameInstance = null;

function enterGameplaySmoothly() {
  if (STATE.isPlaying) return;
  STATE_CONTROLLER.startGame();

  if (gameInstance && gameInstance.scene) {
    const isActive = gameInstance.scene.isActive('GameScene');
    if (!isActive) {
      gameInstance.scene.start('GameScene');
    } else {
      const gs = gameInstance.scene.getScene('GameScene');
      if (gs && gs.enterGameplayTransition) {
        gs.enterGameplayTransition();
      }
    }
  }
}

function init() {
  const config = {
    type: Phaser.WEBGL,
    width: window.innerWidth,
    height: window.innerHeight,
    parent: 'game-container',
    canvas: document.getElementById('game-canvas'),
    transparent: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    scene: [BootScene, CoverScene, IntroScene, GameScene]
  };

  const game = new Phaser.Game(config);
  gameInstance = game;
  window.phaserGame = game;

  // When IntroScene finishes Act 3 glide, transition smoothly to GameScene showcase + title
  game.events.on('intro-complete', () => {
    STATE.isIntro = false;
    STATE.hasTriggeredBoom = false;
    const modalStart = document.getElementById('modal-start');
    if (modalStart) {
      modalStart.classList.remove('hidden');
      requestAnimationFrame(() => modalStart.classList.add('is-visible'));
    }
    audio.startAmbientAndHeartbeat();
    game.scene.stop('IntroScene');
    game.scene.start('GameScene');
  });

  // Cover Screen click handler (Ignite the Spark)
  const awakenModal = document.getElementById('modal-awaken');
  if (awakenModal) {
    awakenModal.addEventListener('click', () => {
      if (!STATE.isCoverScreen) return;
      awakenModal.classList.add('fade-exit');
      setTimeout(() => {
        awakenModal.classList.add('hidden');
        awakenModal.classList.remove('fade-exit');
      }, 420);

      audio.init();
      audio.playIntroSwell();

      STATE.isCoverScreen = false;
      STATE.isIntro = true;
      STATE.introStartTime = Date.now();

      game.scene.stop('CoverScene');
      game.scene.start('IntroScene');
      game.events.emit('trigger-awaken');
    });
  }

  setupDesignerTweaker();
  bindInputEvents();
  setupUrgentStartHook();
  animateButtonParticles();
}

function bindInputEvents() {
  const btnUp = document.getElementById('btn-up');
  const btnForward = document.getElementById('btn-forward');
  const btnDown = document.getElementById('btn-down');

  const pathButtons = [btnUp, btnForward, btnDown];
  pathButtons.forEach((btn, idx) => {
    if (!btn) return;
    btn.addEventListener('click', () => STATE_CONTROLLER.choosePath(idx));
    btn.addEventListener('mouseenter', () => {
      if (window.setHUDPathHover) window.setHUDPathHover(idx);
    });
    btn.addEventListener('mouseleave', () => {
      if (window.setHUDPathHover) window.setHUDPathHover(null);
    });
  });

  document.getElementById('btn-start').addEventListener('click', () => {
    enterGameplaySmoothly();
  });

  document.getElementById('btn-chapter-continue').addEventListener('click', () => {
    STATE_CONTROLLER.proceedToNextChapter();
  });

  document.getElementById('btn-loop-restart').addEventListener('click', () => {
    STATE_CONTROLLER.restartCycle();
    if (gameInstance && !gameInstance.scene.isActive('GameScene')) {
      gameInstance.scene.start('GameScene');
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!STATE.isPlaying) {
      if (e.code === 'Space' && !document.getElementById('modal-start').classList.contains('hidden')) {
        e.preventDefault();
        enterGameplaySmoothly();
      } else if (e.code === 'Space' && STATE.isCoverScreen) {
        e.preventDefault();
        document.getElementById('modal-awaken')?.click();
      }
      return;
    }

    if (STATE.isTransitioning) return;

    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      STATE_CONTROLLER.choosePath(0);
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Space') {
      e.preventDefault();
      STATE_CONTROLLER.choosePath(1);
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      STATE_CONTROLLER.choosePath(2);
    } else if (e.key === '/') {
      document.getElementById('dev-tweaks').classList.toggle('hidden');
    } else if (e.code === 'Escape') {
      document.getElementById('dev-tweaks').classList.add('hidden');
    }
  });
}

const buttonParticleMap = new Map();

function setupButtonParticles(canvas, quality) {
  let count = 6;
  let color = 'rgba(159, 216, 255, ALPHA)';
  let speedMult = 0.35;

  if (quality === 'best') {
    count = 12;
    color = 'rgba(52, 245, 168, ALPHA)';
    speedMult = 0.28;
  } else if (quality === 'ok') {
    count = 6;
    color = 'rgba(159, 216, 255, ALPHA)';
    speedMult = 0.38;
  } else if (quality === 'worst') {
    count = 5;
    color = 'rgba(255, 59, 92, ALPHA)';
    speedMult = 0.24;
  }

  const rect = canvas.getBoundingClientRect();
  const defaultSize = window.innerWidth <= 768 ? 60 : 78;
  canvas.width = rect.width || defaultSize;
  canvas.height = rect.height || defaultSize;

  const particles = [];
  for (let i = 0; i < count; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * speedMult,
      vy: (Math.random() - 0.5) * speedMult,
      size: 0.9 + Math.random() * 1.6,
      color
    });
  }
  buttonParticleMap.set(canvas, { particles, color, quality });
}

export function updateButtonVisuals() {
  const buttons = [
    document.getElementById('btn-up'),
    document.getElementById('btn-forward'),
    document.getElementById('btn-down')
  ];
  if (!STATE.paths || STATE.paths.length < 3) return;

  buttons.forEach((btn, idx) => {
    if (!btn) return;
    const path = STATE.paths[idx];
    if (!path) return;
    btn.dataset.quality = path.quality;

    const canvas = btn.querySelector('.btn-particle-canvas');
    if (canvas) {
      setupButtonParticles(canvas, path.quality);
    }
  });
}
window.updateButtonVisuals = updateButtonVisuals;

function animateButtonParticles() {
  const canvases = document.querySelectorAll('.btn-particle-canvas');
  canvases.forEach((canvas) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const data = buttonParticleMap.get(canvas);
    if (!data) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    data.particles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;

      if (p.x < 0) p.x = canvas.width;
      if (p.x > canvas.width) p.x = 0;
      if (p.y < 0) p.y = canvas.height;
      if (p.y > canvas.height) p.y = 0;

      ctx.fillStyle = p.color.replace('ALPHA', '0.52');
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
  });
  requestAnimationFrame(animateButtonParticles);
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  init();
} else {
  window.addEventListener('load', init);
}
