import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_TARIFF_CONFIG,
  calculateBill,
  formatMonthLabel,
  normalizeTariffConfig,
} from '../shared/billing.js';
import { hashPassword } from './auth.js';
import { ensureSampleMeterPhoto } from './samplePhotos.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'pdam.db');

let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('warga', 'rt', 'admin')),
      house_block TEXT NOT NULL DEFAULT '',
      meter_number TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      initial_meter REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tariff_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      config_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_by_name TEXT NOT NULL DEFAULT 'Sistem',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS meter_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period TEXT NOT NULL,
      previous_reading REAL NOT NULL,
      current_reading REAL NOT NULL,
      usage_m3 REAL NOT NULL,
      usage_cost REAL NOT NULL,
      fixed_cost REAL NOT NULL,
      total_bill REAL NOT NULL,
      breakdown_json TEXT NOT NULL,
      tariff_snapshot_json TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      warga_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid', 'paid')),
      rt_notes TEXT NOT NULL DEFAULT '',
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      verified_by_name TEXT NOT NULL DEFAULT '',
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, period)
    );

    CREATE INDEX IF NOT EXISTS idx_readings_user_period ON meter_readings(user_id, period);
    CREATE INDEX IF NOT EXISTS idx_readings_status ON meter_readings(status);
  `);

  dbInstance = db;
  seedInitialData(db);
  return db;
}

export function getActiveTariff(db = getDb()) {
  const row = db
    .prepare(
      `SELECT id, config_json, updated_by_name, created_at
       FROM tariff_configs
       WHERE is_active = 1
       ORDER BY id DESC
       LIMIT 1`,
    )
    .get();

  if (!row) {
    return normalizeTariffConfig(DEFAULT_TARIFF_CONFIG);
  }
  try {
    const parsed = JSON.parse(row.config_json);
    return normalizeTariffConfig({
      ...parsed,
      id: row.id,
      updatedAt: row.created_at,
      updatedByName: row.updated_by_name,
    });
  } catch {
    return normalizeTariffConfig(DEFAULT_TARIFF_CONFIG);
  }
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    houseBlock: row.house_block,
    meterNumber: row.meter_number,
    phone: row.phone,
    initialMeter: row.initial_meter,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function formatReadingRow(row) {
  if (!row) return null;
  let breakdown = [];
  let tariffSnapshot = null;
  try {
    breakdown = JSON.parse(row.breakdown_json || '[]');
  } catch {
    breakdown = [];
  }
  try {
    tariffSnapshot = JSON.parse(row.tariff_snapshot_json || 'null');
  } catch {
    tariffSnapshot = null;
  }

  return {
    id: row.id,
    userId: row.user_id,
    userName: row.full_name ?? undefined,
    username: row.username ?? undefined,
    houseBlock: row.house_block ?? undefined,
    meterNumber: row.meter_number ?? undefined,
    period: row.period,
    periodLabel: formatMonthLabel(row.period),
    previousReading: row.previous_reading,
    currentReading: row.current_reading,
    usageM3: row.usage_m3,
    usageCost: row.usage_cost,
    fixedCost: row.fixed_cost,
    totalBill: row.total_bill,
    breakdown,
    tariffSnapshot,
    photoUrl: row.photo_url,
    wargaNotes: row.warga_notes,
    status: row.status,
    paymentStatus: row.payment_status,
    rtNotes: row.rt_notes,
    verifiedBy: row.verified_by,
    verifiedByName: row.verified_by_name,
    verifiedAt: row.verified_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function seedInitialData(db) {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (countRow && countRow.count > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (username, password_hash, full_name, role, house_block, meter_number, phone, initial_meter, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const adminId = Number(
    insertUser.run(
      'admin',
      hashPassword('admin123'),
      'Administrator Sistem',
      'admin',
      'Kantor Pengelola',
      '-',
      '0811-0000-0001',
      0,
    ).lastInsertRowid,
  );

  const rtId = Number(
    insertUser.run(
      'pakrt',
      hashPassword('rt123'),
      'Hendra Wijaya (Ketua RT 05)',
      'rt',
      'Blok A-00 (Sekretariat RT)',
      '-',
      '0812-8800-0005',
      0,
    ).lastInsertRowid,
  );

  const defaultTariff = normalizeTariffConfig(DEFAULT_TARIFF_CONFIG);
  db.prepare(
    `INSERT INTO tariff_configs (config_json, is_active, updated_by, updated_by_name)
     VALUES (?, 1, ?, ?)`,
  ).run(JSON.stringify(defaultTariff), rtId, 'Hendra Wijaya (Ketua RT 05)');

  const residentsSeed = [
    {
      username: 'budi',
      fullName: 'Budi Santoso',
      houseBlock: 'Blok A-01',
      meterNumber: 'MTR-05-001',
      phone: '0812-3456-7801',
      startMeter: 1120,
      monthlyUsage: [
        { period: '2026-06', usage: 18, status: 'approved', paid: 'paid' },
        { period: '2026-07', usage: 24, status: 'approved', paid: 'paid' },
        { period: '2026-08', usage: 29, status: 'approved', paid: 'paid' },
        { period: '2026-09', usage: 22, status: 'approved', paid: 'paid' },
        { period: '2026-10', usage: 31, status: 'approved', paid: 'paid' },
        {
          period: '2026-11',
          usage: 36,
          status: 'pending',
          paid: 'unpaid',
          wargaNotes: 'Foto meteran pagi hari, mohon dicek Pak RT.',
        },
      ],
    },
    {
      username: 'siti',
      fullName: 'Siti Aminah',
      houseBlock: 'Blok A-02',
      meterNumber: 'MTR-05-002',
      phone: '0812-3456-7802',
      startMeter: 840,
      monthlyUsage: [
        { period: '2026-06', usage: 26, status: 'approved', paid: 'paid' },
        { period: '2026-07', usage: 28, status: 'approved', paid: 'paid' },
        { period: '2026-08', usage: 25, status: 'approved', paid: 'paid' },
        { period: '2026-09', usage: 30, status: 'approved', paid: 'paid' },
        { period: '2026-10', usage: 27, status: 'approved', paid: 'paid' },
        {
          period: '2026-11',
          usage: 48,
          status: 'pending',
          paid: 'unpaid',
          wargaNotes: 'Bulan ini ada acara keluarga & renovasi kecil.',
        },
      ],
    },
    {
      username: 'zenith',
      fullName: 'Zenith Pratama',
      houseBlock: 'Blok B-01',
      meterNumber: 'MTR-05-003',
      phone: '0813-7788-9003',
      startMeter: 2310,
      monthlyUsage: [
        { period: '2026-06', usage: 15, status: 'approved', paid: 'paid' },
        { period: '2026-07', usage: 19, status: 'approved', paid: 'paid' },
        { period: '2026-08', usage: 23, status: 'approved', paid: 'paid' },
        { period: '2026-09', usage: 17, status: 'approved', paid: 'paid' },
        { period: '2026-10', usage: 21, status: 'approved', paid: 'paid' },
        {
          period: '2026-11',
          usage: 26,
          status: 'approved',
          paid: 'paid',
          rtNotes: 'Foto jelas, angka meteran sesuai.',
        },
      ],
    },
    {
      username: 'dewi',
      fullName: 'Dewi Lestari',
      houseBlock: 'Blok B-03',
      meterNumber: 'MTR-05-004',
      phone: '0815-9900-4404',
      startMeter: 1560,
      monthlyUsage: [
        { period: '2026-06', usage: 32, status: 'approved', paid: 'paid' },
        { period: '2026-07', usage: 35, status: 'approved', paid: 'paid' },
        { period: '2026-08', usage: 42, status: 'approved', paid: 'paid' },
        { period: '2026-09', usage: 38, status: 'approved', paid: 'paid' },
        { period: '2026-10', usage: 44, status: 'approved', paid: 'paid' },
        {
          period: '2026-11',
          usage: 41,
          status: 'approved',
          paid: 'unpaid',
          rtNotes: 'Sudah diverifikasi. Silakan transfer ke kas RT.',
        },
      ],
    },
    {
      username: 'agus',
      fullName: 'Agus Setiawan',
      houseBlock: 'Blok C-02',
      meterNumber: 'MTR-05-005',
      phone: '0818-2211-3305',
      startMeter: 690,
      monthlyUsage: [
        { period: '2026-06', usage: 16, status: 'approved', paid: 'paid' },
        { period: '2026-07', usage: 20, status: 'approved', paid: 'paid' },
        { period: '2026-08', usage: 19, status: 'approved', paid: 'paid' },
        { period: '2026-09', usage: 24, status: 'approved', paid: 'paid' },
        { period: '2026-10', usage: 22, status: 'approved', paid: 'paid' },
        {
          period: '2026-11',
          usage: 14,
          status: 'rejected',
          paid: 'unpaid',
          blurred: true,
          wargaNotes: 'Foto agak gelap sore hari.',
          rtNotes: 'Foto angka meteran kurang fokus/buram, mohon foto ulang dengan pencahayaan terang.',
        },
      ],
    },
    {
      username: 'rina',
      fullName: 'Rina Kusuma',
      houseBlock: 'Blok C-05',
      meterNumber: 'MTR-05-006',
      phone: '0819-5544-6606',
      startMeter: 980,
      monthlyUsage: [
        { period: '2026-06', usage: 21, status: 'approved', paid: 'paid' },
        { period: '2026-07', usage: 25, status: 'approved', paid: 'paid' },
        { period: '2026-08', usage: 22, status: 'approved', paid: 'paid' },
        { period: '2026-09', usage: 27, status: 'approved', paid: 'paid' },
        { period: '2026-10', usage: 24, status: 'approved', paid: 'paid' },
      ],
    },
  ];

  const insertReading = db.prepare(`
    INSERT INTO meter_readings (
      user_id, period, previous_reading, current_reading, usage_m3,
      usage_cost, fixed_cost, total_bill, breakdown_json, tariff_snapshot_json,
      photo_url, warga_notes, status, payment_status, rt_notes,
      verified_by, verified_by_name, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const resident of residentsSeed) {
    const userId = Number(
      insertUser.run(
        resident.username,
        hashPassword('warga123'),
        resident.fullName,
        'warga',
        resident.houseBlock,
        resident.meterNumber,
        resident.phone,
        resident.startMeter,
      ).lastInsertRowid,
    );

    let prev = resident.startMeter;
    for (const item of resident.monthlyUsage) {
      const curr = prev + item.usage;
      const calc = calculateBill(curr, prev, defaultTariff);
      const photoUrl = ensureSampleMeterPhoto(UPLOADS_DIR, {
        filename: `sample-${resident.username}-${item.period}.svg`,
        meterNumber: resident.meterNumber,
        readingValue: curr,
        periodLabel: formatMonthLabel(item.period),
        houseBlock: resident.houseBlock,
        blurred: Boolean(item.blurred),
      });

      const isVerified = item.status !== 'pending';
      insertReading.run(
        userId,
        item.period,
        prev,
        curr,
        calc.usageM3,
        calc.usageCost,
        calc.fixedCost,
        calc.totalBill,
        JSON.stringify(calc.breakdown),
        JSON.stringify(calc.tariffSnapshot),
        photoUrl,
        item.wargaNotes || '',
        item.status,
        item.paid,
        item.rtNotes || (item.status === 'approved' ? 'Terverifikasi sesuai foto meteran.' : ''),
        isVerified ? rtId : null,
        isVerified ? 'Hendra Wijaya (Ketua RT 05)' : '',
        isVerified ? `${item.period}-28 10:30:00` : null,
      );

      prev = curr;
    }
  }

  // Keep adminId referenced cleanly
  void adminId;
}
