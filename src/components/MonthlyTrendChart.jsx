import React, { useState } from 'react';
import { formatCurrency } from '../../shared/billing.js';

export default function MonthlyTrendChart({ data = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data.length) {
    return (
      <div className="flex h-60 items-center justify-center rounded-2xl border border-dashed border-[#DDDDDD] bg-[#FAFAFA] text-sm text-[#717171]">
        Belum ada data tren bulanan untuk ditampilkan.
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const pad = { top: 26, right: 68, bottom: 42, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxUsage = Math.max(10, ...data.map((d) => Number(d.usageM3 || 0))) * 1.18;
  const maxBill = Math.max(25000, ...data.map((d) => Number(d.totalBill || 0))) * 1.18;

  const slotW = plotW / data.length;
  const barW = Math.min(42, Math.max(18, slotW * 0.42));

  const xCenter = (i) => pad.left + slotW * i + slotW / 2;
  const yUsage = (v) => pad.top + plotH - (v / maxUsage) * plotH;
  const yBill = (v) => pad.top + plotH - (v / maxBill) * plotH;

  const linePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xCenter(i).toFixed(1)} ${yBill(d.totalBill).toFixed(1)}`)
    .join(' ');

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2 font-medium text-[#222222]">
            <span className="h-3 w-3 rounded-sm bg-sky-500" />
            Pemakaian Air (m³)
          </span>
          <span className="inline-flex items-center gap-2 font-medium text-[#222222]">
            <span className="h-3 w-3 rounded-full border-2 border-emerald-600 bg-white" />
            Total Tagihan (Rp)
          </span>
        </div>
        {hovered ? (
          <div className="font-mono-num flex items-center gap-3 rounded-full border border-[#DDDDDD] bg-[#FAFAFA] px-4 py-1.5 text-xs sm:text-sm">
            <span className="font-bold text-[#111111]">{hovered.label}</span>
            <span className="font-semibold text-sky-700">{hovered.usageM3} m³</span>
            <span className="font-bold text-emerald-700">{formatCurrency(hovered.totalBill)}</span>
          </div>
        ) : (
          <span className="text-xs text-[#717171]">Sentuh batang grafik untuk melihat angka bulan</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-auto select-none">
          {/* Grid lines */}
          {gridTicks.map((t, idx) => {
            const y = pad.top + plotH * (1 - t);
            const usageVal = Math.round(maxUsage * t);
            const billVal = Math.round((maxBill * t) / 1000);
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke={t === 0 ? '#D4D4D4' : '#F0F0F0'}
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-sky-700 text-[11px] font-medium"
                >
                  {usageVal} m³
                </text>
                <text
                  x={width - pad.right + 8}
                  y={y + 4}
                  textAnchor="start"
                  className="fill-emerald-700 text-[11px] font-medium"
                >
                  Rp {billVal}rb
                </text>
              </g>
            );
          })}

          {/* Usage Bars */}
          {data.map((d, i) => {
            const cx = xCenter(i);
            const topY = yUsage(d.usageM3);
            const h = Math.max(3, pad.top + plotH - topY);
            const isHovered = hoveredIdx === i;
            return (
              <g
                key={d.period}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <rect
                    x={pad.left + slotW * i + 2}
                    y={pad.top}
                    width={slotW - 4}
                    height={plotH}
                    rx="8"
                    fill="#F8FAFC"
                  />
                )}
                <rect
                  x={cx - barW / 2}
                  y={topY}
                  width={barW}
                  height={h}
                  rx="7"
                  fill={isHovered ? '#0284C7' : '#7DD3FC'}
                  className="transition-colors duration-150"
                />
                <text
                  x={cx}
                  y={height - 12}
                  textAnchor="middle"
                  className={`text-[11.5px] ${
                    isHovered ? 'fill-[#111111] font-bold' : 'fill-[#555555] font-medium'
                  }`}
                >
                  {d.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Bill Line */}
          {data.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#059669"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Bill Dots */}
          {data.map((d, i) => {
            const cx = xCenter(i);
            const cy = yBill(d.totalBill);
            const isHovered = hoveredIdx === i;
            return (
              <circle
                key={`dot-${d.period}`}
                cx={cx}
                cy={cy}
                r={isHovered ? 6 : 4.2}
                fill="#FFFFFF"
                stroke="#059669"
                strokeWidth="2.5"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer transition-all"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}
