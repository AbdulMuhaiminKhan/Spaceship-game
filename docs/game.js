// Browser version of game_abdulkhan.py. Arena, speeds, sizes and rules match the Pygame original.
const WIDTH = 900, HEIGHT = 500, SPEED = 5, BULLET_SPEED = 7, MAX_BULLETS = 3, MAX_HEALTH = 10;
const SHIP = { w: 60, h: 50 }, BLOCK = 40, POWERUP = 20, RAPID_MS = 5000, STEP = 1000 / 60;
const WALL = { x: WIDTH / 2 - 5, y: 0, w: 10, h: HEIGHT };

const $ = id => document.getElementById(id);
const canvas = $("game"), ctx = canvas.getContext("2d");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const image = src => Object.assign(new Image(), { src });
const art = { space: image("assets/space.webp"), yellow: image("assets/ship-yellow.png"), red: image("assets/ship-red.png") };
const sounds = { laser: "laser.wav", hit: "hit.mp3", powerup: "powerup.mp3", win: "win.mp3" };
for (const name in sounds) sounds[name] = Object.assign(new Audio("assets/" + sounds[name]), { preload: "auto", volume: 0.35 });
let soundOn = true;
function play(name) {
  if (!soundOn) return;
  const copy = sounds[name].cloneNode();
  copy.volume = 0.35;
  copy.play().catch(() => {});
}

const random = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const padded = (r, p) => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });

let ships, blocks, powerups, time, state = "menu", versusComputer = true;
const held = new Set();
const stick = { x: 0, y: 0 };

function ship(color, x, xMin, xMax, facing) {
  return { ...SHIP, color, x, y: 225, xMin, xMax, facing, bullets: [], health: MAX_HEALTH, rapidUntil: 0, nextRapid: 0, flash: 0 };
}

// Pick a random spot that touches nothing in `avoid`.
function place(w, h, xMin, xMax, yMin, yMax, avoid) {
  for (let i = 0; i < 200; i++) {
    const r = { x: random(xMin, xMax), y: random(yMin, yMax), w, h };
    if (!avoid.some(a => overlap(r, padded(a, 8)))) return r;
  }
  return { x: xMin, y: yMin, w, h };
}

function newRound() {
  time = 0;
  ships = { yellow: ship("yellow", 100, 0, WALL.x, 1), red: ship("red", 740, WALL.x + WALL.w, WIDTH, -1) };
  const taken = [WALL, ships.yellow, ships.red];
  blocks = [];
  for (let i = 0; i < 3; i++) {
    const b = place(BLOCK, BLOCK, 100, 750, 50, 400, taken);
    blocks.push(b);
    taken.push(b);
  }
  powerups = ["health", "rapid"].map(kind => {
    const p = { kind, ...place(POWERUP, POWERUP, 100, WIDTH - 120, 50, HEIGHT - 70, taken) };
    taken.push(p);
    return p;
  });
}

function shoot(s) {
  if (s.bullets.length >= MAX_BULLETS && time >= s.rapidUntil) return;
  s.bullets.push({ x: s.facing === 1 ? s.x + s.w : s.x - 10, y: s.y + s.h / 2 - 2, w: 10, h: 5 });
  play("laser");
}

function move(s, dx, dy) {
  s.x = Math.min(s.xMax - s.w, Math.max(s.xMin, s.x + dx * SPEED));
  s.y = Math.min(HEIGHT - s.h, Math.max(0, s.y + dy * SPEED));
}

