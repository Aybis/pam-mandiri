import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Save, Sliders, Calculator, History } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import {
  DEFAULT_TARIFF_CONFIG,
  formatCurrency,
  normalizeTariffConfig,
  simulateBillByUsage,
} from '../../shared/billing.js';

const TIER_COLORS = ['#06b6d4', '#14b8a6', '#f59e0b', '#f97316', '#ef4444'];

export default function TariffSettingsPanel({ onNotify, onTariffSaved }) {
  const [form, setForm] = useState(DEFAULT_TARIFF_CONFIG);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculatePending, setRecalculatePending] = useState(true);
  const [simUsage, setSimUsage] = useState(28);

  async function loadTariff() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/tariff');
      setForm(normalizeTariffConfig(res.active || DEFAULT_TARIFF_CONFIG));
      setHistory(res.history || []);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTariff();
  }, []);

  const simulated = useMemo(() => simulateBillByUsage(simUsage, form), [simUsage, form]);

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateTier(idx, key, value) {
    setForm((prev) => {
      const nextTiers = prev.tiers.map((t, i) => (i === idx ? { ...t, [key]: value } : t));
      return { ...prev, tiers: nextTiers };
    });
  }

  function addTier() {
    setForm((prev) => {
      const existing = [...prev.tiers];
      if (existing.length > 0 && existing[existing.length - 1].upToM3 === null) {
        const prevMax =
          existing.length >= 2 && existing[existing.length - 2].upToM3
            ? Number(existing[existing.length - 2].upToM3) + 15
            : Math.max(30, Number(prev.baseQuotaM3 || 20) + 15);
        existing[existing.length - 1] = {
          ...existing[existing.length - 1],
          upToM3: prevMax,
        };
      }
      const nextIdx = existing.length;
      existing.push({
        id: `blok-${Date.now()}`,
        label: `Blok ${nextIdx + 1}`,
        upToM3: null,
        ratePerM3: (existing[existing.length - 1]?.ratePerM3 || 3000) + 1000,
        color: TIER_COLORS[nextIdx % TIER_COLORS.length],
      });
      return { ...prev, tiers: existing };
    });
  }

  function removeTier(idx) {
    setForm((prev) => {
      if (prev.tiers.length <= 1) return prev;
      const nextTiers = prev.tiers.filter((_, i) => i !== idx);
      nextTiers[nextTiers.length - 1] = { ...nextTiers[nextTiers.length - 1], upToM3: null };
      return { ...prev, tiers: nextTiers };
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/api/tariff', {
        method: 'PUT',
        body: { config: form, recalculatePending },
      });
      setForm(res.active);
      await loadTariff();
      onTariffSaved?.();
      const extra =
        res.recalculatedCount > 0
          ? ` (${res.recalculatedCount} tagihan menunggu dicek ikut dihitung ulang)`
          : '';
      onNotify?.(`Harga tarif per kubik berhasil diperbarui.${extra}`, 'success');
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#EBEBEB] bg-white p-10 text-center text-sm text-[#717171]">
        Memuat konfigurasi tarif...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Tariff Editor */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 rounded-3xl border border-[#EBEBEB] bg-white p-6 space-y-5"
        >
          <div>
            <h2 className="text-lg font-bold text-[#111111] flex items-center gap-2">
              <Sliders className="h-5 w-5 text-emerald-700" />
              Atur Harga Air Per Kubik (m³)
            </h2>
            <p className="text-sm text-[#666666] mt-0.5">
              Perubahan harga langsung berlaku pada halaman warga dan tagihan baru.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                Nama Tarif
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                className="w-full rounded-xl border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                Cara Hitung
              </label>
              <select
                value={form.mode}
                onChange={(e) => updateField('mode', e.target.value)}
                className="w-full rounded-xl border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
              >
                <option value="base_plus_tiered">Paket Dasar + Kelebihan per m³</option>
                <option value="progressive">Progresif Penuh dari 0 m³</option>
                <option value="flat">Tarif Rata (Flat) per m³</option>
              </select>
            </div>
          </div>

          {form.mode === 'base_plus_tiered' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
              <div>
                <label className="block text-sm font-semibold text-sky-950 mb-1">
                  Kuota Paket Dasar (m³)
                </label>
                <input
                  type="number"
                  min="0"
                  value={form.baseQuotaM3}
                  onChange={(e) => updateField('baseQuotaM3', Number(e.target.value))}
                  className="font-mono-num w-full rounded-xl border border-sky-200 bg-white px-3.5 py-2.5 text-base font-bold text-[#111111] focus:border-[#111111] focus:outline-none"
                />
                <p className="text-xs text-sky-800 mt-1">
                  0 s.d. {form.baseQuotaM3} m³ pakai biaya dasar.
                </p>
              </div>
              <div>
                <label className="block text-sm font-semibold text-sky-950 mb-1">
                  Biaya Paket Dasar (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={form.baseCharge}
                  onChange={(e) => updateField('baseCharge', Number(e.target.value))}
                  className="font-mono-num w-full rounded-xl border border-sky-200 bg-white px-3.5 py-2.5 text-base font-bold text-[#111111] focus:border-[#111111] focus:outline-none"
                />
                <p className="text-xs text-sky-800 mt-1">
                  {formatCurrency(form.baseCharge)}
                </p>
              </div>
            </div>
          )}

          {form.mode === 'flat' && (
            <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
              <label className="block text-sm font-semibold text-sky-950 mb-1">
                Harga Flat Per Kubik (Rp / m³)
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={form.flatRatePerM3}
                onChange={(e) => updateField('flatRatePerM3', Number(e.target.value))}
                className="font-mono-num w-full rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-lg font-bold text-[#111111] focus:border-[#111111] focus:outline-none"
              />
            </div>
          )}

          {form.mode !== 'flat' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-[#111111]">
                  {form.mode === 'base_plus_tiered'
                    ? `Blok Harga Kelebihan (> ${form.baseQuotaM3} m³)`
                    : 'Blok Harga Progresif (Per m³)'}
                </label>
                <button
                  type="button"
                  onClick={addTier}
                  className="inline-flex items-center gap-1 rounded-full border border-[#111111] bg-white hover:bg-[#111111] hover:text-white px-3.5 py-1.5 text-xs font-bold text-[#111111] transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Blok
                </button>
              </div>

              <div className="space-y-3">
                {form.tiers.map((tier, idx) => {
                  const isLast = idx === form.tiers.length - 1;
                  return (
                    <div
                      key={tier.id || idx}
                      className="grid grid-cols-12 gap-2.5 items-end rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-4"
                    >
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block text-xs font-medium text-[#555555] mb-1">
                          Nama Blok
                        </label>
                        <input
                          type="text"
                          value={tier.label}
                          onChange={(e) => updateTier(idx, 'label', e.target.value)}
                          className="w-full rounded-xl border border-[#CCCCCC] bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <label className="block text-xs font-medium text-[#555555] mb-1">
                          Batas (m³)
                        </label>
                        {isLast ? (
                          <div className="rounded-xl border border-[#EBEBEB] bg-white px-3 py-2 text-sm text-[#717171]">
                            Tak terbatas
                          </div>
                        ) : (
                          <input
                            type="number"
                            min="1"
                            value={tier.upToM3 ?? ''}
                            onChange={(e) =>
                              updateTier(idx, 'upToM3', e.target.value ? Number(e.target.value) : null)
                            }
                            className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                          />
                        )}
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <label className="block text-xs font-medium text-[#555555] mb-1">
                          Rp / m³
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="100"
                          value={tier.ratePerM3}
                          onChange={(e) => updateTier(idx, 'ratePerM3', Number(e.target.value))}
                          className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-3 py-2 text-sm font-bold text-emerald-700 focus:border-[#111111] focus:outline-none"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={form.tiers.length <= 1}
                          onClick={() => removeTier(idx)}
                          className="rounded-xl p-2 text-[#717171] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30 cursor-pointer"
                          title="Hapus blok"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                Biaya Admin & Pompa RT (Rp/bulan)
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={form.adminFee}
                onChange={(e) => updateField('adminFee', Number(e.target.value))}
                className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm font-bold text-[#111111] focus:border-[#111111] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                Biaya Rawat Meteran (Rp/bulan)
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={form.meterMaintenanceFee}
                onChange={(e) => updateField('meterMaintenanceFee', Number(e.target.value))}
                className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm font-bold text-[#111111] focus:border-[#111111] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#111111] mb-1.5">
              Keterangan Tarif untuk Warga
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              className="w-full rounded-xl border border-[#CCCCCC] bg-white px-4 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-[#333333] cursor-pointer">
            <input
              type="checkbox"
              checked={recalculatePending}
              onChange={(e) => setRecalculatePending(e.target.checked)}
              className="h-5 w-5 rounded accent-emerald-600"
            />
            Hitung ulang catatan yang masih <strong>Menunggu Cek RT</strong> dengan tarif baru
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#111111] hover:bg-[#2E2E2E] disabled:opacity-50 px-5 py-4 text-base font-bold text-white transition cursor-pointer"
          >
            <Save className="h-5 w-5" />
            {saving ? 'Menyimpan...' : 'Simpan & Aktifkan Tarif Baru'}
          </button>
        </form>

        {/* Right: Live Simulator Card */}
        <div className="lg:col-span-5 lg:sticky lg:top-28 rounded-3xl border border-[#DDDDDD] bg-white p-6 shadow-[0_6px_24px_rgba(0,0,0,0.06)] space-y-5">
          <div>
            <h3 className="text-lg font-bold text-[#111111] flex items-center gap-2">
              <Calculator className="h-5 w-5 text-sky-700" />
              Coba Hitung Tagihan
            </h3>
            <p className="text-sm text-[#666666] mt-0.5">
              Geser atau pilih jumlah kubik untuk melihat hasil tagihan dengan tarif baru.
            </p>
          </div>

          <div className="rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#111111]">Contoh Pemakaian</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  max="200"
                  value={simUsage}
                  onChange={(e) => setSimUsage(Math.max(0, Number(e.target.value) || 0))}
                  className="font-mono-num w-20 rounded-xl border border-[#CCCCCC] bg-white px-2.5 py-1.5 text-right text-base font-bold text-sky-700"
                />
                <span className="text-sm text-[#666666]">m³</span>
              </div>
            </div>
            <input
              type="range"
              min="0"
              max="80"
              value={Math.min(80, simUsage)}
              onChange={(e) => setSimUsage(Number(e.target.value))}
              className="w-full accent-[#111111] cursor-pointer"
            />
            <div className="flex flex-wrap gap-2">
              {[12, 20, 28, 36, 48, 65].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSimUsage(preset)}
                  className={`font-mono-num rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                    simUsage === preset
                      ? 'bg-[#111111] text-white'
                      : 'border border-[#CCCCCC] bg-white text-[#333333] hover:border-[#111111]'
                  }`}
                >
                  {preset} m³
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#111111] p-5 text-white flex items-center justify-between">
            <div>
              <p className="text-xs text-neutral-300">Total Tagihan</p>
              <p className="font-mono-num text-2xl font-bold mt-0.5">
                {formatCurrency(simulated.totalBill)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-neutral-300">Rata-rata / m³</p>
              <p className="font-mono-num text-base font-bold text-emerald-300">
                {formatCurrency(simulated.effectiveRatePerM3)}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-[#EBEBEB] pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#717171]">
              Rincian Perhitungan
            </p>
            {simulated.breakdown.map((b) => (
              <div key={b.key} className="flex items-start justify-between gap-2 text-sm">
                <div className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: b.color }}
                  />
                  <div>
                    <p className="font-semibold text-[#111111]">{b.label}</p>
                    <p className="text-xs text-[#666666]">{b.detail}</p>
                  </div>
                </div>
                <span className="font-mono-num font-bold text-[#111111] whitespace-nowrap">
                  {formatCurrency(b.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tariff Change History */}
      {history.length > 0 && (
        <div className="rounded-2xl border border-[#EBEBEB] bg-white p-6">
          <h3 className="text-base font-bold text-[#111111] flex items-center gap-2 mb-4">
            <History className="h-5 w-5" />
            Riwayat Perubahan Tarif
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-[#666666] border-b border-[#EBEBEB]">
                <tr>
                  <th className="py-2.5 pr-4 font-semibold">Nama Tarif</th>
                  <th className="py-2.5 pr-4 font-semibold">Mode</th>
                  <th className="py-2.5 pr-4 font-semibold">Admin</th>
                  <th className="py-2.5 pr-4 font-semibold">Diperbarui Oleh</th>
                  <th className="py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-3 pr-4 font-semibold text-[#111111]">{h.name}</td>
                    <td className="py-3 pr-4 text-[#666666]">{h.mode}</td>
                    <td className="font-mono-num py-3 pr-4 text-[#111111]">
                      {formatCurrency(h.adminFee)}
                    </td>
                    <td className="py-3 pr-4 text-[#666666]">
                      {h.updatedByName} · {h.updatedAt}
                    </td>
                    <td className="py-3">
                      {h.isActive ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                          ✓ AKTIF
                        </span>
                      ) : (
                        <span className="text-xs text-[#9E9E9E]">Arsip</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
