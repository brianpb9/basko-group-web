import React, { useMemo } from 'react';
import { qrPath } from '../lib/qr.js';

const QUIET_ZONE = 4; // tepi putih minimal agar mudah dipindai

export default function QrBadge({ value, size = 84, label = '' }) {
  const qr = useMemo(() => (value ? qrPath(value) : null), [value]);
  if (!qr) return null;
  const box = qr.size + QUIET_ZONE * 2;
  const name = label || `Kode QR ${value}`;
  return (
    <div className="qr-badge-box" title={name}>
      <svg
        width={size}
        height={size}
        viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${box} ${box}`}
        role="img"
        aria-label={name}
        shapeRendering="crispEdges"
        style={{ display: 'block' }}
      >
        <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={box} height={box} fill="#fff" />
        <path d={qr.path} fill="#0b111e" />
      </svg>
    </div>
  );
}
