const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestScoreEl = document.getElementById("best-score");
const nextFruitPreviewEl = document.getElementById("next-fruit-preview");
const nextFruitNameEl = document.getElementById("next-fruit-name");
const fruitChainEl = document.getElementById("fruit-chain");
const rankingListEl = document.getElementById("ranking-list");
const gameOverOverlayEl = document.getElementById("game-over-overlay");
const startOverlayEl = document.getElementById("start-overlay");
const pauseOverlayEl = document.getElementById("pause-overlay");
const finalScoreEl = document.getElementById("final-score");
const restartButtonEl = document.getElementById("restart-button");
const overlayRestartButtonEl = document.getElementById("overlay-restart-button");
const startButtonEl = document.getElementById("start-button");
const pauseButtonEl = document.getElementById("pause-button");
const soundButtonEl = document.getElementById("sound-button");
const resumeButtonEl = document.getElementById("resume-button");
const difficultyButtonEls = document.querySelectorAll(".difficulty-button");

const STORAGE_KEY = "watermelon-pongdang-best-score";
const RANKING_KEY = "watermelon-pongdang-rankings";
const BASE_FIELD = {
  width: canvas.width,
  height: canvas.height,
  warningY: 90,
};
const FIELD = { ...BASE_FIELD };
const DIFFICULTIES = {
  easy: {
    label: "편안하게",
    wallBounce: 0.68,
    floorBounce: 0.12,
    gravity: 0.29,
    airDrag: 0.998,
    dropCooldown: 430,
    topDangerLimit: 2500,
  },
  normal: {
    label: "기본",
    wallBounce: 0.72,
    floorBounce: 0.16,
    gravity: 0.34,
    airDrag: 0.997,
    dropCooldown: 360,
    topDangerLimit: 1800,
  },
  hard: {
    label: "빡세게",
    wallBounce: 0.76,
    floorBounce: 0.18,
    gravity: 0.4,
    airDrag: 0.996,
    dropCooldown: 280,
    topDangerLimit: 1200,
  },
};

const FRUITS = [
  { name: "체리", radius: 18, color: "#ff5f6d", accent: "#ff8f99", leaf: "#539f45", points: 10 },
  { name: "딸기", radius: 24, color: "#ff4d4d", accent: "#ff7b7b", leaf: "#4f9b44", points: 20 },
  { name: "포도", radius: 30, color: "#7d58ff", accent: "#9a80ff", leaf: "#72b74d", points: 35 },
  { name: "감귤", radius: 37, color: "#ff9738", accent: "#ffc15f", leaf: "#609f40", points: 55 },
  { name: "사과", radius: 44, color: "#f1525a", accent: "#ff8085", leaf: "#67aa42", points: 80 },
  { name: "배", radius: 52, color: "#b9d95d", accent: "#d8ee86", leaf: "#5c9341", points: 110 },
  { name: "복숭아", radius: 61, color: "#ffb05e", accent: "#ffd0a2", leaf: "#5e9a47", points: 150 },
  { name: "멜론", radius: 72, color: "#98d962", accent: "#c0ef87", leaf: "#5e9f4b", points: 220 },
  { name: "수박", radius: 84, color: "#58b94c", accent: "#8add76", leaf: "#4c8a3d", points: 300 },
];

const DROP_DANGER_GRACE_MS = 900;
const MERGE_DANGER_GRACE_MS = 220;

function safeStorageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

let fruits = [];
let particles = [];
let score = 0;
let bestScore = Number(safeStorageGet(STORAGE_KEY) || 0);
let nextFruitLevel = randomSpawnLevel();
let pointerX = FIELD.width / 2;
let lastDropAt = 0;
let dropCooldown = DIFFICULTIES.easy.dropCooldown;
let lastTime = performance.now();
let gameOver = false;
let topDangerMs = 0;
let fruitId = 0;
let isStarted = false;
let currentDifficulty = "easy";
let isPaused = false;
let soundEnabled = true;
let audioContext;

function randomSpawnLevel() {
  const roll = Math.random();
  if (roll < 0.42) return 0;
  if (roll < 0.72) return 1;
  if (roll < 0.9) return 2;
  return 3;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function ensureAudio() {
  if (!soundEnabled) return null;
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();
  }
  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
  return audioContext;
}

