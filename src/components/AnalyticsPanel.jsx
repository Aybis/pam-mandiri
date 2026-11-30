import React, { useEffect, useState } from 'react';
import {
  Droplets,
  Wallet,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  Clock,
  Users,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { formatCurrency, formatMonthLabel } from '../../shared/billing.js';
import SankeyCostChart from './SankeyCostChart.jsx';
import MonthlyTrendChart from './MonthlyTrendChart.jsx';

export default function AnalyticsPanel({
  canSelectResident = false,
  residents = [],
  selectedUserId = 'all',
  onSelectUserId,
  refreshKey = 0,
}) {
  const [period, setPeriod] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        params.set('period', period);
        if (canSelectResident) {
          params.set('userId', String(selectedUserId || 'all'));
        }
        const res = await apiRequest(`/api/analytics?${params.toString()}`);
        if (!cancelled) {
          setData(res);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [canSelectResident, selectedUserId, period, refreshKey]);

  const summary = data?.summary;
  const periods = data?.availablePeriods || [];

  useEffect(() => {
    if (period !== 'all' && periods.length > 0 && !periods.includes(period)) {
      setPeriod('all');
    }
  }, [periods, period]);

  return (
    <div className="space-y-6">
      {/* Scope & Period Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-bold text-[#111111]">
              Grafik Pemakaian & Aliran Biaya (Sankey)
            </h3>
            {data?.selectedUser ? (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-0.5 text-xs font-semibold text-sky-900">
                {data.selectedUser.fullName}
                {data.selectedUser.houseBlock ? ` · ${data.selectedUser.houseBlock}` : ''}
              </span>
            ) : canSelectResident ? (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-xs font-semibold text-emerald-900">
                Semua Warga (Gabungan)
              </span>
            ) : null}
          </div>
          <p className="text-sm text-[#666666] mt-0.5">
            Menampilkan alur pemakaian air (m³) menjadi rincian tagihan (Rp) dan status lunas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canSelectResident && onSelectUserId && (
            <label className="flex items-center gap-2 rounded-full border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <Users className="h-4 w-4 text-[#111111] shrink-0" />
              <select
                value={String(selectedUserId)}
                onChange={(e) => onSelectUserId(e.target.value)}
                className="bg-transparent text-[#111111] font-semibold focus:outline-none pr-1 cursor-pointer"
              >
                <option value="all">Semua Warga ({residents.length} rumah)</option>
                {residents.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.houseBlock ? `${r.houseBlock} — ` : ''}
                    {r.fullName}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex items-center gap-2 rounded-full border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <Calendar className="h-4 w-4 text-[#111111] shrink-0" />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="bg-transparent text-[#111111] font-semibold focus:outline-none pr-1 cursor-pointer"
            >
              <option value="all">Semua Bulan ({periods.length})</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {formatMonthLabel(p)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex h-60 items-center justify-center rounded-2xl border border-[#EBEBEB] bg-white text-[#717171] text-sm gap-2">
          <RefreshCw className="h-4 w-4 animate-spin" />
          Memuat data grafik...
        </div>
      ) : summary ? (
        <>
          {/* Senior-Friendly Spacious KPI Cards with Soft Semantic Icon Accents */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#EBEBEB] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#555555]">Total Pemakaian Air</span>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-50 text-sky-600">
                  <Droplets className="h-4 w-4" />
                </div>
              </div>
              <p className="font-mono-num mt-3 text-3xl font-bold text-[#111111]">
                {summary.totalUsageM3} <span className="text-base font-semibold text-sky-700">m³</span>
              </p>
              <div className="mt-2 flex items-center justify-between text-xs sm:text-sm text-[#666666]">
                <span>Rata-rata {summary.avgUsageM3} m³</span>
                {summary.usageDeltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-bold ${
                      summary.usageDeltaPct > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {summary.usageDeltaPct > 0 ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5" />
                    )}
                    {summary.usageDeltaPct > 0 ? '+' : ''}
                    {summary.usageDeltaPct}%
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#EBEBEB] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#555555]">Total Biaya Tagihan</span>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <Wallet className="h-4 w-4" />
                </div>
              </div>
              <p className="font-mono-num mt-3 text-2xl sm:text-3xl font-bold text-[#111111]">
                {formatCurrency(summary.totalBill)}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-[#666666]">
                <span>Air: {formatCurrency(summary.totalUsageCost)}</span>
                <span>Admin: {formatCurrency(summary.totalFixedCost)}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#EBEBEB] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#555555]">Rata-Rata per Kubik</span>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-50 text-violet-600">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </div>
              <p className="font-mono-num mt-3 text-2xl sm:text-3xl font-bold text-[#111111]">
                {formatCurrency(summary.effectiveRatePerM3)}
                <span className="text-sm font-normal text-[#666666]"> /m³</span>
              </p>
              <p className="mt-2 text-xs text-[#666666]">
                Rata-rata {formatCurrency(summary.avgBill)} tiap bulan
              </p>
            </div>

            <div className="rounded-2xl border border-[#EBEBEB] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#555555]">Sudah Lunas</span>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full ${
                    summary.pendingCount > 0
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  {summary.pendingCount > 0 ? (
                    <Clock className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                </div>
              </div>
              <p className="font-mono-num mt-3 text-2xl sm:text-3xl font-bold text-emerald-700">
                {formatCurrency(summary.paidAmount)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                {summary.unpaidApprovedAmount > 0 && (
                  <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-800">
                    Belum bayar {formatCurrency(summary.unpaidApprovedAmount)}
                  </span>
                )}
                {summary.pendingCount > 0 && (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                    {summary.pendingCount} menunggu cek RT
                  </span>
                )}
                {summary.unpaidApprovedAmount === 0 && summary.pendingCount === 0 && (
                  <span className="text-emerald-700 font-medium">Semua tagihan lunas</span>
                )}
              </div>
            </div>
          </div>

          {/* Color-Coded Sankey Cost Diagram */}
          <div className="rounded-2xl border border-[#EBEBEB] bg-white p-6">
            <div className="mb-4">
              <h4 className="text-base font-bold text-[#111111]">
                Diagram Sankey Cost — Aliran Pemakaian ke Biaya
              </h4>
              <p className="text-sm text-[#666666] mt-0.5">
                Menunjukkan dari mana biaya air berasal, masuk ke blok tarif mana, hingga status pembayarannya.
              </p>
            </div>
            <SankeyCostChart sankey={data.sankey} />
          </div>

          {/* Monthly Trend */}
          <div className="rounded-2xl border border-[#EBEBEB] bg-white p-6">
            <div className="mb-4">
              <h4 className="text-base font-bold text-[#111111]">
                Grafik Bulanan Pemakaian Air (m³) & Tagihan (Rp)
              </h4>
              <p className="text-sm text-[#666666] mt-0.5">
                Perbandingan jumlah kubik air (batang biru) dan total tagihan (garis hijau) tiap bulan.
              </p>
            </div>
            <MonthlyTrendChart data={data.monthlyTrend} />
          </div>
        </>
      ) : null}
    </div>
  );
}
