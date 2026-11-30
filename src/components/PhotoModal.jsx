import React, { useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCw, ExternalLink } from 'lucide-react';
import { formatCurrency } from '../../shared/billing.js';

export default function PhotoModal({ reading, onClose }) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  if (!reading) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-3xl border border-[#DDDDDD] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.22)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBEBEB] px-6 py-4">
          <div>
            <h3 className="text-sm font-bold text-[#111111]">
              Bukti Foto Meteran {reading.userName ? `— ${reading.userName}` : ''}
            </h3>
            <p className="text-xs text-[#717171] mt-0.5">
              {reading.periodLabel || reading.period}
              {reading.houseBlock ? ` · ${reading.houseBlock}` : ''}
              {reading.meterNumber ? ` · ${reading.meterNumber}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
              className="rounded-full border border-[#DDDDDD] p-2 text-[#222222] hover:bg-[#F7F7F7] transition cursor-pointer"
              title="Perkecil"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-num min-w-[44px] text-center text-xs text-[#717171]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
              className="rounded-full border border-[#DDDDDD] p-2 text-[#222222] hover:bg-[#F7F7F7] transition cursor-pointer"
              title="Perbesar"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="rounded-full border border-[#DDDDDD] p-2 text-[#222222] hover:bg-[#F7F7F7] transition cursor-pointer"
              title="Putar 90°"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            {reading.photoUrl && (
              <a
                href={reading.photoUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-[#DDDDDD] p-2 text-[#222222] hover:bg-[#F7F7F7] transition"
                title="Buka tab baru"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="ml-1 rounded-full bg-[#111111] p-2 text-white hover:bg-[#2E2E2E] transition cursor-pointer"
              title="Tutup"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex max-h-[64vh] min-h-[300px] items-center justify-center overflow-auto bg-[#F7F7F7] p-5">
          {reading.photoUrl ? (
            <img
              src={reading.photoUrl}
              alt="Foto Meteran Air"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: 'transform 160ms ease',
              }}
              className="max-h-[56vh] w-auto rounded-2xl object-contain shadow-sm"
            />
          ) : (
            <p className="text-sm text-[#717171]">Foto bukti tidak tersedia.</p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-[#EBEBEB] bg-white px-6 py-4 text-xs">
          <div>
            <p className="text-[#717171]">Meter Lalu</p>
            <p className="font-mono-num text-sm font-semibold text-[#111111] mt-0.5">
              {reading.previousReading} m³
            </p>
          </div>
          <div>
            <p className="text-[#717171]">Meter Kini</p>
            <p className="font-mono-num text-sm font-semibold text-[#111111] mt-0.5">
              {reading.currentReading} m³
            </p>
          </div>
          <div>
            <p className="text-[#717171]">Pemakaian</p>
            <p className="font-mono-num text-sm font-bold text-[#111111] mt-0.5">
              +{reading.usageM3} m³
            </p>
          </div>
          <div>
            <p className="text-[#717171]">Tagihan</p>
            <p className="font-mono-num text-sm font-bold text-[#111111] mt-0.5">
              {formatCurrency(reading.totalBill)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