function playTone({ frequency, duration = 0.12, type = "sine", volume = 0.04, slideTo }) {
  const context = ensureAudio();
  if (!context) return;

  const now = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  }
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function syncHud() {
  scoreEl.textContent = score.toLocaleString("ko-KR");
  bestScoreEl.textContent = bestScore.toLocaleString("ko-KR");

  const fruit = FRUITS[nextFruitLevel];
  nextFruitNameEl.textContent = fruit.name;
  nextFruitPreviewEl.style.background = `radial-gradient(circle at 30% 28%, ${fruit.accent}, ${fruit.color} 68%)`;
}

function getRankings() {
  try {
    const parsed = JSON.parse(safeStorageGet(RANKING_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function renderRankings() {
  const rankings = getRankings();
  rankingListEl.innerHTML = "";

  if (rankings.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "아직 기록이 없어요. 첫 판으로 랭킹을 채워보세요.";
    rankingListEl.appendChild(empty);
    return;
  }

  rankings.forEach((entry) => {
    const item = document.createElement("li");
    item.innerHTML = `<strong>${entry.score.toLocaleString("ko-KR")}점</strong> · ${entry.difficulty} · ${entry.date}`;
    rankingListEl.appendChild(item);
  });
}

function saveRankingEntry() {
  const rankings = getRankings();
  rankings.push({
    score,
    difficulty: DIFFICULTIES[currentDifficulty].label,
    date: new Date().toLocaleDateString("ko-KR"),
  });

  rankings.sort((a, b) => b.score - a.score);
  safeStorageSet(RANKING_KEY, JSON.stringify(rankings.slice(0, 5)));
  renderRankings();
}

function applyDifficulty(mode) {
  currentDifficulty = mode;
  const config = DIFFICULTIES[mode];
  FIELD.wallBounce = config.wallBounce;
  FIELD.floorBounce = config.floorBounce;
  FIELD.gravity = config.gravity;
  FIELD.airDrag = config.airDrag;
  dropCooldown = config.dropCooldown;

  difficultyButtonEls.forEach((button) => {
    button.classList.toggle("active", button.dataset.difficulty === mode);
  });
}

function syncControls() {
  pauseButtonEl.textContent = isPaused ? "계속하기" : "일시정지";
  soundButtonEl.textContent = soundEnabled ? "효과음 ON" : "효과음 OFF";
  soundButtonEl.classList.toggle("active", soundEnabled);
}

function buildFruitChain() {
  fruitChainEl.innerHTML = "";
  FRUITS.forEach((fruit, index) => {
    const item = document.createElement("li");
    const nextName = FRUITS[index + 1] ? ` -> ${FRUITS[index + 1].name}` : " -> 최고 단계";
    item.textContent = `${fruit.name}${nextName}`;
    fruitChainEl.appendChild(item);
  });
}

function createFruit(level, x, y, options = {}) {
  const fruit = FRUITS[level];
  return {
    id: fruitId++,
    level,
    x,
    y,
    vx: options.vx ?? 0,
    vy: options.vy ?? 0,
    rotation: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.025,
    settled: false,
    mergeCooldown: 0,
    dangerGraceMs: options.dangerGraceMs ?? 0,
  };
}

function createBurst(x, y, color) {
  for (let i = 0; i < 10; i += 1) {
    particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 4.5,
      vy: (Math.random() - 0.5) * 4.5 - 1.2,
      life: 24 + Math.random() * 12,
      size: 4 + Math.random() * 6,
      color,
    });
  }
}

function resetGame() {
  fruits = [];
  particles = [];
  score = 0;
  nextFruitLevel = randomSpawnLevel();
  pointerX = FIELD.width / 2;
  lastDropAt = 0;
  gameOver = false;
  isPaused = false;
  topDangerMs = 0;
  gameOverOverlayEl.classList.add("hidden");
  pauseOverlayEl.classList.add("hidden");
  syncHud();
  syncControls();
}

function endGame() {
  gameOver = true;
  saveRankingEntry();
  finalScoreEl.textContent = `최종 점수 ${score.toLocaleString("ko-KR")}점`;
  gameOverOverlayEl.classList.remove("hidden");
}

function saveBestScore() {
  if (score > bestScore) {
    bestScore = score;
    safeStorageSet(STORAGE_KEY, String(bestScore));
  }
}

function addScore(amount) {
  score += amount;
  saveBestScore();
  syncHud();
}

function dropFruit() {
  if (gameOver || !isStarted || isPaused) return;
  const now = performance.now();
  if (now - lastDropAt < dropCooldown) return;

  const level = nextFruitLevel;
  const fruit = FRUITS[level];
  const x = clamp(pointerX, fruit.radius + 6, FIELD.width - fruit.radius - 6);
  fruits.push(createFruit(level, x, 36, { dangerGraceMs: DROP_DANGER_GRACE_MS }));
  playTone({ frequency: 520 + level * 60, duration: 0.08, type: "triangle", volume: 0.03, slideTo: 360 + level * 40 });
  nextFruitLevel = randomSpawnLevel();
  lastDropAt = now;
  syncHud();
}

function updatePointer(clientX) {
  const rect = canvas.getBoundingClientRect();
  const scale = FIELD.width / rect.width;
  pointerX = clamp((clientX - rect.left) * scale, 24, FIELD.width - 24);
}

function handlePointerMove(event) {
  updatePointer(event.clientX);
}

function handleTouchMove(event) {
  if (!event.touches[0]) return;
  updatePointer(event.touches[0].clientX);
}

function isMergable(a, b) {
  return a.level === b.level && a.level < FRUITS.length - 1 && a.mergeCooldown <= 0 && b.mergeCooldown <= 0;
}

function mergeFruit(a, b) {
  const nextLevel = a.level + 1;
  const nx = (a.x + b.x) / 2;
  const ny = (a.y + b.y) / 2;
  const nvx = (a.vx + b.vx) / 2;
  const nvy = (a.vy + b.vy) / 2;

  fruits = fruits.filter((fruit) => fruit.id !== a.id && fruit.id !== b.id);
  const merged = createFruit(nextLevel, nx, ny, {
    vx: nvx,
    vy: nvy - 1.8,
    dangerGraceMs: MERGE_DANGER_GRACE_MS,
  });
  merged.mergeCooldown = 10;
  fruits.push(merged);

  createBurst(nx, ny, FRUITS[nextLevel].accent);
  addScore(FRUITS[nextLevel].points);
  playTone({
    frequency: 420 + nextLevel * 45,
    duration: 0.18,
    type: "sine",
    volume: 0.06,
    slideTo: 760 + nextLevel * 40,
  });
}

function resolveCollisions() {
  for (let i = 0; i < fruits.length; i += 1) {
    const a = fruits[i];
    const aInfo = FRUITS[a.level];

    for (let j = i + 1; j < fruits.length; j += 1) {
      const b = fruits[j];
      const bInfo = FRUITS[b.level];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 0.0001;
      const minDistance = aInfo.radius + bInfo.radius;

      if (distance >= minDistance) continue;

      const overlap = minDistance - distance;
      const nx = dx / distance;
      const ny = dy / distance;
      const totalMass = aInfo.radius + bInfo.radius;
      const aShare = bInfo.radius / totalMass;
      const bShare = aInfo.radius / totalMass;

      a.x -= nx * overlap * aShare;
      a.y -= ny * overlap * aShare;
      b.x += nx * overlap * bShare;
      b.y += ny * overlap * bShare;

      const relativeVelocity = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (relativeVelocity < 0) {
        const impulse = 0.34 * relativeVelocity;
        a.vx += nx * impulse * bShare;
        a.vy += ny * impulse * bShare;
        b.vx -= nx * impulse * aShare;
        b.vy -= ny * impulse * aShare;
      }

      if (isMergable(a, b) && overlap > Math.min(aInfo.radius, bInfo.radius) * 0.18) {
        mergeFruit(a, b);
        return;
      }
    }
  }
}

function updatePhysics(dtFactor) {
  const dtMs = dtFactor * 16.67;
  fruits.forEach((fruit) => {
    const info = FRUITS[fruit.level];
    fruit.mergeCooldown -= dtFactor;
    fruit.dangerGraceMs = Math.max(0, fruit.dangerGraceMs - dtMs);
    fruit.vy += FIELD.gravity * dtFactor;
    fruit.vx *= Math.pow(FIELD.airDrag, dtFactor);
    fruit.vy *= Math.pow(FIELD.airDrag, dtFactor * 0.35);
    fruit.x += fruit.vx * dtFactor;
    fruit.y += fruit.vy * dtFactor;
    fruit.rotation += fruit.spin * dtFactor;

    if (fruit.x - info.radius < 0) {
      fruit.x = info.radius;
      fruit.vx *= -FIELD.wallBounce;
    }

    if (fruit.x + info.radius > FIELD.width) {
      fruit.x = FIELD.width - info.radius;
      fruit.vx *= -FIELD.wallBounce;
    }

    if (fruit.y + info.radius > FIELD.height) {
      fruit.y = FIELD.height - info.radius;
      fruit.vy *= -FIELD.floorBounce;
      fruit.vx *= 0.94;
      if (Math.abs(fruit.vy) < 0.7) fruit.vy = 0;
    }
  });

  for (let pass = 0; pass < 3; pass += 1) {
    resolveCollisions();
  }

  particles = particles.filter((particle) => particle.life > 0);
  particles.forEach((particle) => {
    particle.x += particle.vx * dtFactor;
    particle.y += particle.vy * dtFactor;
    particle.vx *= 0.97;
    particle.vy += 0.08 * dtFactor;
    particle.life -= dtFactor;
  });
}

function updateGameOver(dtMs) {
  const isDanger = fruits.some((fruit) => {
    if (fruit.dangerGraceMs > 0) return false;
    return fruit.y - FRUITS[fruit.level].radius < FIELD.warningY;
  });
  if (isDanger) {
    topDangerMs += dtMs;
    if (topDangerMs > DIFFICULTIES[currentDifficulty].topDangerLimit) {
      endGame();
      playTone({ frequency: 210, duration: 0.45, type: "sawtooth", volume: 0.05, slideTo: 90 });
    }
  } else {
    topDangerMs = Math.max(0, topDangerMs - dtMs * 1.4);
  }
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  gradient.addColorStop(0, "#fff6e6");
  gradient.addColorStop(0.5, "#fbd888");
  gradient.addColorStop(1, "#efb957");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  ctx.fillStyle = "rgba(255,255,255,0.24)";
  for (let i = 0; i < 6; i += 1) {
    const y = 120 + i * 98;
    ctx.fillRect(0, y, FIELD.width, 2);
  }
}

function createFruitGradient(radius, accent, color, x = 0, y = 0) {
  const body = ctx.createRadialGradient(
    x - radius * 0.35,
    y - radius * 0.42,
    radius * 0.14,
    x,
    y,
    radius
  );
  body.addColorStop(0, accent);
  body.addColorStop(1, color);
  return body;
}

function drawHighlight(radius, alpha = 0.22, x = 0, y = 0) {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.arc(x - radius * 0.32, y - radius * 0.28, radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawLeaf(leafColor, x, y, rx, ry, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = leafColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStem(width, fromX, fromY, toX, toY) {
  ctx.strokeStyle = "#6e4b25";
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.quadraticCurveTo((fromX + toX) / 2, toY + (fromY - toY) * 0.3, toX, toY);
  ctx.stroke();
}

function drawOutline(pathBuilder, color = "rgba(155, 98, 16, 0.55)", width = 2.5) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  pathBuilder();
  ctx.stroke();
}

function drawCuteFace(radius, x = 0, y = 0, scale = 1) {
  const eyeY = y - radius * 0.02 * scale;
  const eyeOffsetX = radius * 0.2 * scale;
  const eyeR = Math.max(1.4, radius * 0.06 * scale);
  const mouthY = y + radius * 0.16 * scale;
  const mouthW = radius * 0.18 * scale;

  ctx.fillStyle = "#5a351b";
  ctx.beginPath();
  ctx.arc(x - eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
  ctx.arc(x + eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#8b4f26";
  ctx.lineWidth = Math.max(1.2, radius * 0.03 * scale);
  ctx.beginPath();
  ctx.moveTo(x - mouthW, mouthY);
  ctx.quadraticCurveTo(x, mouthY + radius * 0.12 * scale, x + mouthW, mouthY);
  ctx.stroke();
}

function drawCherry(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(146, 34, 34, 0.45)", Math.max(1.6, r * 0.07));
  drawStem(Math.max(2, r * 0.08), 0, -r * 0.2, -r * 0.04, -r * 1.02);
  drawLeaf(info.leaf, r * 0.22, -r * 0.86, r * 0.22, r * 0.12, -0.38);
  drawHighlight(r, 0.24);
  drawCuteFace(r, 0, r * 0.08, 0.84);
}

function drawStrawberry(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.78);
  ctx.bezierCurveTo(r * 0.82, -r * 0.66, r * 0.9, r * 0.1, r * 0.34, r * 0.84);
  ctx.quadraticCurveTo(0, r * 1.08, -r * 0.34, r * 0.84);
  ctx.bezierCurveTo(-r * 0.9, r * 0.1, -r * 0.82, -r * 0.66, 0, -r * 0.78);
  ctx.fill();
  drawOutline(() => {
    ctx.moveTo(0, -r * 0.78);
    ctx.bezierCurveTo(r * 0.82, -r * 0.66, r * 0.9, r * 0.1, r * 0.34, r * 0.84);
    ctx.quadraticCurveTo(0, r * 1.08, -r * 0.34, r * 0.84);
    ctx.bezierCurveTo(-r * 0.9, r * 0.1, -r * 0.82, -r * 0.66, 0, -r * 0.78);
  }, "rgba(175, 47, 52, 0.5)", Math.max(1.8, r * 0.055));

  for (let row = -2; row <= 2; row += 1) {
    for (let col = -2; col <= 2; col += 1) {
      const sx = col * r * 0.22 + (Math.abs(row) % 2) * r * 0.08;
      const sy = row * r * 0.2 + r * 0.12;
      if (Math.abs(sx) < (r * 0.56 - Math.max(0, sy) * 0.28) && sy < r * 0.72) {
        ctx.fillStyle = "#ffd86a";
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 0.05, r * 0.08, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  for (let i = 0; i < 5; i += 1) {
    drawLeaf(info.leaf, Math.cos((i / 5) * Math.PI * 2 - Math.PI / 2) * r * 0.16, -r * 0.9, r * 0.2, r * 0.1, (i / 5) * Math.PI * 2);
  }
  drawStem(Math.max(2, r * 0.07), 0, -r * 0.58, 0, -r * 1.04);
  drawHighlight(r, 0.18, 0, -r * 0.04);
  drawCuteFace(r, 0, r * 0.2, 0.85);
}

function drawGrapes(info) {
  const r = info.radius;
  const grapeR = r * 0.34;
  const grapes = [
    [0, -r * 0.4],
    [-r * 0.26, -r * 0.08],
    [r * 0.26, -r * 0.08],
    [-r * 0.14, r * 0.24],
    [r * 0.14, r * 0.24],
  ];

  drawLeaf(info.leaf, r * 0.18, -r * 0.8, r * 0.26, r * 0.14, -0.3);
  drawStem(Math.max(2, r * 0.08), 0, -r * 0.44, -r * 0.08, -r * 0.96);

  grapes.forEach(([x, y]) => {
    ctx.fillStyle = createFruitGradient(grapeR, info.accent, info.color, x, y);
    ctx.beginPath();
    ctx.arc(x, y, grapeR, 0, Math.PI * 2);
    ctx.fill();
    drawOutline(() => {
      ctx.arc(x, y, grapeR, 0, Math.PI * 2);
    }, "rgba(89, 47, 153, 0.45)", Math.max(1.3, r * 0.045));
    drawHighlight(grapeR, 0.2, x, y);
  });
  drawCuteFace(grapeR, 0, r * 0.24, 0.85);
}

function drawOrange(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(198, 110, 28, 0.5)", Math.max(1.8, r * 0.05));

  ctx.strokeStyle = "rgba(255, 236, 178, 0.42)";
  ctx.lineWidth = Math.max(2, r * 0.05);
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI * 2 * i) / 6 + 0.15;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle) * r * 0.92, Math.sin(angle) * r * 0.92);
    ctx.stroke();
  }

  drawLeaf(info.leaf, r * 0.16, -r * 0.82, r * 0.24, r * 0.12, -0.35);
  drawStem(Math.max(2, r * 0.06), 0, -r * 0.12, 0, -r * 0.84);
  drawHighlight(r, 0.2);
  drawCuteFace(r, 0, r * 0.08, 0.88);
}

function drawApple(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(158, 33, 33, 0.5)", Math.max(1.8, r * 0.05));

  ctx.fillStyle = "rgba(120, 20, 20, 0.18)";
  ctx.beginPath();
  ctx.arc(0, -r * 0.76, r * 0.2, 0, Math.PI * 2);
  ctx.fill();

  drawLeaf(info.leaf, r * 0.26, -r * 0.88, r * 0.24, r * 0.13, -0.42);
  drawStem(Math.max(2, r * 0.08), 0, -r * 0.6, r * 0.02, -r * 1.02);
  drawHighlight(r, 0.22);
  drawCuteFace(r, 0, r * 0.14, 0.92);
}

function drawPear(info, fruitId) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(160, 137, 40, 0.48)", Math.max(1.8, r * 0.05));

  for (let i = 0; i < 10; i += 1) {
    const angle = fruitId * 0.71 + i * 1.91;
    const distance = r * (0.16 + (i % 4) * 0.13);
    const px = Math.cos(angle) * distance * 0.7;
    const py = Math.sin(angle * 1.3) * distance * 0.9 + r * 0.05;
    ctx.fillStyle = "rgba(132, 104, 34, 0.18)";
    ctx.beginPath();
    ctx.arc(px, py, r * 0.03, 0, Math.PI * 2);
    ctx.fill();
  }

  drawLeaf(info.leaf, r * 0.24, -r * 0.98, r * 0.25, r * 0.12, -0.25);
  drawStem(Math.max(2, r * 0.07), 0, -r * 0.7, 0, -r * 1.1);
  drawHighlight(r, 0.18);
  drawCuteFace(r, 0, r * 0.2, 0.9);
}

function drawPeach(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(202, 130, 61, 0.44)", Math.max(1.8, r * 0.048));

  ctx.strokeStyle = "rgba(220, 118, 88, 0.35)";
  ctx.lineWidth = Math.max(2, r * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.74);
  ctx.bezierCurveTo(-r * 0.05, -r * 0.2, -r * 0.04, r * 0.44, 0, r * 0.88);
  ctx.stroke();

  drawLeaf(info.leaf, r * 0.22, -r * 0.92, r * 0.28, r * 0.12, -0.48);
  drawStem(Math.max(2, r * 0.07), 0, -r * 0.64, 0, -r * 1.02);
  drawHighlight(r, 0.22);
  drawCuteFace(r, 0, r * 0.12, 0.9);
}

function drawMelon(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(186, 160, 32, 0.46)", Math.max(2.2, r * 0.045));

  ctx.strokeStyle = "rgba(222, 249, 182, 0.36)";
  ctx.lineWidth = Math.max(2, r * 0.04);
  for (let i = -3; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.28 + Math.abs(i) * 0.14), Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.28 + Math.abs(i) * 0.14), -Math.PI * 0.1, Math.PI * 1.1);
    ctx.stroke();
  }

  drawLeaf(info.leaf, r * 0.14, -r * 0.92, r * 0.24, r * 0.12, -0.36);
  drawStem(Math.max(2, r * 0.06), 0, -r * 0.14, 0, -r * 0.88);
  drawHighlight(r, 0.16);
  drawCuteFace(r, 0, r * 0.08, 0.85);
}

