import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Upload,
  CheckCircle2,
  Clock,
  XCircle,
  Eye,
  BarChart3,
  Receipt,
  Info,
  AlertTriangle,
  FileImage,
  Minus,
  Plus,
  Send,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import {
  calculateBill,
  formatCurrency,
  formatMonthLabel,
  getCurrentPeriod,
} from '../../shared/billing.js';
import AnalyticsPanel from './AnalyticsPanel.jsx';
import PhotoModal from './PhotoModal.jsx';
import MeterCropScanner from './MeterCropScanner.jsx';

export default function WargaDashboard({ user, onNotify }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [readings, setReadings] = useState([]);
  const [tariff, setTariff] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [photoModalReading, setPhotoModalReading] = useState(null);

  // Upload Meter Form State
  const [period, setPeriod] = useState(getCurrentPeriod());
  const [prevInfo, setPrevInfo] = useState({
    previousReading: user.initialMeter || 0,
    previousPeriod: null,
    previousPhotoUrl: '',
    existingReading: null,
  });
  const [currentReadingInput, setCurrentReadingInput] = useState('');
  const [wargaNotes, setWargaNotes] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [confirmedDigits, setConfirmedDigits] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  async function loadBaseData() {
    setLoading(true);
    try {
      const [readingsRes, tariffRes] = await Promise.all([
        apiRequest('/api/readings'),
        apiRequest('/api/tariff'),
      ]);
      setReadings(readingsRes.readings || []);
      setTariff(tariffRes.active || null);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBaseData();
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    async function loadPrev() {
      try {
        const res = await apiRequest(`/api/readings/previous?period=${encodeURIComponent(period)}`);
        if (!cancelled) {
          setPrevInfo(res);
          setConfirmedDigits(false);
          if (res.existingReading) {
            setCurrentReadingInput(String(res.existingReading.currentReading));
            setWargaNotes(res.existingReading.wargaNotes || '');
          } else {
            setCurrentReadingInput('');
            setWargaNotes('');
          }
        }
      } catch (err) {
        if (!cancelled) onNotify?.(err.message, 'error');
      }
    }
    loadPrev();
    return () => {
      cancelled = true;
    };
  }, [period, refreshKey]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const liveCalc = useMemo(() => {
    if (currentReadingInput === '' || !tariff) return null;
    return calculateBill(Number(currentReadingInput), prevInfo.previousReading, tariff);
  }, [currentReadingInput, prevInfo.previousReading, tariff]);

  const isExtremeJump = Boolean(liveCalc?.valid && liveCalc.usageM3 > 85);

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setConfirmedDigits(false);
  }

  function stepReading(delta) {
    const base =
      currentReadingInput === '' ? Number(prevInfo.previousReading || 0) : Number(currentReadingInput);
    const next = Math.max(Number(prevInfo.previousReading || 0), Math.round(base + delta));
    setCurrentReadingInput(String(next));
    setConfirmedDigits(false);
  }

  async function submitReading(overwrite = false) {
    if (!liveCalc || !liveCalc.valid) {
      onNotify?.(liveCalc?.error || 'Masukkan angka meteran yang valid.', 'error');
      return;
    }
    if (!photoFile && !prevInfo.existingReading?.photoUrl) {
      onNotify?.('Mohon unggah foto meteran air terlebih dahulu.', 'error');
      return;
    }
    if (!confirmedDigits) {
      onNotify?.('Mohon sentuh kotak konfirmasi angka hitam sebelum mengirim.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('period', period);
      formData.append('currentReading', String(Number(currentReadingInput)));
      formData.append('wargaNotes', wargaNotes);
      formData.append('overwrite', overwrite ? 'true' : 'false');
      if (photoFile) {
        formData.append('photo', photoFile);
      } else if (prevInfo.existingReading?.photoUrl) {
        formData.append('photoUrl', prevInfo.existingReading.photoUrl);
      }

      await apiRequest('/api/readings', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      setConfirmOverwrite(false);
      setPhotoFile(null);
      setConfirmedDigits(false);
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
        setPhotoPreviewUrl('');
      }
      setRefreshKey((k) => k + 1);
      setActiveTab('overview');
      onNotify?.(
        `Berhasil! Catatan ${formatMonthLabel(period)} sudah dikirim ke Pak RT untuk dicek.`,
        'success',
      );
    } catch (err) {
      if (err.code === 'ALREADY_EXISTS') {
        setConfirmOverwrite(true);
      } else {
        onNotify?.(err.message, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const latestReading = readings[0] || null;
  const latestRejected = readings.find((r) => r.status === 'rejected');
  const existingApproved = prevInfo.existingReading?.status === 'approved';
  const activePhotoSrc = photoPreviewUrl || prevInfo.existingReading?.photoUrl || '';

  return (
    <div className="space-y-8">
      {/* Friendly Senior-First Welcome & Quick Action Banner */}
      <div className="rounded-3xl border border-[#EBEBEB] bg-[#FAFAFA] p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-sky-700">
            Rumah {user.houseBlock || 'Warga'} · No. Meter {user.meterNumber || '-'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
            Halo, {user.fullName}
          </h1>
          <p className="text-sm sm:text-base text-[#555555] mt-1">
            {latestReading
              ? `Catatan terakhir ${latestReading.periodLabel}: ${latestReading.usageM3} m³ (${formatCurrency(
                  latestReading.totalBill,
                )}).`
              : 'Belum ada pencatatan meteran. Yuk mulai foto meteran bulan ini.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('upload')}
          className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#111111] hover:bg-[#2E2E2E] px-6 py-4 text-base font-bold text-white shadow-[0_6px_20px_rgba(0,0,0,0.12)] transition cursor-pointer shrink-0"
        >
          <Camera className="h-5 w-5" />
          Foto & Catat Meteran Bulan Ini
        </button>
      </div>

      {/* Clear Red Alert if RT Rejected a Photo */}
      {latestRejected && activeTab === 'overview' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-bold text-rose-900">
                Foto Bulan {latestRejected.periodLabel} Perlu Diulang
              </p>
              <p className="text-sm text-rose-800 mt-0.5">
                Pesan Pak RT: &ldquo;{latestRejected.rtNotes || 'Mohon foto ulang angka meteran agar terlihat jelas.'}&rdquo;
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPeriod(latestRejected.period);
              setActiveTab('upload');
            }}
            className="rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-3 text-sm font-bold text-white transition cursor-pointer"
          >
            Foto Ulang Sekarang
          </button>
        </div>
      )}

      {/* Large, Easy-to-Tap Navigation Tabs */}
      <div className="flex flex-wrap gap-2 sm:gap-3 border-b border-[#EBEBEB] pb-3">
        {[
          { id: 'overview', label: 'Ringkasan & Grafik Air', icon: BarChart3 },
          { id: 'upload', label: 'Kirim Foto Meteran', icon: Camera },
          { id: 'tariff', label: 'Daftar Harga per m³', icon: Info },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm sm:text-base font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[#111111] text-white'
                  : 'border border-[#DDDDDD] bg-white text-[#333333] hover:border-[#111111]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ANALYTICS & HISTORY */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          <AnalyticsPanel canSelectResident={false} refreshKey={refreshKey} />

          {/* History Table with Color Status Legend */}
          <div className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBEBEB] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#111111] flex items-center gap-2">
                  <Receipt className="h-5 w-5" />
                  Riwayat Tagihan Air Anda
                </h3>
                <p className="text-sm text-[#666666] mt-0.5">
                  Perbandingan angka meteran setiap bulan dan status pengecekan Pak RT.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                  ● Disetujui / Lunas
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                  ● Menunggu Cek RT
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800">
                  ● Perlu Foto Ulang
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAFAFA] text-xs uppercase tracking-wider text-[#666666] border-b border-[#EBEBEB]">
                  <tr>
                    <th className="px-6 py-3.5 font-semibold">Bulan</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Meter Lalu</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Meter Kini</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Pemakaian</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Tagihan</th>
                    <th className="px-4 py-3.5 font-semibold">Status Cek RT</th>
                    <th className="px-4 py-3.5 font-semibold">Pembayaran</th>
                    <th className="px-6 py-3.5 text-right font-semibold">Foto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-[#717171]">
                        Memuat riwayat...
                      </td>
                    </tr>
                  ) : readings.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-[#717171]">
                        Belum ada pencatatan meteran.
                      </td>
                    </tr>
                  ) : (
                    readings.map((r) => (
                      <tr key={r.id} className="hover:bg-[#FAFAFA] transition">
                        <td className="px-6 py-4 font-semibold text-[#111111] whitespace-nowrap">
                          <div>{r.periodLabel}</div>
                          {r.rtNotes && (
                            <p className="text-xs font-normal text-[#666666] max-w-[240px] truncate mt-0.5">
                              RT: {r.rtNotes}
                            </p>
                          )}
                        </td>
                        <td className="font-mono-num px-4 py-4 text-right text-[#666666]">
                          {r.previousReading}
                        </td>
                        <td className="font-mono-num px-4 py-4 text-right font-semibold text-[#111111]">
                          {r.currentReading}
                        </td>
                        <td className="font-mono-num px-4 py-4 text-right font-bold text-sky-700">
                          +{r.usageM3} m³
                        </td>
                        <td className="font-mono-num px-4 py-4 text-right font-bold text-[#111111]">
                          {formatCurrency(r.totalBill)}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-4 py-4">
                          {r.status === 'rejected' ? (
                            <span className="text-[#9E9E9E]">—</span>
                          ) : r.paymentStatus === 'paid' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                              ✓ Lunas
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                              Belum Bayar
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap space-x-2">
                          {r.photoUrl && (
                            <button
                              type="button"
                              onClick={() => setPhotoModalReading(r)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#CCCCCC] bg-white hover:border-[#111111] px-3.5 py-1.5 text-xs font-semibold text-[#111111] transition cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Lihat Foto
                            </button>
                          )}
                          {r.status === 'rejected' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPeriod(r.period);
                                setActiveTab('upload');
                              }}
                              className="rounded-full bg-rose-600 hover:bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                            >
                              Foto Ulang
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SIMPLE 3-STEP SENIOR-FRIENDLY UPLOAD WORKFLOW */}
      {activeTab === 'upload' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Form Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* Crystal-Clear Red vs Black PDAM Visual Guide */}
            <div className="rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#111111]">
                    Cara Membaca Angka Meteran PDAM
                  </p>
                  <p className="text-sm text-[#555555] mt-1">
                    Catat <strong>HANYA angka HITAM</strong>. Angka berwarna{' '}
                    <strong className="text-rose-600">MERAH</strong> di sebelah kanan tidak perlu ditulis.
                  </p>
                </div>
                {/* Real Black vs Red PDAM Digit Illustration */}
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#DDDDDD] bg-white px-4 py-3">
                  <div className="flex items-center gap-1">
                    {['0', '1', '2', '8'].map((d, i) => (
                      <span
                        key={i}
                        className="font-mono-num flex h-9 w-7 items-center justify-center rounded-md bg-[#111111] text-base font-bold text-white"
                      >
                        {d}
                      </span>
                    ))}
                    <span className="px-0.5 text-base font-bold text-[#717171]">,</span>
                    {['4', '5'].map((d, i) => (
                      <span
                        key={i}
                        className="font-mono-num flex h-9 w-7 items-center justify-center rounded-md bg-rose-600 text-base font-bold text-white opacity-90"
                        title="Angka merah diabaikan"
                      >
                        {d}
                      </span>
                    ))}
                    <span className="ml-1 text-xs font-bold text-[#111111]">m³</span>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] font-semibold">
                    <span className="text-[#111111]">✓ Hitam = Dicatat</span>
                    <span className="text-rose-600">✕ Merah = Abaikan</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-[#EBEBEB] bg-white p-6 space-y-7">
              {/* Period + Previous Month Comparison */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#EBEBEB]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#717171]">
                    Angka Bulan Lalu{' '}
                    {prevInfo.previousPeriod ? `(${formatMonthLabel(prevInfo.previousPeriod)})` : '(Awal)'}
                  </p>
                  <p className="font-mono-num mt-1 text-3xl font-bold text-[#111111]">
                    {prevInfo.previousReading}{' '}
                    <span className="text-base font-medium text-[#717171]">m³</span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {prevInfo.previousPhotoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoModalReading({
                          photoUrl: prevInfo.previousPhotoUrl,
                          periodLabel: formatMonthLabel(prevInfo.previousPeriod),
                          previousReading: '-',
                          currentReading: prevInfo.previousReading,
                          usageM3: '-',
                          totalBill: 0,
                          userName: user.fullName,
                          houseBlock: user.houseBlock,
                          meterNumber: user.meterNumber,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#CCCCCC] bg-white hover:border-[#111111] px-4 py-2.5 text-xs font-semibold text-[#111111] cursor-pointer"
                    >
                      <FileImage className="h-4 w-4" />
                      Foto Lalu
                    </button>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#666666] mb-1">
                      Untuk Bulan
                    </label>
                    <input
                      type="month"
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                      className="rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2 text-sm font-semibold text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {existingApproved && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
                  ✓ Pencatatan untuk <strong>{formatMonthLabel(period)}</strong> sudah disetujui oleh Pak RT. Pilih bulan lain jika ingin mencatat bulan baru.
                </div>
              )}

              {/* LANGKAH 1: FOTO METERAN */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111111] text-xs font-bold text-white">
                      1
                    </span>
                    <h3 className="text-base font-bold text-[#111111]">Ambil / Pilih Foto Meteran</h3>
                  </div>
                  {activePhotoSrc && !existingApproved && (
                    <label className="rounded-full border border-[#CCCCCC] bg-white hover:border-[#111111] px-3.5 py-1.5 text-xs font-semibold text-[#111111] cursor-pointer">
                      Ganti Foto
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {!activePhotoSrc ? (
                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#B0B0B0] hover:border-[#111111] bg-[#FAFAFA] hover:bg-[#F3F3F3] p-8 text-center cursor-pointer transition">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={existingApproved}
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#111111] text-white">
                      <Upload className="h-6 w-6" />
                    </div>
                    <p className="mt-4 text-base font-bold text-[#111111]">
                      Sentuh di Sini untuk Foto / Pilih Gambar Meteran
                    </p>
                    <p className="mt-1 text-sm text-[#666666]">
                      Arahkan kamera tegak lurus di atas meteran agar angka hitam terlihat jelas.
                    </p>
                  </label>
                ) : (
                  <MeterCropScanner
                    imageUrl={activePhotoSrc}
                    previousReading={prevInfo.previousReading}
                    onSelectReading={(val) => setCurrentReadingInput(String(val))}
                  />
                )}
              </div>

              {/* LANGKAH 2: TULIS ANGKA HITAM (WITH -1 / +1 BUTTONS) */}
              <div className="space-y-3 pt-2 border-t border-[#EBEBEB]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111111] text-xs font-bold text-white">
                    2
                  </span>
                  <h3 className="text-base font-bold text-[#111111]">
                    Tulis Angka Hitam pada Meteran (m³)
                  </h3>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={existingApproved}
                    onClick={() => stepReading(-1)}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#CCCCCC] bg-white hover:border-[#111111] hover:bg-[#F7F7F7] text-[#111111] disabled:opacity-40 cursor-pointer"
                    title="Kurangi 1"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <input
                    type="number"
                    step="1"
                    min={prevInfo.previousReading}
                    disabled={existingApproved}
                    value={currentReadingInput}
                    onChange={(e) => {
                      setCurrentReadingInput(e.target.value);
                      setConfirmedDigits(false);
                    }}
                    placeholder={`Minimal ${prevInfo.previousReading}`}
                    className="font-mono-num w-full h-14 rounded-2xl border-2 border-[#B0B0B0] bg-white px-4 text-center text-2xl font-bold text-[#111111] placeholder-[#B0B0B0] focus:border-[#111111] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={existingApproved}
                    onClick={() => stepReading(1)}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#CCCCCC] bg-white hover:border-[#111111] hover:bg-[#F7F7F7] text-[#111111] disabled:opacity-40 cursor-pointer"
                    title="Tambah 1"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#555555] mb-1.5">
                    Pesan Tambahan untuk Pak RT (boleh dikosongkan)
                  </label>
                  <input
                    type="text"
                    disabled={existingApproved}
                    value={wargaNotes}
                    onChange={(e) => setWargaNotes(e.target.value)}
                    placeholder="Contoh: foto diambil pagi hari"
                    className="w-full rounded-2xl border border-[#DDDDDD] bg-white px-4 py-3 text-sm text-[#111111] placeholder-[#9E9E9E] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                {isExtremeJump && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                    <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Pemakaian terbaca <strong>+{liveCalc.usageM3} m³</strong> (cukup tinggi). Pastikan <strong>angka merah</strong> di sebelah kanan tidak ikut tertulis.
                    </span>
                  </div>
                )}
              </div>

              {/* LANGKAH 3: KONFIRMASI & KIRIM */}
              <div className="space-y-4 pt-2 border-t border-[#EBEBEB]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111111] text-xs font-bold text-white">
                    3
                  </span>
                  <h3 className="text-base font-bold text-[#111111]">Pastikan Benar & Kirim</h3>
                </div>

                <label
                  className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-sm cursor-pointer transition ${
                    confirmedDigits
                      ? 'border-emerald-500 bg-emerald-50/70 text-[#111111]'
                      : 'border-[#DDDDDD] bg-[#FAFAFA] text-[#333333] hover:border-[#111111]'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={existingApproved}
                    checked={confirmedDigits}
                    onChange={(e) => setConfirmedDigits(e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded accent-emerald-600 shrink-0"
                  />
                  <span className="leading-relaxed">
                    Saya sudah memeriksa bahwa angka{' '}
                    <strong className="font-mono-num text-base">{currentReadingInput || '...'} m³</strong> sama persis dengan <strong>angka HITAM</strong> di foto meteran.
                  </span>
                </label>

                <button
                  type="button"
                  disabled={existingApproved || submitting || !liveCalc?.valid || !confirmedDigits}
                  onClick={() => submitReading(Boolean(prevInfo.existingReading))}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#111111] hover:bg-[#2E2E2E] disabled:opacity-35 disabled:cursor-not-allowed px-6 py-4 text-base font-bold text-white shadow-[0_6px_20px_rgba(0,0,0,0.12)] transition cursor-pointer"
                >
                  <Send className="h-5 w-5" />
                  {submitting
                    ? 'Sedang Mengirim...'
                    : prevInfo.existingReading
                      ? `Perbarui Catatan ${formatMonthLabel(period)}`
                      : `Kirim Tagihan ${formatMonthLabel(period)} ke Pak RT`}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Sticky Receipt Summary Card */}
          <div className="lg:col-span-5 lg:sticky lg:top-28 rounded-3xl border border-[#DDDDDD] bg-white p-6 shadow-[0_6px_24px_rgba(0,0,0,0.06)] space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#717171]">
                Perkiraan Tagihan Anda
              </p>
              <h3 className="mt-1 text-xl font-bold text-[#111111]">
                {formatMonthLabel(period)}
              </h3>
            </div>

            {!liveCalc ? (
              <div className="rounded-2xl border border-dashed border-[#CCCCCC] bg-[#FAFAFA] p-6 text-center text-sm text-[#666666]">
                Tulis angka meteran di Langkah 2 untuk langsung melihat jumlah pemakaian dan tagihan bulan ini.
              </div>
            ) : !liveCalc.valid ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
                {liveCalc.error}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
                    <p className="text-xs font-medium text-sky-900">Pemakaian Bulan Ini</p>
                    <p className="font-mono-num mt-1 text-2xl font-bold text-sky-950">
                      {liveCalc.usageM3} m³
                    </p>
                    <p className="font-mono-num text-xs text-sky-700 mt-0.5">
                      {liveCalc.currentReading} − {liveCalc.previousReading}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#111111] p-4 text-white">
                    <p className="text-xs text-neutral-300">Total Tagihan</p>
                    <p className="font-mono-num mt-1 text-xl sm:text-2xl font-bold text-white">
                      {formatCurrency(liveCalc.totalBill)}
                    </p>
                    <p className="font-mono-num text-xs text-emerald-300 mt-0.5">
                      ≈ {formatCurrency(liveCalc.effectiveRatePerM3)}/m³
                    </p>
                  </div>
                </div>

                <div className="space-y-3 border-t border-[#EBEBEB] pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#717171]">
                    Rincian Perhitungan
                  </p>
                  {liveCalc.breakdown.map((item) => (
                    <div key={item.key} className="flex items-start justify-between gap-2 text-sm">
                      <div className="flex items-start gap-2">
                        <span
                          className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <div>
                          <p className="font-semibold text-[#111111]">{item.label}</p>
                          <p className="text-xs text-[#666666]">{item.detail}</p>
                        </div>
                      </div>
                      <span className="font-mono-num font-bold text-[#111111] whitespace-nowrap">
                        {formatCurrency(item.amount)}
                      </span>
                    </div>
                  ))}
                  <div className="border-t border-[#EBEBEB] pt-3 flex items-center justify-between text-base font-bold text-[#111111]">
                    <span>Total Dibayar</span>
                    <span className="font-mono-num text-emerald-700">
                      {formatCurrency(liveCalc.totalBill)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {tariff && (
              <div className="border-t border-[#EBEBEB] pt-4 text-xs text-[#666666]">
                <p className="font-bold text-[#222222]">{tariff.name}</p>
                <p className="mt-1 leading-relaxed">{tariff.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ACTIVE TARIFF INFO */}
      {activeTab === 'tariff' && tariff && (
        <div className="rounded-3xl border border-[#EBEBEB] bg-white p-6 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#111111]">{tariff.name}</h2>
              <p className="text-sm text-[#666666] mt-0.5">
                Diatur oleh {tariff.updatedByName || 'Ketua RT'}
              </p>
            </div>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-4 py-1.5 text-xs font-bold text-sky-900">
              {tariff.mode === 'base_plus_tiered'
                ? 'Paket Dasar + Blok Progresif'
                : tariff.mode === 'progressive'
                  ? 'Progresif Penuh'
                  : 'Tarif Flat per m³'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {tariff.mode === 'base_plus_tiered' && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5">
                <p className="text-sm text-sky-900">Paket Dasar (0–{tariff.baseQuotaM3} m³)</p>
                <p className="font-mono-num mt-1.5 text-2xl font-bold text-[#111111]">
                  {formatCurrency(tariff.baseCharge)}
                </p>
              </div>
            )}
            {tariff.mode === 'flat' && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5">
                <p className="text-sm text-sky-900">Harga per Kubik</p>
                <p className="font-mono-num mt-1.5 text-2xl font-bold text-[#111111]">
                  {formatCurrency(tariff.flatRatePerM3)} / m³
                </p>
              </div>
            )}
            <div className="rounded-2xl border border-violet-200 bg-violet-50/50 p-5">
              <p className="text-sm text-violet-900">Biaya Admin & Pompa RT</p>
              <p className="font-mono-num mt-1.5 text-2xl font-bold text-[#111111]">
                {formatCurrency(tariff.adminFee)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-5">
              <p className="text-sm text-[#555555]">Pemeliharaan Meteran</p>
              <p className="font-mono-num mt-1.5 text-2xl font-bold text-[#111111]">
                {formatCurrency(tariff.meterMaintenanceFee)}
              </p>
            </div>
          </div>

          {tariff.mode !== 'flat' && (
            <div>
              <h3 className="text-sm font-bold text-[#111111] mb-3">
                Daftar Harga Kelebihan Pemakaian (per m³)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {tariff.tiers.map((tier) => (
                  <div
                    key={tier.id}
                    className="rounded-2xl border border-[#EBEBEB] bg-white p-4 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#111111]">{tier.label}</p>
                      <p className="text-xs text-[#666666] mt-0.5">
                        {tier.upToM3 ? `Sampai ${tier.upToM3} m³` : 'Tanpa batas atas'}
                      </p>
                    </div>
                    <span className="font-mono-num text-base font-bold text-emerald-700 whitespace-nowrap">
                      {formatCurrency(tier.ratePerM3)}/m³
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tariff.notes && (
            <p className="rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-4 text-sm text-[#484848]">
              {tariff.notes}
            </p>
          )}
        </div>
      )}

      {/* Overwrite Confirm Modal */}
      {confirmOverwrite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#DDDDDD] bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-[#111111]">
              Ganti Data Bulan {formatMonthLabel(period)}?
            </h3>
            <p className="mt-2 text-sm text-[#555555] leading-relaxed">
              Catatan meteran bulan ini sudah pernah dikirim. Apakah Anda ingin menggantinya dengan angka{' '}
              <strong className="text-[#111111] font-mono-num">{currentReadingInput} m³</strong>?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmOverwrite(false)}
                className="rounded-full border border-[#CCCCCC] px-5 py-2.5 text-sm font-semibold text-[#222222] hover:bg-[#F7F7F7] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => submitReading(true)}
                className="rounded-full bg-[#111111] hover:bg-[#2E2E2E] px-5 py-2.5 text-sm font-bold text-white cursor-pointer"
              >
                Ya, Ganti Data
              </button>
            </div>
          </div>
        </div>
      )}

      <PhotoModal reading={photoModalReading} onClose={() => setPhotoModalReading(null)} />
    </div>
  );
}

export function StatusBadge({ status }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Disetujui
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-800 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5" />
        Perlu Foto Ulang
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5" />
      Menunggu Cek RT
    </span>
  );
}
