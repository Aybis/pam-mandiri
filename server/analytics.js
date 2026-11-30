import { formatMonthLabel } from '../shared/billing.js';

const RESIDENT_COLORS = [
  '#38bdf8',
  '#22d3ee',
  '#2dd4bf',
  '#34d399',
  '#a78bfa',
  '#fbbf24',
  '#fb7185',
  '#60a5fa',
];

const MONTH_COLORS = [
  '#0284c7',
  '#0891b2',
  '#0d9488',
  '#059669',
  '#4f46e5',
  '#7c3aed',
  '#d97706',
  '#e11d48',
];

/**
 * Builds rich summary, monthly trend, and 4-column Sankey Cost Flow graph
 * from an array of formatted readings.
 */
export function buildAnalyticsPayload(readings, { scope = 'user', periodFilter = 'all' } = {}) {
  const sorted = [...readings].sort((a, b) => a.period.localeCompare(b.period));
  const filtered =
    periodFilter && periodFilter !== 'all'
      ? sorted.filter((r) => r.period === periodFilter)
      : sorted;

  // Exclude rejected readings from financial/usage totals (keep count for KPI)
  const validReadings = filtered.filter((r) => r.status !== 'rejected');

  const totalUsageM3 = round2(validReadings.reduce((s, r) => s + Number(r.usageM3 || 0), 0));
  const totalBill = Math.round(validReadings.reduce((s, r) => s + Number(r.totalBill || 0), 0));
  const totalUsageCost = Math.round(
    validReadings.reduce((s, r) => s + Number(r.usageCost || 0), 0),
  );
  const totalFixedCost = Math.round(
    validReadings.reduce((s, r) => s + Number(r.fixedCost || 0), 0),
  );
  const countValid = validReadings.length;
  const avgUsageM3 = countValid > 0 ? round2(totalUsageM3 / countValid) : 0;
  const avgBill = countValid > 0 ? Math.round(totalBill / countValid) : 0;
  const effectiveRatePerM3 = totalUsageM3 > 0 ? Math.round(totalBill / totalUsageM3) : 0;

  const pendingCount = filtered.filter((r) => r.status === 'pending').length;
  const approvedCount = filtered.filter((r) => r.status === 'approved').length;
  const rejectedCount = filtered.filter((r) => r.status === 'rejected').length;

  const paidAmount = Math.round(
    validReadings
      .filter((r) => r.status === 'approved' && r.paymentStatus === 'paid')
      .reduce((s, r) => s + Number(r.totalBill || 0), 0),
  );
  const unpaidApprovedAmount = Math.round(
    validReadings
      .filter((r) => r.status === 'approved' && r.paymentStatus !== 'paid')
      .reduce((s, r) => s + Number(r.totalBill || 0), 0),
  );
  const pendingAmount = Math.round(
    validReadings
      .filter((r) => r.status === 'pending')
      .reduce((s, r) => s + Number(r.totalBill || 0), 0),
  );

  // Monthly trend (always over all periods of the selected scope so trend line stays informative)
  const allValidForTrend = sorted.filter((r) => r.status !== 'rejected');
  const trendMap = new Map();
  for (const r of allValidForTrend) {
    if (!trendMap.has(r.period)) {
      trendMap.set(r.period, {
        period: r.period,
        label: formatMonthLabel(r.period),
        shortLabel: formatMonthLabel(r.period).slice(0, 3) + ' ' + r.period.slice(2, 4),
        usageM3: 0,
        totalBill: 0,
        usageCost: 0,
        fixedCost: 0,
        readingCount: 0,
      });
    }
    const entry = trendMap.get(r.period);
    entry.usageM3 = round2(entry.usageM3 + Number(r.usageM3 || 0));
    entry.totalBill += Math.round(Number(r.totalBill || 0));
    entry.usageCost += Math.round(Number(r.usageCost || 0));
    entry.fixedCost += Math.round(Number(r.fixedCost || 0));
    entry.readingCount += 1;
  }
  const monthlyTrend = [...trendMap.values()].sort((a, b) => a.period.localeCompare(b.period));

  // Month-over-month delta
  let usageDeltaPct = null;
  let billDeltaPct = null;
  if (monthlyTrend.length >= 2) {
    const prev = monthlyTrend[monthlyTrend.length - 2];
    const curr = monthlyTrend[monthlyTrend.length - 1];
    if (prev.usageM3 > 0) {
      usageDeltaPct = Math.round(((curr.usageM3 - prev.usageM3) / prev.usageM3) * 100);
    }
    if (prev.totalBill > 0) {
      billDeltaPct = Math.round(((curr.totalBill - prev.totalBill) / prev.totalBill) * 100);
    }
  }

  // Available periods
  const availablePeriods = [...new Set(sorted.map((r) => r.period))].sort().reverse();

  // Build 4-column Sankey Cost Flow:
  // Col 0: Source (Warga for all-residents view, or Periode / Pemakaian Air for single resident)
  // Col 1: Tariff Block / Component (Paket Dasar, Blok 1, Blok 2, Biaya Admin, etc.)
  // Col 2: Cost Category (Biaya Pemakaian Air vs Biaya Tetap RT)
  // Col 3: Billing Status (Lunas, Belum Lunas, Menunggu Verifikasi)
  const sankey = buildSankeyGraph(validReadings, { scope, periodFilter });

  return {
    summary: {
      totalUsageM3,
      totalBill,
      totalUsageCost,
      totalFixedCost,
      avgUsageM3,
      avgBill,
      effectiveRatePerM3,
      readingCount: countValid,
      pendingCount,
      approvedCount,
      rejectedCount,
      paidAmount,
      unpaidApprovedAmount,
      pendingAmount,
      usageDeltaPct,
      billDeltaPct,
    },
    availablePeriods,
    monthlyTrend,
    sankey,
  };
}