function drawWatermelon(info) {
  const r = info.radius;
  ctx.fillStyle = createFruitGradient(r, info.accent, info.color);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  drawOutline(() => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }, "rgba(45, 121, 41, 0.52)", Math.max(2.4, r * 0.042));

  ctx.strokeStyle = "rgba(25, 102, 32, 0.34)";
  ctx.lineWidth = Math.max(3, r * 0.07);
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.18, -r * 0.9);
    ctx.bezierCurveTo(i * r * 0.28, -r * 0.36, i * r * 0.06, r * 0.3, i * r * 0.18, r * 0.9);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(172, 240, 148, 0.26)";
  ctx.lineWidth = Math.max(2, r * 0.03);
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.18 + r * 0.04, -r * 0.86);
    ctx.bezierCurveTo(i * r * 0.26, -r * 0.3, i * r * 0.1, r * 0.34, i * r * 0.2, r * 0.82);
    ctx.stroke();
  }

  drawStem(Math.max(2, r * 0.06), 0, -r * 0.1, 0, -r * 0.72);
  drawHighlight(r, 0.14);
  drawCuteFace(r, 0, r * 0.08, 0.8);
}

function drawFruit(fruit) {
  const info = FRUITS[fruit.level];
  ctx.save();
  ctx.translate(fruit.x, fruit.y);
  ctx.rotate(fruit.rotation);

  switch (fruit.level) {
    case 0:
      drawCherry(info);
      break;
    case 1:
      drawStrawberry(info);
      break;
    case 2:
      drawGrapes(info);
      break;
    case 3:
      drawOrange(info);
      break;
    case 4:
      drawApple(info);
      break;
    case 5:
      drawPear(info, fruit.id);
      break;
    case 6:
      drawPeach(info);
      break;
    case 7:
      drawMelon(info);
      break;
    default:
      drawWatermelon(info);
      break;
  }

  ctx.restore();
}

