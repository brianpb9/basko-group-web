import React, { useMemo } from 'react';

// Deterministic 21x21 QR-style visual matrix SVG for E-Vouchers, Padel E-Tickets, Free Shuttle Boarding Passes & Member Cards
function hashSeed(str) {
  let h = 2166136261;
  const s = String(str || 'BASKO-PADANG');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function isFinderCell(r, c, size) {
  const inBox = (br, bc) => {
    const dr = r - br;
    const dc = c - bc;
    if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null;
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
    return false;
  };
  const topL = inBox(0, 0);
  if (topL !== null) return topL;
  const topR = inBox(0, size - 7);
  if (topR !== null) return topR;
  const botL = inBox(size - 7, 0);
  if (botL !== null) return botL;
  return null;
}

export default function QrBadge({ value = 'BASKO', size = 84, label = '' }) {
  const cells = useMemo(() => {
    const grid = 21;
    let state = hashSeed(value);
    const rects = [];
    for (let r = 0; r < grid; r += 1) {
      for (let c = 0; c < grid; c += 1) {
        const finder = isFinderCell(r, c, grid);
        let filled = false;
        if (finder !== null) {
          filled = finder;
        } else if (
          (r === 7 && (c <= 7 || c >= grid - 8)) ||
          (c === 7 && (r <= 7 || r >= grid - 8)) ||
          (r === grid - 8 && c <= 7) ||
          (c === grid - 8 && r <= 7)
        ) {
          filled = false; // quiet separator around finder patterns
        } else if (r === 6 || c === 6) {
          filled = (r + c) % 2 === 0; // timing pattern
        } else {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          filled = (state >>> 28) % 2 === 0;
        }
        if (filled) {
          rects.push({ r, c });
        }
      }
    }
    return rects;
  }, [value]);

  return (
    <div
      className="qr-badge-box"
      title={label || `Kode QR ${value}`}
      aria-label={label || `Kode QR ${value}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 25 25"
        role="img"
        aria-hidden="true"
        style={{ display: 'block', shapeRendering: 'crispEdges' }}
      >
        <rect x="0" y="0" width="25" height="25" fill="#ffffff" rx="2" />
        {cells.map(({ r, c }) => (
          <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width="1" height="1" fill="#0b111e" />
        ))}
      </svg>
    </div>
  );
}