function buildSankeyGraph(readings, { scope, periodFilter }) {
  if (!readings.length) {
    return {
      columns: ['Sumber', 'Blok Tarif', 'Kategori Biaya', 'Status Tagihan'],
      nodes: [],
      links: [],
      totalValue: 0,
      totalM3: 0,
    };
  }

  const nodesMap = new Map();
  const linksMap = new Map();

  function upsertNode(id, { label, sublabel = '', column, color }) {
    if (!nodesMap.has(id)) {
      nodesMap.set(id, { id, label, sublabel, column, color, value: 0, m3: 0 });
    }
    return nodesMap.get(id);
  }

  function addLink(sourceId, targetId, value, m3 = 0) {
    if (value <= 0) return;
    const key = `${sourceId}-->${targetId}`;
    if (!linksMap.has(key)) {
      linksMap.set(key, { source: sourceId, target: targetId, value: 0, m3: 0 });
    }
    const link = linksMap.get(key);
    link.value += Math.round(value);
    link.m3 = round2(link.m3 + Number(m3 || 0));
  }

  const singleMonthIndividual = scope === 'user' && periodFilter !== 'all';
  const residentColorMap = new Map();
  const periodColorMap = new Map();

  for (const r of readings) {
    const items =
      Array.isArray(r.breakdown) && r.breakdown.length > 0
        ? r.breakdown
        : [
            {
              key: 'air',
              label: 'Pemakaian Air',
              shortLabel: 'Pemakaian Air',
              category: 'air',
              m3: r.usageM3,
              amount: r.totalBill,
              color: '#0ea5e9',
            },
          ];

    // Status node (Col 3)
    let statusId = 'status:pending';
    let statusLabel = 'Menunggu Verifikasi';
    let statusColor = '#f59e0b';
    if (r.status === 'approved' && r.paymentStatus === 'paid') {
      statusId = 'status:paid';
      statusLabel = 'Lunas Terbayar';
      statusColor = '#10b981';
    } else if (r.status === 'approved') {
      statusId = 'status:unpaid';
      statusLabel = 'Disetujui (Belum Lunas)';
      statusColor = '#38bdf8';
    }

    upsertNode(statusId, {
      label: statusLabel,
      column: 3,
      color: statusColor,
    });

    for (const item of items) {
      const amount = Math.round(Number(item.amount || 0));
      const m3 = Number(item.m3 || 0);
      if (amount <= 0) continue;

      // Col 0 node
      let srcId;
      if (scope === 'all') {
        srcId = `user:${r.userId}`;
        if (!residentColorMap.has(srcId)) {
          residentColorMap.set(
            srcId,
            RESIDENT_COLORS[residentColorMap.size % RESIDENT_COLORS.length],
          );
        }
        const shortName = (r.userName || r.username || `Warga #${r.userId}`).split(' ')[0];
        upsertNode(srcId, {
          label: `${shortName} (${r.houseBlock || '-'})`,
          sublabel: r.houseBlock || '',
          column: 0,
          color: residentColorMap.get(srcId),
        });
      } else if (singleMonthIndividual) {
        srcId = item.category === 'tetap' ? 'src:fixed' : 'src:water';
        upsertNode(srcId, {
          label: item.category === 'tetap' ? 'Beban Tetap RT' : 'Total Pemakaian Air',
          sublabel: formatMonthLabel(r.period),
          column: 0,
          color: item.category === 'tetap' ? '#8b5cf6' : '#0ea5e9',
        });
      } else {
        srcId = `period:${r.period}`;
        if (!periodColorMap.has(srcId)) {
          periodColorMap.set(srcId, MONTH_COLORS[periodColorMap.size % MONTH_COLORS.length]);
        }
        upsertNode(srcId, {
          label: formatMonthLabel(r.period),
          sublabel: r.period,
          column: 0,
          color: periodColorMap.get(srcId),
        });
      }

      // Col 1 node: Tariff Block / Component
      const compKey = item.shortLabel || item.label || item.key || 'Komponen';
      const compId = `comp:${compKey}`;
      upsertNode(compId, {
        label: compKey,
        sublabel: item.category === 'tetap' ? 'Biaya Tetap' : 'Tarif Air',
        column: 1,
        color: item.color || (item.category === 'tetap' ? '#8b5cf6' : '#06b6d4'),
      });

      // Col 2 node: Category
      const isFixed = item.category === 'tetap';
      const catId = isFixed ? 'cat:fixed' : 'cat:water';
      upsertNode(catId, {
        label: isFixed ? 'Biaya Admin & Tetap' : 'Biaya Pemakaian Air',
        column: 2,
        color: isFixed ? '#a855f7' : '#0284c7',
      });

      // Track node totals cleanly (only increment once per item across columns)
      nodesMap.get(srcId).value += amount;
      nodesMap.get(srcId).m3 = round2(nodesMap.get(srcId).m3 + m3);

      nodesMap.get(compId).value += amount;
      nodesMap.get(compId).m3 = round2(nodesMap.get(compId).m3 + m3);

      nodesMap.get(catId).value += amount;
      nodesMap.get(catId).m3 = round2(nodesMap.get(catId).m3 + m3);

      nodesMap.get(statusId).value += amount;
      nodesMap.get(statusId).m3 = round2(nodesMap.get(statusId).m3 + m3);

      // Links: Col 0 -> Col 1 -> Col 2 -> Col 3
      addLink(srcId, compId, amount, m3);
      addLink(compId, catId, amount, m3);
      addLink(catId, statusId, amount, m3);
    }
  }

  const nodes = [...nodesMap.values()];
  const links = [...linksMap.values()];
  const totalValue = nodes
    .filter((n) => n.column === 0)
    .reduce((sum, n) => sum + n.value, 0);
  const totalM3 = round2(
    nodes.filter((n) => n.column === 0).reduce((sum, n) => sum + n.m3, 0),
  );

  const col0Title =
    scope === 'all'
      ? 'Warga / Blok Rumah'
      : singleMonthIndividual
        ? 'Sumber Biaya'
        : 'Periode Bulan';

  return {
    columns: [col0Title, 'Blok Tarif & Komponen', 'Kategori Biaya', 'Status Tagihan'],
    nodes,
    links,
    totalValue,
    totalM3,
  };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