function drawParticles() {
  particles.forEach((particle) => {
    ctx.globalAlpha = Math.max(0, particle.life / 36);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawDropGuide() {
  if (gameOver || !isStarted || isPaused) return;

  const info = FRUITS[nextFruitLevel];
  const x = clamp(pointerX, info.radius + 6, FIELD.width - info.radius - 6);

  ctx.save();
  ctx.strokeStyle = "rgba(97, 54, 22, 0.25)";
  ctx.setLineDash([8, 10]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, 58);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.globalAlpha = 0.66;
  const preview = { x, y: 38, level: nextFruitLevel, rotation: 0 };
  drawFruit(preview);
  ctx.globalAlpha = 1;
  ctx.restore();
}

function render() {
  drawBackground();
  drawDropGuide();
  fruits.forEach(drawFruit);
  drawParticles();
}

function frame(now) {
  const dtMs = Math.min(32, now - lastTime || 16.67);
  const dtFactor = dtMs / 16.67;
  lastTime = now;

  if (!gameOver && !isPaused) {
    updatePhysics(dtFactor);
    updateGameOver(dtMs);
  }

  render();
  requestAnimationFrame(frame);
}

function startGame() {
  isStarted = true;
  isPaused = false;
  startOverlayEl.classList.add("hidden");
  pauseOverlayEl.classList.add("hidden");
  syncControls();
}

function togglePause(forceValue) {
  if (!isStarted || gameOver) return;
  isPaused = typeof forceValue === "boolean" ? forceValue : !isPaused;
  pauseOverlayEl.classList.toggle("hidden", !isPaused);
  syncControls();
  if (isPaused) {
    playTone({ frequency: 280, duration: 0.12, type: "square", volume: 0.03, slideTo: 240 });
  } else {
    playTone({ frequency: 320, duration: 0.12, type: "square", volume: 0.03, slideTo: 420 });
  }
}

function shiftPointer(direction) {
  if (!isStarted || gameOver) return;
  pointerX = clamp(pointerX + direction * 24, 24, FIELD.width - 24);
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  syncControls();
  if (soundEnabled) {
    playTone({ frequency: 640, duration: 0.08, type: "triangle", volume: 0.035, slideTo: 820 });
  }
}

canvas.addEventListener("mousemove", handlePointerMove);
canvas.addEventListener("click", dropFruit);
canvas.addEventListener("touchstart", (event) => {
  if (event.touches[0]) updatePointer(event.touches[0].clientX);
  ensureAudio();
  dropFruit();
}, { passive: true });
canvas.addEventListener("touchmove", handleTouchMove, { passive: true });
restartButtonEl.addEventListener("click", () => {
  ensureAudio();
  resetGame();
  startGame();
});
overlayRestartButtonEl.addEventListener("click", () => {
  ensureAudio();
  resetGame();
  startGame();
});
startButtonEl.addEventListener("click", () => {
  ensureAudio();
  resetGame();
  startGame();
});
pauseButtonEl.addEventListener("click", () => {
  ensureAudio();
  togglePause();
});
resumeButtonEl.addEventListener("click", () => {
  ensureAudio();
  togglePause(false);
});
soundButtonEl.addEventListener("click", () => {
  ensureAudio();
  toggleSound();
});

difficultyButtonEls.forEach((button) => {
  button.addEventListener("click", () => {
    applyDifficulty(button.dataset.difficulty);
    if (!isStarted) {
      syncHud();
    }
  });
});

window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", "Space", "KeyA", "KeyD", "KeyP"].includes(event.code)) {
    event.preventDefault();
  }

  if (event.code === "KeyA" || event.code === "ArrowLeft") {
    shiftPointer(-1);
  }

  if (event.code === "KeyD" || event.code === "ArrowRight") {
    shiftPointer(1);
  }

  if (event.code === "Space") {
    ensureAudio();
    dropFruit();
  }

  if (event.code === "KeyP") {
    ensureAudio();
    togglePause();
  }
});

buildFruitChain();
renderRankings();
applyDifficulty(currentDifficulty);
syncHud();
resetGame();
requestAnimationFrame(frame);
