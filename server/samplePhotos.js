import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates a realistic SVG water meter photo for seeded sample records
 * so RT verification & photo proof inspection can be tested immediately.
 */
export function ensureSampleMeterPhoto(uploadsDir, { filename, meterNumber, readingValue, periodLabel, houseBlock, blurred = false }) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const filePath = path.join(uploadsDir, filename);
  if (fs.existsSync(filePath)) {
    return `/uploads/${filename}`;
  }

  const padded = String(Math.round(readingValue)).padStart(5, '0');
  const digits = padded.split('');
  const blurFilter = blurred ? 'filter="url(#blurFilter)"' : '';

  const digitBoxes = digits
    .map((d, i) => {
      const x = 165 + i * 52;
      const isLast = i === digits.length - 1;
      const fill = isLast ? '#7f1d1d' : '#0f172a';
      const textFill = isLast ? '#fecaca' : '#f8fafc';
      return `
        <rect x="${x}" y="168" width="44" height="64" rx="6" fill="${fill}" stroke="#334155" stroke-width="2" />
        <line x1="${x + 2}" y1="200" x2="${x + 42}" y2="200" stroke="rgba(255,255,255,0.08)" stroke-width="1" />
        <text x="${x + 22}" y="212" font-family="monospace" font-size="36" font-weight="700" fill="${textFill}" text-anchor="middle">${d}</text>
      `;
    })
    .join('');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="60%">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#090d16"/>
    </radialGradient>
    <radialGradient id="brassRing" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#cbd5e1"/>
      <stop offset="45%" stop-color="#64748b"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </radialGradient>
    <radialGradient id="dialFace" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="85%" stop-color="#e2e8f0"/>
      <stop offset="100%" stop-color="#cbd5e1"/>
    </radialGradient>
    <filter id="blurFilter">
      <feGaussianBlur stdDeviation="2.6"/>
    </filter>
  </defs>

  <rect width="640" height="440" fill="url(#bg)"/>
  <!-- Subtle pipe mounts -->
  <rect x="0" y="188" width="145" height="64" fill="#334155" stroke="#475569" stroke-width="2"/>
  <rect x="495" y="188" width="145" height="64" fill="#334155" stroke="#475569" stroke-width="2"/>
  <rect x="112" y="176" width="28" height="88" rx="4" fill="#475569"/>
  <rect x="500" y="176" width="28" height="88" rx="4" fill="#475569"/>

  <g ${blurFilter}>
    <!-- Outer meter casing -->
    <circle cx="320" cy="220" r="192" fill="url(#brassRing)" stroke="#0f172a" stroke-width="5"/>
    <circle cx="320" cy="220" r="168" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="4"/>
    <circle cx="320" cy="220" r="154" fill="url(#dialFace)" stroke="#94a3b8" stroke-width="2"/>

    <!-- Header label inside dial -->
    <text x="320" y="114" font-family="sans-serif" font-size="15" font-weight="800" fill="#0f172a" text-anchor="middle" letter-spacing="2">PDAM • TIRTA WARGA</text>
    <text x="320" y="135" font-family="monospace" font-size="13" font-weight="600" fill="#475569" text-anchor="middle">SN: ${meterNumber} • ${houseBlock}</text>

    <!-- Mechanical odometer frame -->
    <rect x="155" y="158" width="276" height="84" rx="10" fill="#1e293b" stroke="#475569" stroke-width="3"/>
    ${digitBoxes}
    <text x="444" y="210" font-family="sans-serif" font-size="22" font-weight="800" fill="#0f172a">m³</text>

    <!-- Analog sub-dials -->
    <g transform="translate(242, 294)">
      <circle r="34" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
      <text y="24" font-family="sans-serif" font-size="10" font-weight="700" fill="#64748b" text-anchor="middle">×0.01</text>
      <line x1="0" y1="0" x2="14" y2="-18" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>
      <circle r="4" fill="#dc2626"/>
    </g>
    <g transform="translate(320, 314)">
      <circle r="28" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
      <text y="20" font-family="sans-serif" font-size="9" font-weight="700" fill="#64748b" text-anchor="middle">×0.001</text>
      <line x1="0" y1="0" x2="-15" y2="-10" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>
      <circle r="3.5" fill="#dc2626"/>
    </g>
    <g transform="translate(398, 294)">
      <circle r="34" fill="#ffffff" stroke="#64748b" stroke-width="2"/>
      <text y="24" font-family="sans-serif" font-size="10" font-weight="700" fill="#64748b" text-anchor="middle">×0.1</text>
      <line x1="0" y1="0" x2="18" y2="8" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>
      <circle r="4" fill="#dc2626"/>
    </g>

    <text x="320" y="362" font-family="monospace" font-size="11" fill="#475569" text-anchor="middle">DN15 • Qn 1.5 m³/h • CLASS B</text>
  </g>

  <!-- Camera timestamp overlay -->
  <rect x="16" y="392" width="320" height="32" rx="6" fill="rgba(15,23,42,0.78)"/>
  <text x="28" y="413" font-family="monospace" font-size="13" fill="#38bdf8">${periodLabel} • ${houseBlock} • ${padded} m³</text>
  ${blurred ? '<rect x="444" y="16" width="180" height="30" rx="6" fill="rgba(220,38,38,0.85)"/><text x="534" y="36" font-family="sans-serif" font-size="12" font-weight="700" fill="#ffffff" text-anchor="middle">FOTO KURANG FOKUS</text>' : ''}
</svg>`;

  fs.writeFileSync(filePath, svg, 'utf8');
  return `/uploads/${filename}`;
}