// The computer flies red: dodge a shot that is about to land, otherwise line up and fire.
const computer = { think: 0, dy: 0, dx: 0, reload: 0, turn: 0, patrol: 1 };
function lineBlocked(me, enemy) {
  const y = me.y + me.h / 2 - 2;
  return blocks.some(b => b.y < y + 5 && b.y + b.h > y && b.x < me.x && b.x > enemy.x);
}
function flyComputer(me, enemy) {
  const middle = me.y + me.h / 2;
  if (time >= computer.think) {
    computer.think = time + 130;
    const threat = enemy.bullets.find(b => b.x < me.x && me.x - b.x < 240 && Math.abs(b.y - middle) < 38);
    const aim = enemy.y + enemy.h / 2 - middle;
    if (threat && Math.random() < 0.72) computer.dy = threat.y >= middle ? -1 : 1;
    else computer.dy = Math.abs(aim) < 16 ? 0 : Math.sign(aim);
    if (!threat && lineBlocked(me, enemy)) {
      // A block is in the way, so patrol instead of shooting at it.
      if (time >= computer.turn) {
        computer.turn = time + random(500, 1100);
        computer.patrol = me.y < 60 ? 1 : me.y > HEIGHT - 110 ? -1 : Math.random() < 0.5 ? -1 : 1;
      }
      computer.dy = computer.patrol;
    }
    if (me.y <= 4 && computer.dy < 0) computer.dy = 1;
    if (me.y >= HEIGHT - me.h - 4 && computer.dy > 0) computer.dy = -1;
    const goal = powerups.find(p => p.x > me.xMin && ((p.kind === "rapid" && time > 8000) || me.health < MAX_HEALTH));
    if (goal && !threat) {
      computer.dx = Math.abs(goal.x - me.x - 20) < 10 ? 0 : Math.sign(goal.x - me.x - 20);
      computer.dy = Math.abs(goal.y - me.y - 15) < 10 ? 0 : Math.sign(goal.y - me.y - 15);
    } else computer.dx = Math.random() < 0.5 ? 0 : Math.sign(700 - me.x);
  }
  move(me, computer.dx * 0.8, computer.dy * 0.8);
  if (time >= computer.reload && Math.abs(enemy.y + enemy.h / 2 - middle) < 45 && !lineBlocked(me, enemy)) {
    shoot(me);
    computer.reload = time + random(480, 950);
  }
}

const axis = (minus, plus) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);

function update() {
  time += STEP;
  const { yellow, red } = ships;
  const limit = v => Math.max(-1, Math.min(1, v));
  move(yellow, limit(axis("KeyA", "KeyD") + stick.x), limit(axis("KeyW", "KeyS") + stick.y));
  if (versusComputer) flyComputer(red, yellow);
  else move(red, axis("ArrowLeft", "ArrowRight"), axis("ArrowUp", "ArrowDown"));

  for (const [s, target] of [[yellow, red], [red, yellow]]) {
    if (time < s.rapidUntil && time >= s.nextRapid) {
      shoot(s);
      s.nextRapid = time + 150;
    }
    s.bullets = s.bullets.filter(b => {
      b.x += BULLET_SPEED * s.facing;
      if (overlap(b, target)) {
        target.health--;
        target.flash = time + 90;
        play("hit");
        return false;
      }
      return b.x + b.w > 0 && b.x < WIDTH && !blocks.some(o => overlap(b, o));
    });
    powerups = powerups.filter(p => {
      if (!overlap(p, s)) return true;
      if (p.kind === "health") s.health = Math.min(MAX_HEALTH, s.health + 1);
      else s.rapidUntil = time + RAPID_MS;
      play("powerup");
      return false;
    });
  }
  if (red.health <= 0) finish("Yellow wins");
  else if (yellow.health <= 0) finish("Red wins");
}

function drawShip(s) {
  ctx.save();
  ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
  ctx.rotate(s.facing === 1 ? -Math.PI / 2 : Math.PI / 2);
  if (time < s.flash && !reducedMotion) ctx.globalAlpha = 0.35;
  ctx.drawImage(art[s.color], -30, -25, 60, 50);
  ctx.restore();
}

function drawHealth(x, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, 10, Math.max(0, s.health) * 10, 12);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, 11, 98, 10);
}

