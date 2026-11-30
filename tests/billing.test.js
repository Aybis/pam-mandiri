import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBill, DEFAULT_TARIFF_CONFIG } from '../shared/billing.js';

test('base_plus_tiered calculates base package correctly when usage <= baseQuotaM3', () => {
  const res = calculateBill(115, 100, DEFAULT_TARIFF_CONFIG);
  assert.equal(res.valid, true);
  assert.equal(res.usageM3, 15);
  assert.equal(res.usageCost, 20000);
  assert.equal(res.fixedCost, 5000);
  assert.equal(res.totalBill, 25000);
});

test('base_plus_tiered matches Aybis/pdam reference when adminFee=0 and single tier', () => {
  const refTariff = {
    mode: 'base_plus_tiered',
    baseQuotaM3: 20,
    baseCharge: 20000,
    adminFee: 0,
    meterMaintenanceFee: 0,
    tiers: [{ id: 'excess', label: 'Kelebihan >20 m³', upToM3: null, ratePerM3: 3000 }],
  };
  assert.equal(calculateBill(120, 100, refTariff).totalBill, 20000);
  assert.equal(calculateBill(128, 100, refTariff).totalBill, 20000 + 8 * 3000);
});

test('base_plus_tiered splits multi-block excess usage accurately', () => {
  // Usage = 46 m³: Base 0-20 = 20,000; Blok 1 (21-40 = 20 m³ * 3,000) = 60,000; Blok 2 (>40 = 6 m³ * 4,500) = 27,000; Admin = 5,000
  const res = calculateBill(146, 100, DEFAULT_TARIFF_CONFIG);
  assert.equal(res.valid, true);
  assert.equal(res.usageM3, 46);
  assert.equal(res.usageCost, 20000 + 60000 + 27000);
  assert.equal(res.fixedCost, 5000);
  assert.equal(res.totalBill, 112000);
  assert.equal(res.breakdown.length, 4);
});

test('progressive mode calculates full tiered rates from 0 m³', () => {
  const prog = {
    mode: 'progressive',
    adminFee: 3000,
    meterMaintenanceFee: 0,
    tiers: [
      { id: 't1', label: '0–10 m³', upToM3: 10, ratePerM3: 2000 },
      { id: 't2', label: '11–20 m³', upToM3: 20, ratePerM3: 3000 },
      { id: 't3', label: '> 20 m³', upToM3: null, ratePerM3: 5000 },
    ],
  };
  // 25 m³: 10*2000 + 10*3000 + 5*5000 + 3000 = 20000 + 30000 + 25000 + 3000 = 78000
  const res = calculateBill(225, 200, prog);
  assert.equal(res.valid, true);
  assert.equal(res.totalBill, 78000);
});

test('flat mode calculates flat rate per m³ plus fixed fees', () => {
  const flat = {
    mode: 'flat',
    flatRatePerM3: 2500,
    adminFee: 5000,
    meterMaintenanceFee: 2000,
  };
  const res = calculateBill(510, 500, flat);
  assert.equal(res.valid, true);
  assert.equal(res.usageM3, 10);
  assert.equal(res.totalBill, 10 * 2500 + 7000);
});

test('rejects negative usage when current reading < previous reading', () => {
  const res = calculateBill(95, 100, DEFAULT_TARIFF_CONFIG);
  assert.equal(res.valid, false);
  assert.ok(res.error);
});
