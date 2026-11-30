import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCcw,
  RotateCw,
  ScanLine,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

/**
 * Elder-Friendly Smart Water Meter Crop + Anti-Error OCR Scanner
 */
export default function MeterCropScanner({
  imageUrl,
  previousReading = 0,
  onSelectReading,
}) {
  const containerRef = useRef(null);
  const imgRef = useRef(null);

  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState({ x: 0.22, y: 0.35, w: 0.48, h: 0.22 });
  const [filterRedDigits, setFilterRedDigits] = useState(true);
  const [dragState, setDragState] = useState(null);

  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [croppedPreview, setCroppedPreview] = useState('');
  const [enhancedPreview, setEnhancedPreview] = useState('');

  useEffect(() => {
    setRotation(0);
    setCrop({ x: 0.22, y: 0.35, w: 0.48, h: 0.22 });
    setScanResult(null);
    setCroppedPreview('');
    setEnhancedPreview('');
  }, [imageUrl]);

  function handlePointerDown(e, mode) {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragState({
      mode,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      initialCrop: { ...crop },
    });
  }

  useEffect(() => {
    if (!dragState) return;

    function onMove(e) {
      const dx = (e.clientX - dragState.startX) / dragState.rect.width;
      const dy = (e.clientY - dragState.startY) / dragState.rect.height;
      const c = dragState.initialCrop;

      if (dragState.mode === 'move') {
        setCrop({
          ...c,
          x: clamp(c.x + dx, 0, 1 - c.w),
          y: clamp(c.y + dy, 0, 1 - c.h),
        });
      } else if (dragState.mode === 'se') {
        setCrop({
          ...c,
          w: clamp(c.w + dx, 0.14, 1 - c.x),
          h: clamp(c.h + dy, 0.08, 1 - c.y),
        });
      } else if (dragState.mode === 'nw') {
        const right = c.x + c.w;
        const bottom = c.y + c.h;
        const nx = clamp(c.x + dx, 0, right - 0.14);
        const ny = clamp(c.y + dy, 0, bottom - 0.08);
        setCrop({ x: nx, y: ny, w: right - nx, h: bottom - ny });
      }
    }

    function onUp() {
      setDragState(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragState]);

  function buildPreprocessedCanvases() {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) return null;

    const rad = (rotation * Math.PI) / 180;
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    const rotCanvas = document.createElement('canvas');
    rotCanvas.width = natW;
    rotCanvas.height = natH;
    const rCtx = rotCanvas.getContext('2d');
    rCtx.fillStyle = '#ffffff';
    rCtx.fillRect(0, 0, natW, natH);
    rCtx.translate(natW / 2, natH / 2);
    rCtx.rotate(rad);
    rCtx.drawImage(img, -natW / 2, -natH / 2, natW, natH);

    const sx = Math.round(crop.x * natW);
    const sy = Math.round(crop.y * natH);
    const sw = Math.max(20, Math.round(crop.w * natW));
    const sh = Math.max(16, Math.round(crop.h * natH));

    const targetW = Math.min(900, Math.max(380, sw * 2.5));
    const scale = targetW / sw;
    const targetH = Math.max(80, Math.round(sh * scale));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = targetW;
    cropCanvas.height = targetH;
    const cCtx = cropCanvas.getContext('2d');
    cCtx.imageSmoothingEnabled = true;
    cCtx.imageSmoothingQuality = 'high';
    cCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const rawCropUrl = cropCanvas.toDataURL('image/png');

    const buildVariant = (invert) => {
      const out = document.createElement('canvas');
      out.width = targetW;
      out.height = targetH;
      const ctx = out.getContext('2d');
      ctx.drawImage(cropCanvas, 0, 0);

      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const data = imageData.data;

      const lum = new Float32Array(targetW * targetH);
      let minL = 255;
      let maxL = 0;

      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const isRedWheel =
          filterRedDigits && r > 110 && r - g > 38 && r - b > 38 && r / Math.max(1, g) > 1.35;

        let v = isRedWheel ? (invert ? 25 : 235) : 0.299 * r + 0.587 * g + 0.114 * b;
        if (invert) v = 255 - v;
        lum[p] = v;
        if (v < minL) minL = v;
        if (v > maxL) maxL = v;
      }

      const span = Math.max(1, maxL - minL);
      let sum = 0;
      for (let p = 0; p < lum.length; p++) {
        lum[p] = ((lum[p] - minL) / span) * 255;
        sum += lum[p];
      }
      const mean = sum / lum.length;
      const threshold = mean * 0.94;

      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const val = lum[p] < threshold ? 0 : 255;
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
      }

      ctx.putImageData(imageData, 0, 0);
      return out;
    };

    return {
      rawCropUrl,
      normalUrl: buildVariant(false).toDataURL('image/png'),
      invertedUrl: buildVariant(true).toDataURL('image/png'),
    };
  }

  function evaluateCandidates(rawOutputs) {
    const prev = Number(previousReading) || 0;
    const candidateMap = new Map();

    const addCandidate = (num, baseScore, reason) => {
      if (!Number.isFinite(num) || num < 0) return;
      const key = String(num);
      const delta = num - prev;
      let score = baseScore;
      let note = reason;

      if (prev > 0) {
        if (delta < 0) {
          score -= 60;
          note = 'Lebih kecil dari bulan lalu';
        } else if (delta <= 80) {
          score += 45;
          note = `Wajar (+${delta} m³ dari bulan lalu)`;
        } else if (delta <= 180) {
          score += 20;
          note = `Pemakaian tinggi (+${delta} m³)`;
        } else {
          score -= 30;
          note = `Terlalu tinggi (+${delta} m³ — cek angka merah)`;
        }
      }

      const prevEntry = candidateMap.get(key);
      if (!prevEntry || score > prevEntry.score) {
        candidateMap.set(key, { value: num, score, note, delta });
      }
    };

    for (const item of rawOutputs) {
      const cleaned = (item.text || '').replace(/[^0-9]/g, '');
      if (!cleaned) continue;

      addCandidate(parseInt(cleaned, 10), item.confidence, 'Hasil baca langsung');

      if (cleaned.length >= 5 && prev > 0) {
        addCandidate(parseInt(cleaned.slice(0, -1), 10), item.confidence - 4, 'Tanpa 1 angka merah');
      }
      if (cleaned.length >= 6 && prev > 0) {
        addCandidate(parseInt(cleaned.slice(0, -2), 10), item.confidence - 8, 'Tanpa 2 angka merah');
      }
    }

    return [...candidateMap.values()].sort((a, b) => b.score - a.score).slice(0, 4);
  }

  async function runSmartScan() {
    setScanning(true);
    setScanResult(null);
    try {
      const prepared = buildPreprocessedCanvases();
      if (!prepared) throw new Error('Gambar belum siap dipindai.');
      setCroppedPreview(prepared.rawCropUrl);
      setEnhancedPreview(prepared.invertedUrl);

      const Tesseract = await import('tesseract.js');
      const worker = await Tesseract.createWorker('eng');
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789',
        tessedit_pageseg_mode: '7',
      });

      const [resInverted, resNormal, resRaw] = await Promise.all([
        worker.recognize(prepared.invertedUrl),
        worker.recognize(prepared.normalUrl),
        worker.recognize(prepared.rawCropUrl),
      ]);

      await worker.terminate();

      const candidates = evaluateCandidates([
        { text: resInverted.data.text, confidence: resInverted.data.confidence || 0 },
        { text: resNormal.data.text, confidence: resNormal.data.confidence || 0 },
        { text: resRaw.data.text, confidence: resRaw.data.confidence || 0 },
      ]);

      if (candidates.length === 0) {
        setScanResult({
          status: 'empty',
          message:
            'Angka belum terbaca otomatis. Tidak apa-apa, silakan langsung ketik angkanya di kolom Langkah 2 di bawah.',
          candidates: [],
        });
      } else {
        const best = candidates[0];
        const plausible = best.delta >= 0 && best.delta <= 120;
        setScanResult({
          status: plausible && best.score >= 65 ? 'high' : 'review',
          best,
          candidates,
          message: plausible
            ? `Angka terbaca: ${best.value} m³ (${best.note}). Silakan pastikan cocok dengan foto.`
            : `Angka terbaca: ${best.value} m³, mohon dicek kembali (${best.note}).`,
        });
        onSelectReading?.(best.value);
      }
    } catch {
      setScanResult({
        status: 'error',
        message: 'Pembacaan otomatis belum berhasil. Silakan ketik angka meteran di kolom Langkah 2.',
        candidates: [],
      });
    } finally {
      setScanning(false);
    }
  }

  if (!imageUrl) return null;

  return (
    <div className="space-y-4 rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-4 sm:p-5">
      {/* Header + Easy Rotation Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#111111] flex items-center gap-1.5">
            <ScanLine className="h-4 w-4 text-sky-600" />
            Kotak Bantu Baca Angka Hitam
          </p>
          <p className="text-xs sm:text-sm text-[#555555]">
            Geser kotak putih agar pas membungkus deret <strong>angka HITAM</strong> saja.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRotation((r) => r - 90)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#CCCCCC] bg-white px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F0F0F0] cursor-pointer"
            title="Putar foto ke kiri"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Putar
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => r - 5)}
            className="font-mono-num rounded-xl border border-[#CCCCCC] bg-white px-2.5 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F0F0F0] cursor-pointer"
          >
            -5°
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => r + 5)}
            className="font-mono-num rounded-xl border border-[#CCCCCC] bg-white px-2.5 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F0F0F0] cursor-pointer"
          >
            +5°
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => r + 90)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#CCCCCC] bg-white px-3 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F0F0F0] cursor-pointer"
            title="Putar foto ke kanan"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Photo + Draggable Focus Box */}
      <div
        ref={containerRef}
        className="relative mx-auto overflow-hidden rounded-2xl border border-[#CCCCCC] bg-white select-none touch-none"
        style={{ maxHeight: 350 }}
      >
        <img
          ref={imgRef}
          src={imageUrl}
          alt="Foto Meteran Air"
          crossOrigin="anonymous"
          style={{ transform: `rotate(${rotation}deg)` }}
          className="block w-full max-h-[350px] object-contain pointer-events-none"
        />

        <div
          onPointerDown={(e) => handlePointerDown(e, 'move')}
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.w * 100}%`,
            height: `${crop.h * 100}%`,
            boxShadow: '0 0 0 9999px rgba(17, 17, 17, 0.52)',
          }}
          className="absolute cursor-move rounded-lg border-2 border-white"
        >
          <div className="absolute -top-7 left-0 whitespace-nowrap rounded-md bg-[#111111] px-2.5 py-1 text-[11px] font-bold text-white shadow">
            ANGKA HITAM (m³)
          </div>

          <div
            onPointerDown={(e) => handlePointerDown(e, 'nw')}
            className="absolute -top-2.5 -left-2.5 h-5 w-5 rounded-full border-2 border-[#111111] bg-white cursor-nwse-resize shadow"
          />
          <div
            onPointerDown={(e) => handlePointerDown(e, 'se')}
            className="absolute -bottom-2.5 -right-2.5 h-5 w-5 rounded-full border-2 border-[#111111] bg-white cursor-nwse-resize shadow"
          />
        </div>
      </div>

      {/* Big Friendly Scan Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2.5 text-sm text-[#333333] cursor-pointer">
          <input
            type="checkbox"
            checked={filterRedDigits}
            onChange={(e) => setFilterRedDigits(e.target.checked)}
            className="h-5 w-5 rounded accent-[#111111]"
          />
          Abaikan angka merah secara otomatis
        </label>

        <button
          type="button"
          disabled={scanning}
          onClick={runSmartScan}
          className="inline-flex items-center gap-2 rounded-xl bg-[#111111] hover:bg-[#2E2E2E] disabled:opacity-50 px-5 py-3 text-sm font-semibold text-white transition cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          {scanning ? 'Sedang Membaca Foto...' : 'Bantu Baca Angka dari Foto'}
        </button>
      </div>

      {/* Scan Result */}
      {scanResult && (
        <div
          className={`rounded-2xl border p-4 space-y-3 ${
            scanResult.status === 'high'
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-amber-200 bg-amber-50/70'
          }`}
        >
          {croppedPreview && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-semibold text-[#555555] mb-1">Potongan Area Angka</p>
                <img
                  src={croppedPreview}
                  alt="Potongan Meter"
                  className="h-14 w-full rounded-xl border border-[#DDDDDD] bg-white object-contain p-1"
                />
              </div>
              {enhancedPreview && (
                <div>
                  <p className="text-xs font-semibold text-[#555555] mb-1">Tampilan Kontras Tinggi</p>
                  <img
                    src={enhancedPreview}
                    alt="Kontras OCR"
                    className="h-14 w-full rounded-xl border border-[#DDDDDD] bg-white object-contain p-1"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-start gap-2.5 text-sm">
            {scanResult.status === 'high' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            )}
            <p className="font-medium text-[#111111] leading-relaxed">{scanResult.message}</p>
          </div>

          {scanResult.candidates?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#555555]">Sentuh angka yang sesuai:</span>
              {scanResult.candidates.map((cand) => (
                <button
                  key={cand.value}
                  type="button"
                  onClick={() => onSelectReading?.(cand.value)}
                  className="font-mono-num rounded-full border border-[#111111] bg-white hover:bg-[#111111] hover:text-white px-4 py-1.5 text-sm font-bold text-[#111111] transition cursor-pointer"
                >
                  {cand.value} m³
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