function draw() {
  ctx.fillStyle = "#04101f";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (art.space.complete && art.space.naturalWidth) ctx.drawImage(art.space, 0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#000";
  ctx.fillRect(WALL.x, 0, WALL.w, HEIGHT);
  ctx.fillStyle = "#646464";
  for (const b of blocks) ctx.fillRect(b.x, b.y, b.w, b.h);
  drawShip(ships.yellow);
  drawShip(ships.red);
  for (const p of powerups) {
    ctx.fillStyle = p.kind === "health" ? "#00de79" : "#ff6400";
    ctx.fillRect(p.x, p.y, p.w, p.h);
  }
  for (const [s, color] of [[ships.yellow, "#ffe81f"], [ships.red, "#ff4438"]]) {
    ctx.fillStyle = color;
    for (const b of s.bullets) ctx.fillRect(b.x, b.y, b.w, b.h);
  }
  drawHealth(10, ships.yellow, "#ffe81f");
  drawHealth(WIDTH - 110, ships.red, "#ff4438");
}

let last = 0, behind = 0;
function frame(now) {
  if (state === "playing") {
    behind = Math.min(behind + now - last, 100);
    while (behind >= STEP && state === "playing") {
      update();
      behind -= STEP;
    }
  }
  last = now;
  draw();
  requestAnimationFrame(frame);
}

const touchScreen = matchMedia("(hover: none)").matches;
function start(againstComputer) {
  versusComputer = againstComputer;
  Object.assign(computer, { think: 0, reload: 0, turn: 0, dx: 0, dy: 0 });
  newRound();
  behind = 0;
  state = "playing";
  $("menu").hidden = true;
  $("touch").hidden = !touchScreen;
  $("pause").textContent = "Pause";
  canvas.focus({ preventScroll: true });
}

function finish(text) {
  state = "menu";
  held.clear();
  play("win");
  $("headline").textContent = text;
  $("hint").textContent = "Another round?";
  $("touch").hidden = true;
  $("menu").hidden = false;
}

function pause(on = state === "playing") {
  if (state === "menu") return;
  state = on ? "paused" : "playing";
  $("pause").textContent = on ? "Continue" : "Pause";
}

const GAME_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "NumpadEnter"];
addEventListener("keydown", e => {
  if (state !== "playing" || !GAME_KEYS.includes(e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest("button, a")) return;
  e.preventDefault();
  if (!e.repeat && e.code === "Space") shoot(ships.yellow);
  if (!e.repeat && !versusComputer && e.code.endsWith("Enter")) shoot(ships.red);
  // Alone against the computer, the arrow keys fly yellow too.
  held.add(versusComputer ? { ArrowUp: "KeyW", ArrowDown: "KeyS", ArrowLeft: "KeyA", ArrowRight: "KeyD" }[e.code] || e.code : e.code);
});
addEventListener("keyup", e => {
  held.delete(e.code);
  if (versusComputer) held.delete({ ArrowUp: "KeyW", ArrowDown: "KeyS", ArrowLeft: "KeyA", ArrowRight: "KeyD" }[e.code]);
});
addEventListener("blur", () => { held.clear(); if (state === "playing") pause(true); });

$("vs-cpu").onclick = () => start(true);
$("vs-friend").onclick = () => start(false);
$("pause").onclick = () => { pause(); canvas.focus({ preventScroll: true }); };
$("sound").onclick = () => {
  soundOn = !soundOn;
  $("sound").textContent = soundOn ? "Sound on" : "Sound off";
  $("sound").setAttribute("aria-pressed", soundOn);
  canvas.focus({ preventScroll: true });
};
if (touchScreen) {
  $("vs-friend").hidden = true;
  $("hint").textContent = "Two players need a keyboard.";
}

const pad = $("stick"), knob = pad.firstElementChild;
function steer(e) {
  const r = pad.getBoundingClientRect();
  const x = (e.clientX - r.left - r.width / 2) / 40, y = (e.clientY - r.top - r.height / 2) / 40;
  const far = Math.max(1, Math.hypot(x, y));
  stick.x = x / far;
  stick.y = y / far;
  knob.style.transform = `translate(${stick.x * 34}px, ${stick.y * 34}px)`;
}
function letGo() {
  stick.x = stick.y = 0;
  knob.style.transform = "";
}
pad.addEventListener("pointerdown", e => { pad.setPointerCapture(e.pointerId); steer(e); });
pad.addEventListener("pointermove", e => { if (pad.hasPointerCapture(e.pointerId)) steer(e); });
pad.addEventListener("pointerup", letGo);
pad.addEventListener("pointercancel", letGo);
$("fire").addEventListener("pointerdown", e => { e.preventDefault(); if (state === "playing") shoot(ships.yellow); });

newRound();
requestAnimationFrame(frame);
