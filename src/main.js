import * as THREE from 'three';
import { pickQuality } from './core/shared.js';
import { World } from './world/world.js';
import { Game } from './game/game.js';
import { Input, isTouch } from './game/input.js';
import { HUD } from './game/hud.js';
import { GameAudio } from './game/audio.js';
import { Post } from './game/post.js';
import { Codex } from './game/codex.js';

const $ = (id) => document.getElementById(id);
const q = pickQuality();
const TEST = new URLSearchParams(location.search).has('test');

async function boot() {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: TEST }); } catch { $('load-text').textContent = '這個瀏覽器無法啟動 WebGL，請更新瀏覽器或開啟硬體加速'; return; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  $('stage').append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.25, 5200);
  const world = await World.create(scene, renderer, q, (p, m) => { $('load-bar').style.transform = `scaleX(${p})`; $('load-text').textContent = m; });
  const input = new Input(renderer.domElement), hud = new HUD(world.terrain), audio = new GameAudio(), post = new Post(renderer, scene, camera, q);
  const game = new Game({ scene, camera, world, input, hud, audio, q });
  let dpr = Math.min(devicePixelRatio || 1, q.dpr), paused = false;
  const fit = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post.size(innerWidth, innerHeight, dpr); game.dprNow = dpr; };
  addEventListener('resize', fit); fit();

  // ---- 龍鑑 ----
  const codex = new Codex(renderer, (id, rare) => { if (game.swap(id, rare)) book(false); });
  const book = (on) => { if (on && (game.stage < 3 || game.tame || game.state === 'mount' || game.state === 'land')) return; paused = on; input.keys.clear(); on ? codex.open(game.own, game.cur) : codex.close(); };
  $('codex-btn').onclick = () => book(true); $('codex-x').onclick = () => book(false); $('codex').onclick = (e) => { if (e.target.id === 'codex') book(false); };

  // ---- 選單 ----
  const help = (on) => { paused = on; $('help').classList.toggle('show', on); input.keys.clear(); };
  const mute = () => { audio.setMuted(!audio.muted); $('mute').textContent = audio.muted ? '音效：關' : '音效：開'; };
  const invert = () => { input.invert = !input.invert; $('invert').textContent = input.invert ? '升降：反轉' : '升降：一般'; };
  const start = (resume) => { audio.start(); document.activeElement?.blur(); $('title').classList.add('gone'); game.begin(resume); };
  $('start').onclick = () => start(false); $('resume').onclick = () => start(true); $('resume').hidden = !Game.saved();
  $('menu').onclick = () => help(true); $('close').onclick = () => help(false); $('mute').onclick = mute; $('invert').onclick = invert;
  $('restart').onclick = () => { help(false); game.begin(false); };

  // ---- 迴圈與自動畫質 ----
  let last = performance.now(), acc = 0, n = 0;
  const step = (dt) => {
    if (game.state !== 'title') { if (codex.shown) { if (input.pressed('help') || input.pressed('codex')) book(false); } else if (input.pressed('codex') && !paused) book(true); else if (input.pressed('help')) help(!paused); if (input.pressed('mute')) mute(); if (input.pressed('invert')) invert(); }
    if (paused) input.end(dt); else game.update(dt);
  };
  const render = () => post.render(game.speedFx, game.flash);
  const loop = (now) => {
    requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; step(Math.min(raw, 0.05)); render();
    if (raw < 0.25 && !document.hidden) { acc += raw; n++; }
    if (acc > 2.5) { const fps = n / acc; acc = n = 0; if (fps < 40 && post.ao?.enabled) post.ao.enabled = false; else if (fps < 42 && dpr > 0.7) { dpr = Math.max(0.7, dpr * 0.85); fit(); } else if (fps < 34) { const g = world.veg.grass.geometry; g.instanceCount = Math.max(4000, Math.floor(g.instanceCount * 0.6)); world.sky.sun.castShadow = fps > 22 && world.sky.sun.castShadow; } }
  };
  step(0.016); $('load-text').textContent = '編織光影…'; $('load-bar').style.transform = 'scaleX(.95)'; await new Promise((r) => setTimeout(r, 16)); render();
  document.body.classList.add('ready'); if (q.tier !== 'low') game.loadHero();
  if (TEST) Object.assign(window, { __g: { codex, book, game, world, input, hud, step, render, renderer, camera, start, THREE } }); else { last = performance.now(); requestAnimationFrame(loop); }
}
boot();
