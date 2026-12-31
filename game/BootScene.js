const Phaser = window.Phaser;
import { createProceduralTextures } from './visuals.js?v=2.0.1';

export default class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    // Load Nano Banana bespoke WebP environment & entity assets
    this.load.image('bg-abyss-deep', './assets/bg-abyss-deep.webp');
    this.load.image('bg-mid-plumes', './assets/bg-mid-plumes.webp');
    this.load.image('bg-fg-bokeh', './assets/bg-fg-bokeh.webp');
    this.load.image('cryo-core', './assets/cryo-core.webp');
    this.load.image('ice-shard-1', './assets/ice-shard-1.webp');
    this.load.image('ice-shard-2', './assets/ice-shard-2.webp');
    this.load.image('entity-best', './assets/entity-best.webp');
    this.load.image('entity-ok', './assets/entity-ok.webp');
    this.load.image('entity-worst', './assets/entity-worst.webp');
    this.load.image('spore-speed', './assets/spore-speed.webp');
    this.load.image('spore-immune', './assets/spore-immune.webp');
  }

  create() {
    createProceduralTextures(this);
    this.scene.start('CoverScene');
  }
}
