/**
 * Shared Water Meter Billing Engine (Frontend + Backend)
 *
 * Designed so RT can dynamically update per-cubic-meter rates & tiers from the UI,
 * and so custom residential formulas can be easily adjusted in one central place.
 */

export const DEFAULT_TARIFF_CONFIG = {
  name: 'Tarif Air Perumahan RT 05',
  mode: 'base_plus_tiered', // 'base_plus_tiered' | 'progressive' | 'flat'
  baseQuotaM3: 20,
  baseCharge: 20000,
  flatRatePerM3: 3000,
  adminFee: 5000,
  meterMaintenanceFee: 0,
  tiers: [
    {
      id: 'blok-1',
      label: 'Blok 1 (Kelebihan 21–40 m³)',
      upToM3: 40,
      ratePerM3: 3000,
      color: '#06b6d4',
    },
    {
      id: 'blok-2',
      label: 'Blok 2 (Pemakaian > 40 m³)',
      upToM3: null,
      ratePerM3: 4500,
      color: '#f59e0b',
    },
  ],
  notes:
    'Paket dasar 0–20 m³ sebesar Rp 20.000 (mengacu tarif awal perumahan). Kelebihan pemakaian dihitung per m³ sesuai blok tarif + biaya admin bulanan.',
};

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatCurrency(amount) {
  const num = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function formatMonthLabel(period) {
  if (!period || typeof period !== 'string') return '-';
  const match = period.match(/^(\d{4})-(\d{2})$/);
  if (!match) return period;
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  if (monthIdx < 0 || monthIdx > 11) return period;
  return `${MONTH_NAMES_ID[monthIdx]} ${year}`;
}

export function getCurrentPeriod(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Normalize and validate a tariff configuration object.
 */
export function normalizeTariffConfig(raw = {}) {
  const mode = ['base_plus_tiered', 'progressive', 'flat'].includes(raw.mode)
    ? raw.mode
    : DEFAULT_TARIFF_CONFIG.mode;

  const baseQuotaM3 = Math.max(0, Number(raw.baseQuotaM3 ?? DEFAULT_TARIFF_CONFIG.baseQuotaM3) || 0);
  const baseCharge = Math.max(0, Number(raw.baseCharge ?? DEFAULT_TARIFF_CONFIG.baseCharge) || 0);
  const flatRatePerM3 = Math.max(0, Number(raw.flatRatePerM3 ?? DEFAULT_TARIFF_CONFIG.flatRatePerM3) || 0);
  const adminFee = Math.max(0, Number(raw.adminFee ?? DEFAULT_TARIFF_CONFIG.adminFee) || 0);
  const meterMaintenanceFee = Math.max(
    0,
    Number(raw.meterMaintenanceFee ?? DEFAULT_TARIFF_CONFIG.meterMaintenanceFee) || 0,
  );

  const palette = ['#0ea5e9', '#06b6d4', '#14b8a6', '#f59e0b', '#f97316', '#ef4444'];
  let tiers = Array.isArray(raw.tiers) && raw.tiers.length > 0 ? raw.tiers : DEFAULT_TARIFF_CONFIG.tiers;
  tiers = tiers
    .map((t, idx) => ({
      id: t.id || `blok-${idx + 1}`,
      label: String(t.label || `Blok ${idx + 1}`).trim(),
      upToM3:
        t.upToM3 === null || t.upToM3 === '' || t.upToM3 === undefined
          ? null
          : Math.max(1, Number(t.upToM3) || 1),
      ratePerM3: Math.max(0, Number(t.ratePerM3) || 0),
      color: t.color || palette[idx % palette.length],
    }))
    .sort((a, b) => {
      if (a.upToM3 === null && b.upToM3 === null) return 0;
      if (a.upToM3 === null) return 1;
      if (b.upToM3 === null) return -1;
      return a.upToM3 - b.upToM3;
    });

  // Ensure the last tier is unbounded so all excess usage is covered
  if (tiers.length > 0 && tiers[tiers.length - 1].upToM3 !== null) {
    tiers[tiers.length - 1] = { ...tiers[tiers.length - 1], upToM3: null };
  }

  return {
    id: raw.id ?? 1,
    name: String(raw.name || DEFAULT_TARIFF_CONFIG.name).trim(),
    mode,
    baseQuotaM3,
    baseCharge,
    flatRatePerM3,
    adminFee,
    meterMaintenanceFee,
    tiers,
    notes: String(raw.notes ?? DEFAULT_TARIFF_CONFIG.notes).trim(),
    updatedAt: raw.updatedAt || null,
    updatedByName: raw.updatedByName || null,
  };
}

/**
 * Calculate water bill from meter readings and active tariff configuration.
 *
 * @param {number} currentReading - Angka meteran bulan ini (m³)
 * @param {number} previousReading - Angka meteran bulan sebelumnya (m³)
 * @param {object} tariffRaw - Active tariff configuration
 */
export function calculateBill(currentReading, previousReading, tariffRaw = DEFAULT_TARIFF_CONFIG) {
  const tariff = normalizeTariffConfig(tariffRaw);
  const curr = Number(currentReading);
  const prev = Number(previousReading);

  if (!Number.isFinite(curr) || !Number.isFinite(prev)) {
    return {
      valid: false,
      error: 'Angka meteran tidak valid.',
      previousReading: prev || 0,
      currentReading: curr || 0,
      usageM3: 0,
      usageCost: 0,
      fixedCost: 0,
      totalBill: 0,
      effectiveRatePerM3: 0,
      breakdown: [],
      tariffSnapshot: tariff,
    };
  }

  const usageM3 = Math.round((curr - prev) * 100) / 100;
  if (usageM3 < 0) {
    return {
      valid: false,
      error: `Angka meter saat ini (${curr}) tidak boleh lebih kecil dari bulan sebelumnya (${prev}).`,
      previousReading: prev,
      currentReading: curr,
      usageM3: 0,
      usageCost: 0,
      fixedCost: 0,
      totalBill: 0,
      effectiveRatePerM3: 0,
      breakdown: [],
      tariffSnapshot: tariff,
    };
  }

  const breakdown = [];
  let usageCost = 0;

  if (tariff.mode === 'flat') {
    const amount = Math.round(usageM3 * tariff.flatRatePerM3);
    usageCost += amount;
    breakdown.push({
      key: 'flat-usage',
      label: `Pemakaian Air (${formatCurrency(tariff.flatRatePerM3)}/m³)`,
      shortLabel: 'Tarif Flat',
      category: 'air',
      m3: usageM3,
      ratePerM3: tariff.flatRatePerM3,
      amount,
      color: '#0ea5e9',
      detail: `${usageM3} m³ × ${formatCurrency(tariff.flatRatePerM3)}`,
    });
  } else if (tariff.mode === 'progressive') {
    let lowerBound = 0;
    for (let i = 0; i < tariff.tiers.length; i++) {
      const tier = tariff.tiers[i];
      if (usageM3 <= lowerBound && i > 0) break;
      const upperBound = tier.upToM3 === null ? Infinity : Math.max(lowerBound, tier.upToM3);
      const tierM3 = Math.max(0, Math.min(usageM3, upperBound) - lowerBound);
      if (tierM3 > 0 || (i === 0 && usageM3 === 0)) {
        const amount = Math.round(tierM3 * tier.ratePerM3);
        usageCost += amount;
        const rangeText =
          tier.upToM3 === null ? `> ${lowerBound} m³` : `${lowerBound}–${tier.upToM3} m³`;
        breakdown.push({
          key: tier.id,
          label: tier.label || `Blok ${i + 1} (${rangeText})`,
          shortLabel: `Blok ${i + 1} (${rangeText})`,
          category: 'air',
          m3: Math.round(tierM3 * 100) / 100,
          ratePerM3: tier.ratePerM3,
          amount,
          color: tier.color,
          detail: `${Math.round(tierM3 * 100) / 100} m³ × ${formatCurrency(tier.ratePerM3)}`,
        });
      }
      if (tier.upToM3 === null) break;
      lowerBound = upperBound;
    }
  } else {
    // 'base_plus_tiered' (Default: Paket Dasar 0..baseQuotaM3 = baseCharge, kelebihan dihitung per blok m³)
    const baseUsedM3 = Math.min(usageM3, tariff.baseQuotaM3);
    usageCost += tariff.baseCharge;
    breakdown.push({
      key: 'base-package',
      label: `Paket Dasar (0–${tariff.baseQuotaM3} m³)`,
      shortLabel: `Paket Dasar (≤${tariff.baseQuotaM3} m³)`,
      category: 'air',
      m3: Math.round(baseUsedM3 * 100) / 100,
      ratePerM3: tariff.baseQuotaM3 > 0 ? Math.round(tariff.baseCharge / tariff.baseQuotaM3) : 0,
      amount: tariff.baseCharge,
      color: '#0ea5e9',
      detail: `Tarif minimum mencakup s.d. ${tariff.baseQuotaM3} m³ (terpakai ${Math.round(baseUsedM3 * 100) / 100} m³)`,
    });

    if (usageM3 > tariff.baseQuotaM3) {
      let lowerBound = tariff.baseQuotaM3;
      for (let i = 0; i < tariff.tiers.length; i++) {
        const tier = tariff.tiers[i];
        const upperBound =
          tier.upToM3 === null ? Infinity : Math.max(lowerBound, tier.upToM3);
        const tierM3 = Math.max(0, Math.min(usageM3, upperBound) - lowerBound);
        if (tierM3 > 0) {
          const roundedM3 = Math.round(tierM3 * 100) / 100;
          const amount = Math.round(roundedM3 * tier.ratePerM3);
          usageCost += amount;
          const rangeText =
            tier.upToM3 === null
              ? `> ${lowerBound} m³`
              : `${lowerBound + 1}–${tier.upToM3} m³`;
          breakdown.push({
            key: tier.id,
            label: tier.label || `Kelebihan Blok ${i + 1} (${rangeText})`,
            shortLabel: `Blok ${i + 1} (${rangeText})`,
            category: 'air',
            m3: roundedM3,
            ratePerM3: tier.ratePerM3,
            amount,
            color: tier.color,
            detail: `${roundedM3} m³ × ${formatCurrency(tier.ratePerM3)}`,
          });
        }
        if (tier.upToM3 === null) break;
        lowerBound = upperBound;
      }
    }
  }

  let fixedCost = 0;
  if (tariff.adminFee > 0) {
    fixedCost += tariff.adminFee;
    breakdown.push({
      key: 'admin-fee',
      label: 'Biaya Admin & Pompa RT',
      shortLabel: 'Admin & Pompa',
      category: 'tetap',
      m3: 0,
      ratePerM3: 0,
      amount: tariff.adminFee,
      color: '#8b5cf6',
      detail: 'Biaya operasional & administrasi bulanan',
    });
  }

  if (tariff.meterMaintenanceFee > 0) {
    fixedCost += tariff.meterMaintenanceFee;
    breakdown.push({
      key: 'meter-fee',
      label: 'Pemeliharaan Meteran',
      shortLabel: 'Rawat Meteran',
      category: 'tetap',
      m3: 0,
      ratePerM3: 0,
      amount: tariff.meterMaintenanceFee,
      color: '#ec4899',
      detail: 'Biaya perawatan meteran air',
    });
  }

  const totalBill = usageCost + fixedCost;
  const effectiveRatePerM3 = usageM3 > 0 ? Math.round(totalBill / usageM3) : totalBill;

  return {
    valid: true,
    error: null,
    previousReading: prev,
    currentReading: curr,
    usageM3,
    usageCost,
    fixedCost,
    totalBill,
    effectiveRatePerM3,
    breakdown,
    tariffSnapshot: tariff,
  };
}

/**
 * Helper to simulate billing for a direct usage amount (used in RT Tariff Simulator)
 */
export function simulateBillByUsage(usageM3, tariffRaw = DEFAULT_TARIFF_CONFIG) {
  return calculateBill(Number(usageM3) || 0, 0, tariffRaw);
}
