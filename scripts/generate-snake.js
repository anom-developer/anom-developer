#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const USERNAME = 'anom-developer';
const OUT_PATH = path.resolve(__dirname, '..', 'assets', 'snake.svg');

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          headers: {
            'User-Agent': 'anom-developer-snake-generator',
            Accept: 'text/html',
          },
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => resolve(body));
        },
      )
      .on('error', reject);
  });
}

function parseContributions(html) {
  const byDate = new Map();
  const tdRegex = /<td\b[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*>/g;
  let match;
  while ((match = tdRegex.exec(html)) !== null) {
    const tag = match[0];
    const date = match[1];
    const levelMatch = tag.match(/data-level="(\d)"/);
    const level = levelMatch ? Number(levelMatch[1]) : 0;
    byDate.set(date, Math.max(0, Math.min(4, level)));
  }

  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const totalLabel = totalMatch ? `${totalMatch[1]} contributions` : 'GitHub Activity';

  const dates = Array.from(byDate.keys()).sort();
  if (dates.length === 0) {
    // Fallback 53x7 grid if offline/empty
    const grid = [];
    for (let w = 0; w < 53; w++) {
      for (let d = 0; d < 7; d++) {
        grid.push({ week: w, day: d, date: '', level: w > 38 && (w + d) % 3 === 0 ? ((w + d) % 4) + 1 : 0 });
      }
    }
    return { grid, weeks: 53, totalLabel };
  }

  // Align to Sunday-Saturday columns
  const firstDate = new Date(`${dates[0]}T00:00:00Z`);
  const startOffset = firstDate.getUTCDay();
  const grid = [];

  for (let i = 0; i < dates.length; i++) {
    const dStr = dates[i];
    const dt = new Date(`${dStr}T00:00:00Z`);
    const diffDays = Math.round((dt.getTime() - firstDate.getTime()) / 86400000) + startOffset;
    const week = Math.floor(diffDays / 7);
    const day = dt.getUTCDay();
    grid.push({
      week,
      day,
      date: dStr,
      level: byDate.get(dStr) ?? 0,
    });
  }

  const weeks = Math.max(...grid.map((c) => c.week), 52) + 1;
  return { grid, weeks, totalLabel };
}

// 5x7 pixel font for A N O M
const FONT = {
  A: [
    '01110',
    '10001',
    '10001',
    '11111',
    '10001',
    '10001',
    '10001',
  ],
  N: [
    '10001',
    '11001',
    '10101',
    '10011',
    '10001',
    '10001',
    '10001',
  ],
  O: [
    '01110',
    '10001',
    '10001',
    '10001',
    '10001',
    '10001',
    '01110',
  ],
  M: [
    '10001',
    '11011',
    '10101',
    '10101',
    '10001',
    '10001',
    '10001',
  ],
};

function buildAnomTiles() {
  const letters = ['A', 'N', 'O', 'M'];
  const tiles = [];
  const tileSize = 11;
  const tileGap = 3;
  const step = tileSize + tileGap; // 14
  const letterWidth = 5 * step - tileGap; // 67
  const letterSpacing = 22;
  const totalWidth = letters.length * letterWidth + (letters.length - 1) * letterSpacing; // 334
  const startX = Math.round((900 - totalWidth) / 2);
  const startY = 216;

  letters.forEach((ch, li) => {
    const matrix = FONT[ch];
    const lx = startX + li * (letterWidth + letterSpacing);
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (matrix[r][c] === '1') {
          tiles.push({
            x: lx + c * step,
            y: startY + r * step,
            letterIdx: li,
            row: r,
            col: c,
          });
        }
      }
    }
  });
  return tiles;
}

