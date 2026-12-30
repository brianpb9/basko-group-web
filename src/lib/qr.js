import QRCode from 'qrcode';

// Matriks QR sungguhan (bisa dipindai), digambar sebagai satu path SVG.
export function qrMatrix(value) {
  const { modules } = QRCode.create(String(value), { errorCorrectionLevel: 'M' });
  return { size: modules.size, isDark: (row, col) => Boolean(modules.get(row, col)) };
}

export function qrPath(value) {
  const { size, isDark } = qrMatrix(value);
  let path = '';
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) if (isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
  }
  return { size, path };
}
