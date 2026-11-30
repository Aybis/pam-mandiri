import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Search,
  Users,
  Sliders,
  ClipboardCheck,
  Eye,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  RotateCw,
  X,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { calculateBill, formatCurrency } from '../../shared/billing.js';
import AnalyticsPanel from './AnalyticsPanel.jsx';
import TariffSettingsPanel from './TariffSettingsPanel.jsx';
import PhotoModal from './PhotoModal.jsx';
import { StatusBadge } from './WargaDashboard.jsx';

export default function RtDashboard({ user, onNotify }) {
  const [activeTab, setActiveTab] = useState('verify');
  const [readings, setReadings] = useState([]);
  const [residents, setResidents] = useState([]);
  const [activeTariff, setActiveTariff] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [statusFilter, setStatusFilter] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedResidentId, setSelectedResidentId] = useState('all');
  const [residentSearch, setResidentSearch] = useState('');

  const [inspecting, setInspecting] = useState(null);
  const [correctedInput, setCorrectedInput] = useState('');
  const [rtNotesInput, setRtNotesInput] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoRot, setPhotoRot] = useState(0);

  const [photoModalReading, setPhotoModalReading] = useState(null);

  async function loadData() {
    setLoading(true);
    try {
      const [readingsRes, residentsRes, tariffRes] = await Promise.all([
        apiRequest('/api/readings'),
        apiRequest('/api/residents'),
        apiRequest('/api/tariff'),
      ]);
      setReadings(readingsRes.readings || []);
      setResidents(residentsRes.residents || []);
      setActiveTariff(tariffRes.active || null);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  const residentAvgMap = useMemo(() => {
    const map = new Map();
    for (const r of residents) {
      map.set(r.id, r.avgUsageM3 || 0);
    }
    return map;
  }, [residents]);

  const counts = useMemo(
    () => ({
      all: readings.length,
      pending: readings.filter((r) => r.status === 'pending').length,
      approved: readings.filter((r) => r.status === 'approved').length,
      rejected: readings.filter((r) => r.status === 'rejected').length,
    }),
    [readings],
  );

  const filteredReadings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return readings.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.userName || ''} ${r.houseBlock || ''} ${r.meterNumber || ''} ${r.periodLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [readings, statusFilter, searchQuery]);

  const filteredResidents = useMemo(() => {
    const q = residentSearch.trim().toLowerCase();
    if (!q) return residents;
    return residents.filter((r) =>
      `${r.fullName} ${r.houseBlock} ${r.meterNumber} ${r.username}`.toLowerCase().includes(q),
    );
  }, [residents, residentSearch]);

  const selectedResidentReadings = useMemo(() => {
    if (selectedResidentId === 'all') return readings.slice(0, 20);
    return readings.filter((r) => String(r.userId) === String(selectedResidentId));
  }, [readings, selectedResidentId]);

  function openInspector(reading) {
    setInspecting(reading);
    setCorrectedInput(String(reading.currentReading));
    setRtNotesInput(reading.rtNotes || '');
    setPhotoZoom(1);
    setPhotoRot(0);
  }

  const inspectedCalc = useMemo(() => {
    if (!inspecting || !activeTariff) return null;
    const val = Number(correctedInput);
    if (!Number.isFinite(val)) return null;
    return calculateBill(val, inspecting.previousReading, activeTariff);
  }, [inspecting, correctedInput, activeTariff]);

  async function submitVerification(action) {
    if (!inspecting) return;
    if (action === 'reject' && !rtNotesInput.trim()) {
      onNotify?.('Mohon tulis alasan penolakan agar warga tahu apa yang perlu diperbaiki.', 'error');
      return;
    }

    setVerifyLoading(true);
    try {
      const changed =
        correctedInput !== '' && Number(correctedInput) !== Number(inspecting.currentReading);
      await apiRequest(`/api/readings/${inspecting.id}/verify`, {
        method: 'PATCH',
        body: {
          action,
          correctedReading: changed ? Number(correctedInput) : undefined,
          rtNotes: rtNotesInput.trim(),
        },
      });
      setInspecting(null);
      setRefreshKey((k) => k + 1);
      onNotify?.(
        action === 'approve'
          ? `Tagihan ${inspecting.userName} (${inspecting.periodLabel}) sudah disetujui.`
          : `Foto ${inspecting.userName} (${inspecting.periodLabel}) diminta untuk diulang.`,
        'success',
      );
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setVerifyLoading(false);
    }
  }

  async function togglePaymentStatus(reading) {
    const nextStatus = reading.paymentStatus === 'paid' ? 'unpaid' : 'paid';
    try {
      await apiRequest(`/api/readings/${reading.id}/payment`, {
        method: 'PATCH',
        body: { paymentStatus: nextStatus },
      });
      setRefreshKey((k) => k + 1);
      onNotify?.(
        `Status pembayaran ${reading.userName} (${reading.periodLabel}): ${
          nextStatus === 'paid' ? 'LUNAS' : 'BELUM BAYAR'
        }.`,
        'success',
      );
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  }

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="rounded-3xl border border-[#EBEBEB] bg-[#FAFAFA] p-6 sm:p-7 flex flex-wrap items-center justify-between gap-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Dashboard Ketua RT · Cek Foto & Atur Tarif
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
            {user.fullName}
          </h1>
          <p className="text-sm sm:text-base text-[#555555] mt-1">
            Periksa kesesuaian foto meteran warga, pilih warga untuk melihat grafik Sankey, dan atur tarif per kubik.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-center">
            <p className="text-xs font-semibold text-amber-900">Perlu Dicek</p>
            <p className="font-mono-num text-2xl font-bold text-amber-800">{counts.pending}</p>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3 text-center">
            <p className="text-xs font-semibold text-sky-900">Total Warga</p>
            <p className="font-mono-num text-2xl font-bold text-sky-800">{residents.length}</p>
          </div>
        </div>
      </div>

      {/* Large Pill Navigation Tabs */}
      <div className="flex flex-wrap gap-2 sm:gap-3 border-b border-[#EBEBEB] pb-3">
        {[
          { id: 'verify', label: `Cek Foto & Tagihan (${counts.pending})`, icon: ClipboardCheck },
          { id: 'residents', label: 'Semua Warga & Grafik Sankey', icon: Users },
          { id: 'tariff', label: 'Atur Harga per Kubik (m³)', icon: Sliders },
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

      {/* TAB 1: VERIFICATION QUEUE */}
      {activeTab === 'verify' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'pending', label: `Menunggu Cek (${counts.pending})` },
                { id: 'approved', label: `Disetujui (${counts.approved})` },
                { id: 'rejected', label: `Foto Ulang (${counts.rejected})` },
                { id: 'all', label: `Semua (${counts.all})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    statusFilter === pill.id
                      ? 'bg-[#111111] text-white'
                      : 'border border-[#CCCCCC] bg-white text-[#333333] hover:border-[#111111]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[#717171]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama warga, blok, bulan..."
                className="w-full rounded-full border border-[#CCCCCC] bg-white pl-10 pr-4 py-2.5 text-sm text-[#111111] placeholder-[#888888] focus:border-[#111111] focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAFAFA] text-xs uppercase tracking-wider text-[#666666] border-b border-[#EBEBEB]">
                  <tr>
                    <th className="px-6 py-3.5 font-semibold">Warga & Blok</th>
                    <th className="px-4 py-3.5 font-semibold">Bulan</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Meter Lalu → Kini</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Pemakaian</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Tagihan</th>
                    <th className="px-4 py-3.5 font-semibold">Status</th>
                    <th className="px-4 py-3.5 font-semibold">Bayar</th>
                    <th className="px-6 py-3.5 text-right font-semibold">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-[#717171]">
                        Memuat antrean verifikasi...
                      </td>
                    </tr>
                  ) : filteredReadings.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-[#717171]">
                        Tidak ada catatan pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredReadings.map((r) => {
                      const avg = residentAvgMap.get(r.userId) || 0;
                      const isSpike = avg > 0 && r.usageM3 > avg * 1.35;
                      return (
                        <tr key={r.id} className="hover:bg-[#FAFAFA] transition">
                          <td className="px-6 py-4">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedResidentId(String(r.userId));
                                setActiveTab('residents');
                              }}
                              className="text-left group cursor-pointer"
                            >
                              <p className="font-bold text-[#111111] group-hover:underline">
                                {r.userName}
                              </p>
                              <p className="text-xs text-[#666666]">
                                {r.houseBlock} · {r.meterNumber}
                              </p>
                            </button>
                          </td>
                          <td className="px-4 py-4 font-medium text-[#222222] whitespace-nowrap">
                            {r.periodLabel}
                          </td>
                          <td className="font-mono-num px-4 py-4 text-right text-[#666666] whitespace-nowrap">
                            {r.previousReading} → <strong className="text-[#111111]">{r.currentReading}</strong>
                          </td>
                          <td className="px-4 py-4 text-right whitespace-nowrap">
                            <span className="font-mono-num font-bold text-sky-700">
                              +{r.usageM3} m³
                            </span>
                            {isSpike && (
                              <span
                                title={`Rata-rata warga ini ${avg} m³`}
                                className="ml-2 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800"
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Lonjakan
                              </span>
                            )}
                          </td>
                          <td className="font-mono-num px-4 py-4 text-right font-bold text-[#111111] whitespace-nowrap">
                            {formatCurrency(r.totalBill)}
                          </td>
                          <td className="px-4 py-4">
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="px-4 py-4">
                            {r.status === 'approved' ? (
                              <button
                                type="button"
                                onClick={() => togglePaymentStatus(r)}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                                  r.paymentStatus === 'paid'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                }`}
                              >
                                <Wallet className="h-3.5 w-3.5" />
                                {r.paymentStatus === 'paid' ? '✓ Lunas' : 'Tandai Lunas'}
                              </button>
                            ) : (
                              <span className="text-[#9E9E9E]">—</span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openInspector(r)}
                              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                                r.status === 'pending'
                                  ? 'bg-[#111111] hover:bg-[#2E2E2E] text-white'
                                  : 'border border-[#CCCCCC] bg-white hover:border-[#111111] text-[#111111]'
                              }`}
                            >
                              <Eye className="h-4 w-4" />
                              {r.status === 'pending' ? 'Periksa Foto' : 'Detail'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ALL RESIDENTS DIRECTORY + SANKEY ANALYTICS */}
      {activeTab === 'residents' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          {/* Left Directory */}
          <div className="xl:col-span-4 rounded-2xl border border-[#EBEBEB] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111111]">Pilih Warga ({residents.length})</h3>
              {selectedResidentId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedResidentId('all')}
                  className="text-xs font-bold text-sky-700 underline underline-offset-4 cursor-pointer"
                >
                  Lihat Semua
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#717171]" />
              <input
                type="text"
                value={residentSearch}
                onChange={(e) => setResidentSearch(e.target.value)}
                placeholder="Cari nama warga atau blok..."
                className="w-full rounded-full border border-[#CCCCCC] bg-[#FAFAFA] pl-10 pr-4 py-2.5 text-sm text-[#111111] placeholder-[#888888] focus:border-[#111111] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setSelectedResidentId('all')}
              className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer ${
                selectedResidentId === 'all'
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#EBEBEB] bg-[#FAFAFA] hover:border-[#111111] text-[#111111]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Semua Warga (Gabungan)</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    selectedResidentId === 'all'
                      ? 'bg-emerald-500 text-white'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {residents.length} Rumah
                </span>
              </div>
              <p
                className={`text-xs mt-1 ${
                  selectedResidentId === 'all' ? 'text-neutral-300' : 'text-[#666666]'
                }`}
              >
                Grafik pemakaian & Sankey Cost seluruh perumahan.
              </p>
            </button>

            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {filteredResidents.map((res) => {
                const isSelected = String(selectedResidentId) === String(res.id);
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => setSelectedResidentId(String(res.id))}
                    className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-[#111111] bg-sky-50/50 shadow-[0_4px_14px_rgba(0,0,0,0.06)]'
                        : 'border-[#EBEBEB] bg-white hover:border-[#999999]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#111111] truncate">{res.fullName}</p>
                        <p className="text-xs text-[#666666]">
                          {res.houseBlock} · {res.meterNumber}
                        </p>
                      </div>
                      {res.pendingCount > 0 ? (
                        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          {res.pendingCount} Cek
                        </span>
                      ) : res.rejectedCount > 0 ? (
                        <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                          Revisi
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          ✓ OK
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-[#F0F0F0] pt-2 text-xs">
                      <span className="font-mono-num font-bold text-sky-700">
                        {res.latestReading ? `${res.latestReading.usageM3} m³` : '—'}
                      </span>
                      <span className="font-mono-num font-bold text-[#111111]">
                        {res.latestReading ? formatCurrency(res.latestReading.totalBill) : '—'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Analytics & Readings */}
          <div className="xl:col-span-8 space-y-6">
            <AnalyticsPanel
              canSelectResident={true}
              residents={residents}
              selectedUserId={selectedResidentId}
              onSelectUserId={setSelectedResidentId}
              refreshKey={refreshKey}
            />

            <div className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden">
              <div className="border-b border-[#EBEBEB] px-6 py-4">
                <h4 className="text-base font-bold text-[#111111]">
                  {selectedResidentId === 'all'
                    ? 'Pencatatan Terbaru Seluruh Warga'
                    : 'Riwayat Lengkap Warga Terpilih'}
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#FAFAFA] text-xs uppercase text-[#666666] border-b border-[#EBEBEB]">
                    <tr>
                      {selectedResidentId === 'all' && <th className="px-5 py-3 font-semibold">Warga</th>}
                      <th className="px-4 py-3 font-semibold">Bulan</th>
                      <th className="px-4 py-3 text-right font-semibold">Meter</th>
                      <th className="px-4 py-3 text-right font-semibold">Kubik</th>
                      <th className="px-4 py-3 text-right font-semibold">Tagihan</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F0]">
                    {selectedResidentReadings.map((r) => (
                      <tr key={r.id} className="hover:bg-[#FAFAFA]">
                        {selectedResidentId === 'all' && (
                          <td className="px-5 py-3.5 font-semibold text-[#111111]">
                            {r.userName}{' '}
                            <span className="text-[#666666] font-normal">({r.houseBlock})</span>
                          </td>
                        )}
                        <td className="px-4 py-3.5 text-[#222222]">{r.periodLabel}</td>
                        <td className="font-mono-num px-4 py-3.5 text-right text-[#666666]">
                          {r.previousReading} → <strong className="text-[#111111]">{r.currentReading}</strong>
                        </td>
                        <td className="font-mono-num px-4 py-3.5 text-right font-bold text-sky-700">
                          +{r.usageM3} m³
                        </td>
                        <td className="font-mono-num px-4 py-3.5 text-right font-bold text-[#111111]">
                          {formatCurrency(r.totalBill)}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setPhotoModalReading(r)}
                            className="rounded-full border border-[#CCCCCC] bg-white hover:border-[#111111] px-3 py-1 text-xs font-semibold text-[#111111] cursor-pointer"
                          >
                            Foto
                          </button>
                          <button
                            type="button"
                            onClick={() => openInspector(r)}
                            className="rounded-full bg-[#111111] hover:bg-[#2E2E2E] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                          >
                            Cek
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TARIFF SETTINGS */}
      {activeTab === 'tariff' && (
        <TariffSettingsPanel
          onNotify={onNotify}
          onTariffSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {/* SIDE-BY-SIDE VERIFICATION INSPECTOR MODAL */}
      {inspecting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setInspecting(null)}
        >
          <div
            className="w-full max-w-5xl rounded-3xl border border-[#DDDDDD] bg-white shadow-[0_24px_64px_rgba(0,0,0,0.22)] overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EBEBEB] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#111111]">
                  Cek Foto Meteran — {inspecting.userName}
                </h3>
                <p className="text-sm text-[#666666]">
                  {inspecting.houseBlock} · {inspecting.meterNumber} · {inspecting.periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-full border border-[#CCCCCC] p-2.5 text-[#111111] hover:bg-[#F7F7F7] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left: Photo Viewer */}
              <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-[#EBEBEB] bg-[#F7F7F7] p-5 flex flex-col">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-[#111111]">
                    Foto Bukti Meteran Warga
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPhotoZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                      className="rounded-full border border-[#CCCCCC] bg-white p-2 text-[#111111] hover:bg-[#EBEBEB] cursor-pointer"
                    >
                      <ZoomOut className="h-4 w-4" />
                    </button>
                    <span className="font-mono-num text-xs font-semibold text-[#555555] w-12 text-center">
                      {Math.round(photoZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setPhotoZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                      className="rounded-full border border-[#CCCCCC] bg-white p-2 text-[#111111] hover:bg-[#EBEBEB] cursor-pointer"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoRot((r) => (r + 90) % 360)}
                      className="rounded-full border border-[#CCCCCC] bg-white p-2 text-[#111111] hover:bg-[#EBEBEB] cursor-pointer"
                    >
                      <RotateCw className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-[280px] max-h-[420px] overflow-auto rounded-2xl border border-[#EBEBEB] bg-white flex items-center justify-center p-3">
                  {inspecting.photoUrl ? (
                    <img
                      src={inspecting.photoUrl}
                      alt="Foto Meteran"
                      style={{
                        transform: `scale(${photoZoom}) rotate(${photoRot}deg)`,
                        transition: 'transform 150ms ease',
                      }}
                      className="max-h-[380px] w-auto object-contain rounded-xl"
                    />
                  ) : (
                    <p className="text-sm text-[#717171]">Tidak ada foto bukti.</p>
                  )}
                </div>

                {inspecting.wargaNotes && (
                  <div className="mt-3 rounded-xl border border-[#EBEBEB] bg-white px-4 py-3 text-sm text-[#333333]">
                    <span className="font-bold text-[#111111]">Pesan Warga: </span>
                    {inspecting.wargaNotes}
                  </div>
                )}
              </div>

              {/* Right: Calculation & Big Color-Coded Approve/Reject Buttons */}
              <div className="lg:col-span-5 p-6 space-y-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-4">
                    <p className="text-xs font-medium text-[#666666]">Meter Bulan Lalu</p>
                    <p className="font-mono-num text-xl font-bold text-[#111111] mt-1">
                      {inspecting.previousReading} m³
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#111111] bg-white p-4">
                    <label className="block text-xs font-bold text-[#111111]">
                      Meter Kini (Bisa Ubah)
                    </label>
                    <input
                      type="number"
                      step="1"
                      value={correctedInput}
                      onChange={(e) => setCorrectedInput(e.target.value)}
                      className="font-mono-num mt-1 w-full bg-transparent text-xl font-bold text-sky-700 focus:outline-none"
                    />
                  </div>
                </div>

                {inspectedCalc && !inspectedCalc.valid ? (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
                    {inspectedCalc.error}
                  </div>
                ) : inspectedCalc ? (
                  <div className="rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[#555555]">Pemakaian Bulan Ini</span>
                      <span className="font-mono-num text-lg font-bold text-sky-700">
                        +{inspectedCalc.usageM3} m³
                      </span>
                    </div>
                    <div className="border-t border-[#EBEBEB] pt-2.5 space-y-1.5">
                      {inspectedCalc.breakdown.map((b) => (
                        <div key={b.key} className="flex items-center justify-between text-xs sm:text-sm">
                          <span className="text-[#484848]">{b.label}</span>
                          <span className="font-mono-num font-semibold text-[#111111]">
                            {formatCurrency(b.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-[#DDDDDD] pt-2.5 flex items-center justify-between">
                      <span className="text-sm font-bold text-[#111111]">Total Tagihan</span>
                      <span className="font-mono-num text-xl font-bold text-emerald-700">
                        {formatCurrency(inspectedCalc.totalBill)}
                      </span>
                    </div>
                  </div>
                ) : null}

                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                    Catatan untuk Warga (Wajib jika minta foto ulang)
                  </label>
                  <textarea
                    rows={3}
                    value={rtNotesInput}
                    onChange={(e) => setRtNotesInput(e.target.value)}
                    placeholder="Contoh: Foto jelas, angka meteran sesuai. / Foto buram, mohon ulang."
                    className="w-full rounded-2xl border border-[#CCCCCC] bg-white px-4 py-3 text-sm text-[#111111] placeholder-[#9E9E9E] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    disabled={verifyLoading}
                    onClick={() => submitVerification('reject')}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-rose-200 bg-rose-50 hover:bg-rose-100 px-4 py-3.5 text-sm font-bold text-rose-800 transition cursor-pointer"
                  >
                    <XCircle className="h-5 w-5" />
                    Minta Foto Ulang
                  </button>
                  <button
                    type="button"
                    disabled={verifyLoading || !inspectedCalc?.valid}
                    onClick={() => submitVerification('approve')}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 px-4 py-3.5 text-sm font-bold text-white transition cursor-pointer"
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    Setujui Tagihan
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <PhotoModal reading={photoModalReading} onClose={() => setPhotoModalReading(null)} />
    </div>
  );
}