function generateSvg(parsed) {
  const { grid, weeks, totalLabel } = parsed;
  const cellSize = 12;
  const cellGap = 3;
  const pitch = cellSize + cellGap; // 15
  const gridWidth = weeks * pitch - cellGap;
  const gridX = Math.round((900 - gridWidth) / 2);
  const gridY = 66;

  const levelColors = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'];

  // Build snake route: visit active cells in chronological order with smooth intermediate waypoints
  const activeCells = grid
    .filter((c) => c.level > 0)
    .sort((a, b) => a.week - b.week || a.day - b.day);

  const waypoints = [];
  const startPt = { x: gridX + 6, y: gridY + 3 * pitch + 6 };
  waypoints.push(startPt);

  if (activeCells.length > 0) {
    // Sample up to 28 evenly spaced active cells so path stays silky smooth
    const stride = Math.max(1, Math.floor(activeCells.length / 26));
    let prevWeek = 0;
    for (let i = 0; i < activeCells.length; i += stride) {
      const c = activeCells[i];
      if (c.week - prevWeek > 6) {
        const midWeek = Math.floor((prevWeek + c.week) / 2);
        waypoints.push({
          x: gridX + midWeek * pitch + 6,
          y: gridY + ((midWeek % 2 === 0 ? 1 : 5) * pitch) + 6,
        });
      }
      waypoints.push({
        x: gridX + c.week * pitch + 6,
        y: gridY + c.day * pitch + 6,
        cell: c,
      });
      prevWeek = c.week;
    }
    const last = activeCells[activeCells.length - 1];
    const lastPt = { x: gridX + last.week * pitch + 6, y: gridY + last.day * pitch + 6, cell: last };
    if (waypoints[waypoints.length - 1].x !== lastPt.x || waypoints[waypoints.length - 1].y !== lastPt.y) {
      waypoints.push(lastPt);
    }
  } else {
    for (let w = 4; w < weeks; w += 8) {
      waypoints.push({ x: gridX + w * pitch + 6, y: gridY + ((w % 16 === 4 ? 1 : 5) * pitch) + 6 });
    }
  }

  // Exit down toward the ANOM assembly zone
  waypoints.push({ x: 450, y: gridY + 7 * pitch + 18 });
  waypoints.push({ x: 450, y: 204 });

  const pathD = waypoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ');

  const durSec = 14;
  const activeKeySet = new Map();
  for (let i = 0; i < waypoints.length; i++) {
    if (waypoints[i].cell) {
      const t = i / (waypoints.length - 1);
      activeKeySet.set(`${waypoints[i].cell.week}-${waypoints[i].cell.day}`, t);
    }
  }

  // Render contribution grid cells
  const gridRects = grid
    .map((c) => {
      const x = gridX + c.week * pitch;
      const y = gridY + c.day * pitch;
      const fill = levelColors[c.level];
      const key = `${c.week}-${c.day}`;

      if (c.level === 0) {
        return `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${fill}" />`;
      }

      // Active cell: pulses/eaten when snake passes around tHit (or proportional to week)
      const tHit = activeKeySet.has(key)
        ? activeKeySet.get(key)
        : Math.min(0.88, Math.max(0.05, (c.week / weeks) * 0.85));
      const tBefore = Math.max(0.01, tHit - 0.025).toFixed(3);
      const tPeak = tHit.toFixed(3);
      const tAfter = Math.min(0.95, tHit + 0.03).toFixed(3);

      return `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${fill}">
        <animate attributeName="fill" values="${fill};${fill};#7ee787;#161b22;#161b22;${fill}" keyTimes="0;${tBefore};${tPeak};${tAfter};0.94;1" dur="${durSec}s" repeatCount="indefinite" />
      </rect>`;
    })
    .join('\n    ');

  // Snake segments (head + 9 body segments)
  const segCount = 10;
  const snakeSegments = [];
  for (let s = segCount - 1; s >= 0; s--) {
    const isHead = s === 0;
    const radius = isHead ? 7.2 : Math.max(3.2, 6.8 - s * 0.38);
    const color = isHead ? '#38bdf8' : s < 3 ? '#39d353' : s < 6 ? '#26a641' : '#006d32';
    const beginOffset = -(s * 0.09);
    snakeSegments.push(`
      <g>
        <animateMotion dur="${durSec}s" begin="${beginOffset.toFixed(2)}s" repeatCount="indefinite" path="${pathD}" rotate="auto" />
        <circle r="${radius.toFixed(1)}" fill="${color}" ${isHead ? 'stroke="#e0f2fe" stroke-width="1.2"' : ''} />
        ${isHead ? '<circle cx="2.5" cy="-2.3" r="1.3" fill="#0d1117" /><circle cx="2.5" cy="2.3" r="1.3" fill="#0d1117" />' : ''}
      </g>`);
  }

  // ANOM pixel assembly tiles
  const anomTiles = buildAnomTiles();
  const anomSvg = anomTiles
    .map((tile, idx) => {
      const progress = idx / Math.max(1, anomTiles.length - 1);
      const tStart = (0.14 + progress * 0.68).toFixed(3);
      const tPop = (parseFloat(tStart) + 0.035).toFixed(3);
      const tDone = (parseFloat(tPop) + 0.035).toFixed(3);
      const targetColor = tile.letterIdx % 2 === 0 ? '#39d353' : '#38bdf8';
      const glowColor = tile.letterIdx % 2 === 0 ? '#7ee787' : '#bae6fd';

      return `<rect x="${tile.x}" y="${tile.y}" width="11" height="11" rx="3" fill="#161b22" stroke="#1e293b" stroke-width="0.6">
        <animate attributeName="fill" values="#161b22;#161b22;${glowColor};${targetColor};${targetColor};#161b22" keyTimes="0;${tStart};${tPop};${tDone};0.94;1" dur="${durSec}s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.28;0.28;1;1;1;0.28" keyTimes="0;${tStart};${tPop};${tDone};0.94;1" dur="${durSec}s" repeatCount="indefinite" />
      </rect>`;
    })
    .join('\n    ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 356" width="900" height="356" role="img" aria-label="ANOM Developer Contribution Snake">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090d16" />
      <stop offset="100%" stop-color="#0d1117" />
    </linearGradient>
    <linearGradient id="dividerGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1e293b" stop-opacity="0" />
      <stop offset="50%" stop-color="#38bdf8" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#1e293b" stop-opacity="0" />
    </linearGradient>
    <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.5" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    <style>
      .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
      .mono { font-family: "JetBrains Mono", "SFMono-Regular", Consolas, monospace; }
    </style>
  </defs>

  <!-- Outer Frame -->
  <rect width="900" height="356" rx="16" fill="url(#bgGrad)" stroke="#1e293b" stroke-width="1.5" />

  <!-- Top Header -->
  <circle cx="34" cy="30" r="4.5" fill="#39d353">
    <animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" />
  </circle>
  <text x="48" y="34" class="mono" font-size="12.5" font-weight="600" fill="#e2e8f0">anom-developer <tspan fill="#64748b">::</tspan> <tspan fill="#38bdf8">activity-snake</tspan></text>

  <!-- Contribution Count Pill -->
  <rect x="706" y="16" width="166" height="26" rx="13" fill="#111827" stroke="#1e293b" />
  <text x="789" y="33" text-anchor="middle" class="mono" font-size="11.5" fill="#7ee787">${totalLabel}</text>

  <!-- Contribution Grid -->
  <g id="contribution-grid">
    ${gridRects}
  </g>

  <!-- Legend -->
  <text x="720" y="190" class="sans" font-size="10.5" fill="#64748b">Less</text>
  <rect x="748" y="181" width="10" height="10" rx="2" fill="#161b22" />
  <rect x="762" y="181" width="10" height="10" rx="2" fill="#0e4429" />
  <rect x="776" y="181" width="10" height="10" rx="2" fill="#006d32" />
  <rect x="790" y="181" width="10" height="10" rx="2" fill="#26a641" />
  <rect x="804" y="181" width="10" height="10" rx="2" fill="#39d353" />
  <text x="820" y="190" class="sans" font-size="10.5" fill="#64748b">More</text>

  <!-- Glowing Divider -->
  <rect x="60" y="200" width="780" height="1.5" fill="url(#dividerGrad)" />

  <!-- Animated Snake -->
  <g id="snake" filter="url(#softGlow)">
    ${snakeSegments.join('')}
  </g>

  <!-- Pixel Assembly: A N O M -->
  <g id="anom-assembly">
    ${anomSvg}
  </g>

  <!-- Bottom Caption -->
  <text x="450" y="336" text-anchor="middle" class="mono" font-size="11" fill="#64748b">commits collected → assembling <tspan fill="#e2e8f0" font-weight="600">ANOM</tspan> · desktop, CLI &amp; web tools</text>
</svg>
`;
}

async function main() {
  const localHtmlPath = process.argv[2];
  const html = localHtmlPath
    ? fs.readFileSync(path.resolve(localHtmlPath), 'utf8')
    : await fetchText(`https://github.com/users/${USERNAME}/contributions`);

  const parsed = parseContributions(html);
  const svg = generateSvg(parsed);
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, svg, 'utf8');
  console.log(`Generated ${OUT_PATH} (${parsed.totalLabel}, ${parsed.grid.filter((c) => c.level > 0).length} active days)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
