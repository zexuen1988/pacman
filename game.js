(() => {
  const TILE = 40;
  const COLS = 15;
  const ROWS = 15;

  const RAW = [
    "###############",
    "#.............#",
    "#.###.#.#.###.#",
    "#o..#.#.#.#..o#",
    "#.#.#.#.#.#.#.#",
    "#...#.....#...#",
    "##.#.#####.#.##",
    "#...#..P..#...#",
    "##.#.#####.#.##",
    "#...#.....#...#",
    "#.#.#.#.#.#.#.#",
    "#o..#.#.#.#..o#",
    "#.###.#.#.###.#",
    "#.............#",
    "###############",
  ];

  const T = { WALL: 1, DOT: 2, EMPTY: 0, POWER: 3 };

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("score");
  const livesEl = document.getElementById("lives");
  const overlay = document.getElementById("overlay");
  const overlayText = document.getElementById("overlay-text");
  const restartBtn = document.getElementById("restart");

  let grid;
  let pac;
  let ghosts;
  let score;
  let lives;
  let dotsLeft;
  let frightenedTimer;
  let ghostEatChain;
  let gameOver;
  let won;
  let keys = new Set();
  let queuedDir = null;
  let pacStartCell = { x: 7, y: 7 };

  const DIRS = {
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
  };

  function parseMaze() {
    grid = [];
    dotsLeft = 0;
    let pacStart = { x: 7, y: 7 };
    for (let y = 0; y < ROWS; y++) {
      const row = [];
      for (let x = 0; x < COLS; x++) {
        const c = RAW[y][x];
        if (c === "#") row.push(T.WALL);
        else if (c === ".") {
          row.push(T.DOT);
          dotsLeft++;
        } else if (c === "o") {
          row.push(T.POWER);
          dotsLeft++;
        } else if (c === "P") {
          row.push(T.EMPTY);
          pacStart = { x, y };
        } else row.push(T.EMPTY);
      }
      grid.push(row);
    }
    return pacStart;
  }

  function tileAt(x, y) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return T.WALL;
    return grid[y][x];
  }

  function walkable(x, y) {
    return tileAt(x, y) !== T.WALL;
  }

  function opposite(a, b) {
    return a && b && a.x === -b.x && a.y === -b.y;
  }

  function makeGhost(x, y, color, scatterCorner) {
    return {
      x: x * TILE + TILE / 2,
      y: y * TILE + TILE / 2,
      tileX: x,
      tileY: y,
      dir: { x: -1, y: 0 },
      nextDir: null,
      color,
      scatterCorner,
      eaten: false,
      speed: 95,
      baseSpeed: 95,
    };
  }

  function syncTileTracking(ent) {
    ent.lastTileX = Math.floor(ent.x / TILE);
    ent.lastTileY = Math.floor(ent.y / TILE);
  }

  function resetActors(pacStart) {
    pac = {
      x: pacStart.x * TILE + TILE / 2,
      y: pacStart.y * TILE + TILE / 2,
      dir: { x: 1, y: 0 },
      nextDir: null,
      mouth: 0,
      speed: 120,
    };
    syncTileTracking(pac);
    ghosts = [
      makeGhost(7, 3, "#ff5555", { x: COLS - 2, y: 1 }),
      makeGhost(6, 4, "#ff9de2", { x: 1, y: 1 }),
      makeGhost(8, 4, "#55ffff", { x: COLS - 2, y: ROWS - 2 }),
      makeGhost(7, 4, "#ffb347", { x: 1, y: ROWS - 2 }),
    ];
    ghosts.forEach(syncTileTracking);
    frightenedTimer = 0;
    ghostEatChain = 0;
  }

  function initGame() {
    pacStartCell = parseMaze();
    score = 0;
    lives = 3;
    gameOver = false;
    won = false;
    keys.clear();
    queuedDir = null;
    resetActors(pacStartCell);
    updateHud();
    hideOverlay();
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    livesEl.textContent = String(lives);
  }

  function showOverlay(msg) {
    overlayText.textContent = msg;
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function ghostTarget(g) {
    if (frightenedTimer > 0) {
      return {
        x: (Math.sin(g.tileX * 1.7 + g.tileY) * 0.5 + 0.5) * (COLS - 1) * TILE,
        y: (Math.cos(g.tileY * 1.3) * 0.5 + 0.5) * (ROWS - 1) * TILE,
      };
    }
    const px = pac.x;
    const py = pac.y;
    if (g.color === "#ff9de2") {
      const ahead = { x: px + pac.dir.x * TILE * 4, y: py + pac.dir.y * TILE * 4 };
      return { x: ahead.x * 2 - ghosts[0].x, y: ahead.y * 2 - ghosts[0].y };
    }
    if (g.color === "#55ffff") {
      const bx = ghosts[0].x;
      const by = ghosts[0].y;
      const mx = (px + pac.dir.x * TILE * 2 - bx) * 2 + bx;
      const my = (py + pac.dir.y * TILE * 2 - by) * 2 + by;
      return { x: mx, y: my };
    }
    if (g.color === "#ffb347") {
      const d = distSq(g.x, g.y, px, py);
      if (d < (8 * TILE) ** 2) {
        return { x: g.scatterCorner.x * TILE, y: g.scatterCorner.y * TILE };
      }
    }
    return { x: px, y: py };
  }

  function pickGhostDir(g) {
    const tx = Math.floor(g.x / TILE);
    const ty = Math.floor(g.y / TILE);
    const cx = (tx + 0.5) * TILE;
    const cy = (ty + 0.5) * TILE;
    const aligned = Math.abs(g.x - cx) < 2 && Math.abs(g.y - cy) < 2;
    if (!aligned) return;

    g.tileX = tx;
    g.tileY = ty;

    const choices = [];
    for (const d of [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ]) {
      if (opposite(d, g.dir)) continue;
      if (walkable(tx + d.x, ty + d.y)) choices.push(d);
    }
    if (choices.length === 0) {
      g.dir = { x: -g.dir.x, y: -g.dir.y };
      return;
    }

    if (frightenedTimer > 0) {
      g.dir = choices[Math.floor(Math.random() * choices.length)];
      return;
    }

    const tgt = ghostTarget(g);
    let best = choices[0];
    let bestD = Infinity;
    for (const d of choices) {
      const nx = (tx + d.x + 0.5) * TILE;
      const ny = (ty + d.y + 0.5) * TILE;
      const dd = distSq(nx, ny, tgt.x, tgt.y);
      if (dd < bestD || (dd === bestD && Math.random() < 0.5)) {
        bestD = dd;
        best = d;
      }
    }
    g.dir = best;
  }

  function consumeTile(tx, ty) {
    const cell = grid[ty][tx];
    if (cell === T.DOT) {
      grid[ty][tx] = T.EMPTY;
      score += 10;
      dotsLeft--;
      updateHud();
    } else if (cell === T.POWER) {
      grid[ty][tx] = T.EMPTY;
      score += 50;
      dotsLeft--;
      frightenedTimer = 6.5;
      ghostEatChain = 0;
      ghosts.forEach((g) => {
        g.eaten = false;
        g.speed = 70;
      });
      updateHud();
    }
  }

  function moveEntity(ent, dt, speedMul) {
    const sp = ent.speed * speedMul;
    const len = Math.hypot(ent.dir.x, ent.dir.y) || 1;
    const vx = (ent.dir.x / len) * sp * dt;
    const vy = (ent.dir.y / len) * sp * dt;
    let nx = ent.x + vx;
    let ny = ent.y + vy;

    const tx = Math.floor(ent.x / TILE);
    const ty = Math.floor(ent.y / TILE);
    const cx = (tx + 0.5) * TILE;
    const cy = (ty + 0.5) * TILE;
    const aligned = Math.abs(ent.x - cx) < 3 && Math.abs(ent.y - cy) < 3;

    if (aligned && ent.nextDir) {
      const nd = ent.nextDir;
      if (walkable(tx + nd.x, ty + nd.y)) {
        ent.dir = nd;
        ent.nextDir = null;
      }
    }

    const ndir = ent.dir;
    const ntx = Math.floor(nx / TILE);
    const nty = Math.floor(ny / TILE);

    if (!walkable(ntx, nty)) {
      if (Math.abs(ndir.x) > 0) {
        nx = cx;
        ent.x = nx;
      }
      if (Math.abs(ndir.y) > 0) {
        ny = cy;
        ent.y = ny;
      }
    } else {
      ent.x = nx;
      ent.y = ny;
    }

    ent.x = Math.max(TILE * 0.5, Math.min((COLS - 0.5) * TILE, ent.x));
    ent.y = Math.max(TILE * 0.5, Math.min((ROWS - 0.5) * TILE, ent.y));

    const itx = Math.floor(ent.x / TILE);
    const ity = Math.floor(ent.y / TILE);
    if (itx !== ent.lastTileX || ity !== ent.lastTileY) {
      ent.lastTileX = itx;
      ent.lastTileY = ity;
      return { crossed: true, tx: itx, ty: ity };
    }
    return { crossed: false };
  }

  function collideGhost(g) {
    const d = distSq(pac.x, pac.y, g.x, g.y);
    if (d > (TILE * 0.55) ** 2) return false;
    if (g.eaten) return false;

    if (frightenedTimer > 0) {
      g.eaten = true;
      ghostEatChain++;
      score += 200 * ghostEatChain;
      g.x = 7 * TILE + TILE / 2;
      g.y = 4 * TILE + TILE / 2;
      g.dir = { x: 0, y: -1 };
      g.speed = g.baseSpeed;
      syncTileTracking(g);
      updateHud();
      return false;
    }

    lives--;
    updateHud();
    if (lives <= 0) {
      gameOver = true;
      showOverlay("Game over");
      return true;
    }
    resetActors(pacStartCell);
    frightenedTimer = 0;
    return true;
  }

  let last = performance.now();

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (!gameOver && !won) {
      for (const k of keys) {
        if (DIRS[k]) queuedDir = DIRS[k];
      }
      if (queuedDir) pac.nextDir = queuedDir;

      pac.mouth += dt * 10;

      const frightMul = frightenedTimer > 0 ? 0.85 : 1;
      frightenedTimer = Math.max(0, frightenedTimer - dt);
      if (frightenedTimer === 0) {
        ghosts.forEach((g) => {
          g.speed = g.baseSpeed;
          g.eaten = false;
        });
      }

      const pCross = moveEntity(pac, dt, 1);
      if (pCross.crossed) consumeTile(pCross.tx, pCross.ty);

      for (const g of ghosts) {
        pickGhostDir(g);
        const gsm = g.eaten ? 1.35 : frightenedTimer > 0 ? 0.9 : 1;
        moveEntity(g, dt, gsm * frightMul);
        if (collideGhost(g)) break;
      }

      if (dotsLeft <= 0) {
        won = true;
        showOverlay("You cleared the maze!");
      }
    }

    draw();
    requestAnimationFrame(loop);
  }

  function drawMaze() {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cell = grid[y][x];
        const px = x * TILE;
        const py = y * TILE;
        if (cell === T.WALL) {
          ctx.fillStyle = "#3d4f8f";
          ctx.strokeStyle = "#6b7fd7";
          ctx.lineWidth = 2;
          const inset = 2;
          ctx.fillRect(px + inset, py + inset, TILE - inset * 2, TILE - inset * 2);
          ctx.strokeRect(px + inset + 0.5, py + inset + 0.5, TILE - inset * 2 - 1, TILE - inset * 2 - 1);
        } else if (cell === T.DOT) {
          ctx.fillStyle = "#f8e6c8";
          ctx.beginPath();
          ctx.arc(px + TILE / 2, py + TILE / 2, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (cell === T.POWER) {
          ctx.fillStyle = "#ffe066";
          ctx.beginPath();
          ctx.arc(px + TILE / 2, py + TILE / 2, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawPac() {
    const a = (Math.sin(pac.mouth) * 0.35 + 0.45) * Math.PI;
    const base = Math.atan2(pac.dir.y, pac.dir.x);
    ctx.fillStyle = "#ffe066";
    ctx.beginPath();
    ctx.moveTo(pac.x, pac.y);
    ctx.arc(pac.x, pac.y, TILE * 0.42, base + a, base - a);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#0f0f1a";
    ctx.beginPath();
    ctx.arc(
      pac.x + Math.cos(base) * 10,
      pac.y + Math.sin(base) * 10,
      3.5,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  function drawGhost(g) {
    const r = TILE * 0.38;
    const x = g.x;
    const y = g.y;
    const blue = frightenedTimer > 0 && !g.eaten;
    ctx.fillStyle = blue ? "#3b5bdb" : g.color;
    ctx.beginPath();
    ctx.arc(x, y - r * 0.15, r, Math.PI, 0);
    ctx.lineTo(x + r, y + r * 0.75);
    const w = (r * 2) / 3;
    for (let i = 0; i < 3; i++) {
      const bx = x + r - w * (i + 0.5) * 2;
      ctx.lineTo(bx - w / 2, y + r * 0.75);
      ctx.lineTo(bx - w / 2, y + r * 0.45);
      ctx.lineTo(bx + w / 2, y + r * 0.45);
      ctx.lineTo(bx + w / 2, y + r * 0.75);
    }
    ctx.lineTo(x - r, y + r * 0.75);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fff";
    const eyeX = x + g.dir.x * 4;
    const eyeY = y - r * 0.15 + g.dir.y * 2;
    ctx.beginPath();
    ctx.arc(eyeX - 5, eyeY, 4, 0, Math.PI * 2);
    ctx.arc(eyeX + 5, eyeY, 4, 0, Math.PI * 2);
    ctx.fill();
    if (!blue) {
      ctx.fillStyle = "#224";
      ctx.beginPath();
      ctx.arc(eyeX - 5 + g.dir.x * 2, eyeY + g.dir.y, 2, 0, Math.PI * 2);
      ctx.arc(eyeX + 5 + g.dir.x * 2, eyeY + g.dir.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function draw() {
    ctx.fillStyle = "#0f0f1a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawMaze();
    ghosts.forEach(drawGhost);
    drawPac();
  }

  window.addEventListener("keydown", (e) => {
    if (DIRS[e.key]) {
      e.preventDefault();
      keys.add(e.key);
    }
  });
  window.addEventListener("keyup", (e) => {
    keys.delete(e.key);
  });

  restartBtn.addEventListener("click", () => {
    initGame();
  });

  initGame();
  requestAnimationFrame((t) => {
    last = t;
    requestAnimationFrame(loop);
  });
})();
