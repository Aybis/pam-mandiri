import React, { useMemo, useState } from 'react';
import { formatCurrency } from '../../shared/billing.js';

/**
 * Interactive 4-Column Color-Coded Sankey Cost Flow Diagram on Clean White Canvas
 * Designed for high contrast and easy readability by parents/seniors.
 */
export default function SankeyCostChart({ sankey }) {
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [hoveredLinkKey, setHoveredLinkKey] = useState(null);

  const layout = useMemo(() => {
    if (!sankey || !sankey.nodes || sankey.nodes.length === 0) {
      return null;
    }

    const width = 980;
    const height = 450;
    const padX = 20;
    const padTop = 48;
    const padBottom = 26;
    const nodeWidth = 16;
    const nodeGap = 16;
    const numCols = 4;

    const usableW = width - padX * 2 - nodeWidth;
    const colXs = Array.from({ length: numCols }, (_, c) =>
      Math.round(padX + (usableW / (numCols - 1)) * c),
    );
    const usableH = height - padTop - padBottom;

    const columns = Array.from({ length: numCols }, () => []);
    for (const n of sankey.nodes) {
      if (n.value > 0 && n.column >= 0 && n.column < numCols) {
        columns[n.column].push({ ...n });
      }
    }

    columns.forEach((col, idx) => {
      col.sort((a, b) => {
        if (idx === 0 && a.id.startsWith('period:') && b.id.startsWith('period:')) {
          return a.id.localeCompare(b.id);
        }
        return b.value - a.value;
      });
    });

    let scale = Infinity;
    for (const col of columns) {
      if (!col.length) continue;
      const totalVal = col.reduce((s, n) => s + n.value, 0);
      const avail = Math.max(80, usableH - nodeGap * Math.max(0, col.length - 1));
      if (totalVal > 0) {
        scale = Math.min(scale, avail / totalVal);
      }
    }
    if (!Number.isFinite(scale) || scale <= 0) scale = 0.001;

    const positionedNodes = new Map();
    columns.forEach((col, colIdx) => {
      const heights = col.map((n) => Math.max(12, n.value * scale));
      const totalColH =
        heights.reduce((s, h) => s + h, 0) + nodeGap * Math.max(0, col.length - 1);
      let y = padTop + Math.max(0, (usableH - totalColH) / 2);

      col.forEach((n, i) => {
        const h = heights[i];
        const positioned = {
          ...n,
          x: colXs[colIdx],
          y,
          w: nodeWidth,
          h,
          outOffset: 0,
          inOffset: 0,
        };
        positionedNodes.set(n.id, positioned);
        y += h + nodeGap;
      });
    });

    const validLinks = sankey.links
      .filter((l) => l.value > 0 && positionedNodes.has(l.source) && positionedNodes.has(l.target))
      .map((l) => ({
        ...l,
        key: `${l.source}-->${l.target}`,
        srcNode: positionedNodes.get(l.source),
        tgtNode: positionedNodes.get(l.target),
      }));

    validLinks.sort((a, b) => {
      if (a.srcNode.column !== b.srcNode.column) return a.srcNode.column - b.srcNode.column;
      if (a.srcNode.y !== b.srcNode.y) return a.srcNode.y - b.srcNode.y;
      return a.tgtNode.y - b.tgtNode.y;
    });

    const outSum = new Map();
    const inSum = new Map();
    for (const l of validLinks) {
      outSum.set(l.source, (outSum.get(l.source) || 0) + l.value);
      inSum.set(l.target, (inSum.get(l.target) || 0) + l.value);
    }

    const renderedLinks = validLinks.map((l) => {
      const sNode = l.srcNode;
      const tNode = l.tgtNode;

      const sTotal = outSum.get(l.source) || l.value;
      const tTotal = inSum.get(l.target) || l.value;

      const sThick = (l.value / sTotal) * sNode.h;
      const tThick = (l.value / tTotal) * tNode.h;

      const sy0 = sNode.y + sNode.outOffset;
      const sy1 = sy0 + sThick;
      sNode.outOffset += sThick;

      const ty0 = tNode.y + tNode.inOffset;
      const ty1 = ty0 + tThick;
      tNode.inOffset += tThick;

      const x0 = sNode.x + sNode.w;
      const x1 = tNode.x;
      const mx = (x0 + x1) / 2;

      const pathD = [
        `M ${x0} ${sy0.toFixed(2)}`,
        `C ${mx} ${sy0.toFixed(2)}, ${mx} ${ty0.toFixed(2)}, ${x1} ${ty0.toFixed(2)}`,
        `L ${x1} ${ty1.toFixed(2)}`,
        `C ${mx} ${ty1.toFixed(2)}, ${mx} ${sy1.toFixed(2)}, ${x0} ${sy1.toFixed(2)}`,
        'Z',
      ].join(' ');

      return {
        ...l,
        pathD,
        gradientId: `sankey-color-${l.key.replace(/[^a-zA-Z0-9]/g, '_')}`,
      };
    });

    return {
      width,
      height,
      colXs,
      nodeWidth,
      nodes: [...positionedNodes.values()],
      links: renderedLinks,
    };
  }, [sankey]);

  if (!layout) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-[#DDDDDD] bg-[#FAFAFA] text-sm text-[#717171]">
        Belum ada data tagihan yang cukup untuk membentuk grafik aliran biaya.
      </div>
    );
  }

  const totalValue = sankey.totalValue || 1;
  const activeNode = hoveredNodeId
    ? layout.nodes.find((n) => n.id === hoveredNodeId)
    : null;
  const activeLink = hoveredLinkKey
    ? layout.links.find((l) => l.key === hoveredLinkKey)
    : null;

  const isLinkHighlighted = (link) => {
    if (hoveredLinkKey) return link.key === hoveredLinkKey;
    if (hoveredNodeId) return link.source === hoveredNodeId || link.target === hoveredNodeId;
    return false;
  };

  const isAnyHovered = Boolean(hoveredNodeId || hoveredLinkKey);

  return (
    <div className="w-full space-y-4">
      {/* Live Friendly Inspector Bar */}
      <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] px-4 py-3 text-sm">
        {activeLink ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: activeLink.srcNode.color }}
            />
            <span className="font-semibold text-[#111111]">{activeLink.srcNode.label}</span>
            <span className="text-[#9E9E9E]">→</span>
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: activeLink.tgtNode.color }}
            />
            <span className="font-semibold text-[#111111]">{activeLink.tgtNode.label}</span>
            <span className="font-mono-num ml-1 rounded-full bg-[#111111] px-3 py-0.5 text-xs font-bold text-white">
              {formatCurrency(activeLink.value)}
            </span>
            {activeLink.m3 > 0 && (
              <span className="font-mono-num rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                {activeLink.m3} m³
              </span>
            )}
            <span className="font-mono-num text-xs text-[#666666]">
              ({((activeLink.value / totalValue) * 100).toFixed(1)}%)
            </span>
          </div>
        ) : activeNode ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: activeNode.color }}
            />
            <span className="font-semibold text-[#111111]">{activeNode.label}</span>
            <span className="font-mono-num ml-1 rounded-full bg-[#111111] px-3 py-0.5 text-xs font-bold text-white">
              {formatCurrency(activeNode.value)}
            </span>
            {activeNode.m3 > 0 && (
              <span className="font-mono-num rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
                {activeNode.m3} m³
              </span>
            )}
            <span className="font-mono-num text-xs text-[#666666]">
              ({((activeNode.value / totalValue) * 100).toFixed(1)}% dari total)
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between w-full gap-2 text-[#555555]">
            <span className="text-xs sm:text-sm">
              Sentuh atau arahkan kursor pada batang warna untuk melihat rincian biaya.
            </span>
            <span className="font-mono-num text-xs sm:text-sm text-[#111111]">
              Total: <strong>{formatCurrency(sankey.totalValue)}</strong> ·{' '}
              <strong className="text-sky-700">{sankey.totalM3} m³</strong>
            </span>
          </div>
        )}
      </div>

      {/* Crisp White SVG Canvas with Color Ribbons */}
      <div className="overflow-x-auto rounded-2xl border border-[#EBEBEB] bg-white p-3">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="w-full min-w-[760px] h-auto select-none"
        >
          <defs>
            {layout.links.map((link) => (
              <linearGradient
                key={link.gradientId}
                id={link.gradientId}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor={link.srcNode.color} />
                <stop offset="100%" stopColor={link.tgtNode.color} />
              </linearGradient>
            ))}
          </defs>

          {/* Column Headers */}
          {(sankey.columns || []).map((colTitle, idx) => {
            const x = layout.colXs[idx];
            const anchor = idx === 0 ? 'start' : idx === 3 ? 'end' : 'middle';
            const textX = idx === 0 ? x : idx === 3 ? x + layout.nodeWidth : x + layout.nodeWidth / 2;
            return (
              <text
                key={colTitle}
                x={textX}
                y={24}
                textAnchor={anchor}
                className="fill-[#555555] text-[11.5px] font-bold uppercase tracking-[0.06em]"
              >
                {colTitle}
              </text>
            );
          })}

          {/* Flow Ribbons */}
          <g>
            {layout.links.map((link) => {
              const highlighted = isLinkHighlighted(link);
              const opacity = !isAnyHovered ? 0.25 : highlighted ? 0.72 : 0.06;
              return (
                <path
                  key={link.key}
                  d={link.pathD}
                  fill={`url(#${link.gradientId})`}
                  fillOpacity={opacity}
                  onMouseEnter={() => setHoveredLinkKey(link.key)}
                  onMouseLeave={() => setHoveredLinkKey(null)}
                  className="cursor-pointer transition-opacity duration-150"
                />
              );
            })}
          </g>

          {/* Nodes + High-Contrast Labels */}
          <g>
            {layout.nodes.map((node) => {
              const isNodeActive =
                hoveredNodeId === node.id ||
                (activeLink &&
                  (activeLink.source === node.id || activeLink.target === node.id));
              const dimNode = isAnyHovered && !isNodeActive;

              const labelOnRight = node.column < 2;
              const labelX = labelOnRight ? node.x + node.w + 10 : node.x - 10;
              const anchor = labelOnRight ? 'start' : 'end';
              const midY = node.y + node.h / 2;
              const pct = ((node.value / totalValue) * 100).toFixed(0);

              return (
                <g
                  key={node.id}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  className="cursor-pointer transition-opacity duration-150"
                  opacity={dimNode ? 0.28 : 1}
                >
                  <rect
                    x={node.x}
                    y={node.y}
                    width={node.w}
                    height={node.h}
                    rx="4"
                    fill={node.color}
                    stroke={isNodeActive ? '#111111' : 'rgba(255,255,255,0.8)'}
                    strokeWidth={isNodeActive ? 1.8 : 1}
                  />
                  <text
                    x={labelX}
                    y={node.h >= 24 ? midY - 3 : midY + 4}
                    textAnchor={anchor}
                    className="fill-[#111111] text-[12px] font-bold"
                    style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
                  >
                    {node.label}
                  </text>
                  {node.h >= 24 && (
                    <text
                      x={labelX}
                      y={midY + 13}
                      textAnchor={anchor}
                      className="fill-[#555555] text-[10.5px] font-medium"
                      style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 4 }}
                    >
                      {formatCurrency(node.value)}
                      {node.m3 > 0 ? ` · ${node.m3} m³` : ''} ({pct}%)
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Clear Color Legend for Parents / Seniors */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-[#FAFAFA] border border-[#EBEBEB] px-4 py-3 text-xs text-[#484848]">
        <span className="font-bold text-[#111111]">Keterangan Warna:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-sky-500" />
          Paket Dasar / Air
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-cyan-500" />
          Blok Kelebihan 1
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-amber-500" />
          Blok Tinggi / Menunggu Cek
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-violet-500" />
          Biaya Admin & Tetap
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-emerald-500" />
          Lunas Terbayar
        </span>
      </div>
    </div>
  );
}
