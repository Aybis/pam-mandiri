import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateBill,
  getCurrentPeriod,
  normalizeTariffConfig,
} from '../shared/billing.js';
import { createAuthToken, hashPassword, verifyAuthToken, verifyPassword } from './auth.js';
import {
  UPLOADS_DIR,
  formatReadingRow,
  getActiveTariff,
  getDb,
  sanitizeUser,
} from './db.js';
import { buildAnalyticsPayload } from './analytics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const app = express();
const PORT = Number(process.env.PORT || 3001);

// Initialize DB & seed data on startup
const db = getDb();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

// Multer setup for meter photo uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext)
      ? ext
      : '.jpg';
    const userId = req.user?.id || 'u';
    cb(null, `meter-u${userId}-${Date.now()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('File yang diunggah harus berupa gambar (JPG, PNG, WEBP).'));
    }
  },
});

// --- Auth Middleware ---
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const payload = verifyAuthToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
  }
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
  if (!userRow || !userRow.is_active) {
    return res.status(401).json({ error: 'Akun tidak ditemukan atau dinonaktifkan.' });
  }
  req.user = sanitizeUser(userRow);
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Anda tidak memiliki izin untuk mengakses fitur ini.' });
    }
    next();
  };
}

// Helper: find previous meter reading for a user before a given period
function findPreviousReading(userId, period) {
  const prevRow = db
    .prepare(
      `SELECT id, period, current_reading, photo_url, status
       FROM meter_readings
       WHERE user_id = ? AND period < ? AND status != 'rejected'
       ORDER BY period DESC
       LIMIT 1`,
    )
    .get(userId, period);

  if (prevRow) {
    return {
      previousReading: prevRow.current_reading,
      previousPeriod: prevRow.period,
      previousPhotoUrl: prevRow.photo_url,
      source: 'reading',
    };
  }

  const userRow = db.prepare('SELECT initial_meter FROM users WHERE id = ?').get(userId);
  return {
    previousReading: userRow ? Number(userRow.initial_meter || 0) : 0,
    previousPeriod: null,
    previousPhotoUrl: '',
    source: 'initial',
  };
}

// ==================== ROUTES ====================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'pdam-perumahan', timestamp: new Date().toISOString() });
});

// --- AUTH ---
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
  }

  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
    .get(String(username).trim());

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Username atau kata sandi salah.' });
  }

  if (!row.is_active) {
    return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Admin.' });
  }

  const user = sanitizeUser(row);
  const token = createAuthToken(user);
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

// --- TARIFF CONFIG (Read: all auth users, Update: RT & Admin) ---
app.get('/api/tariff', requireAuth, (_req, res) => {
  const active = getActiveTariff(db);
  const historyRows = db
    .prepare(
      `SELECT id, config_json, is_active, updated_by_name, created_at
       FROM tariff_configs
       ORDER BY id DESC
       LIMIT 12`,
    )
    .all();

  const history = historyRows.map((row) => {
    let parsed = {};
    try {
      parsed = JSON.parse(row.config_json);
    } catch {
      parsed = {};
    }
    return {
      ...normalizeTariffConfig(parsed),
      id: row.id,
      isActive: Boolean(row.is_active),
      updatedByName: row.updated_by_name,
      updatedAt: row.created_at,
    };
  });

  res.json({ active, history });
});

app.put('/api/tariff', requireAuth, requireRole('rt', 'admin'), (req, res) => {
  const { config, recalculatePending = false } = req.body || {};
  if (!config || typeof config !== 'object') {
    return res.status(400).json({ error: 'Konfigurasi tarif tidak valid.' });
  }

  const normalized = normalizeTariffConfig(config);
  db.prepare('UPDATE tariff_configs SET is_active = 0 WHERE is_active = 1').run();
  const inserted = db
    .prepare(
      `INSERT INTO tariff_configs (config_json, is_active, updated_by, updated_by_name)
       VALUES (?, 1, ?, ?)`,
    )
    .run(JSON.stringify(normalized), req.user.id, req.user.fullName);

  let recalculatedCount = 0;
  if (recalculatePending) {
    const pendingRows = db
      .prepare("SELECT * FROM meter_readings WHERE status = 'pending'")
      .all();
    const updateStmt = db.prepare(`
      UPDATE meter_readings
      SET usage_m3 = ?, usage_cost = ?, fixed_cost = ?, total_bill = ?,
          breakdown_json = ?, tariff_snapshot_json = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    for (const r of pendingRows) {
      const calc = calculateBill(r.current_reading, r.previous_reading, normalized);
      if (calc.valid) {
        updateStmt.run(
          calc.usageM3,
          calc.usageCost,
          calc.fixedCost,
          calc.totalBill,
          JSON.stringify(calc.breakdown),
          JSON.stringify(calc.tariffSnapshot),
          r.id,
        );
        recalculatedCount += 1;
      }
    }
  }

  const active = getActiveTariff(db);
  res.json({
    ok: true,
    id: Number(inserted.lastInsertRowid),
    active,
    recalculatedCount,
  });
});

// --- READINGS ---
app.get('/api/readings/previous', requireAuth, (req, res) => {
  const period = String(req.query.period || getCurrentPeriod()).trim();
  let targetUserId = req.user.id;
  if (req.user.role !== 'warga' && req.query.userId) {
    targetUserId = Number(req.query.userId);
  }
  const prev = findPreviousReading(targetUserId, period);
  const existing = db
    .prepare('SELECT * FROM meter_readings WHERE user_id = ? AND period = ?')
    .get(targetUserId, period);

  res.json({
    ...prev,
    period,
    existingReading: existing ? formatReadingRow(existing) : null,
  });
});

app.get('/api/readings', requireAuth, (req, res) => {
  const { userId, status, period } = req.query;
  const conditions = [];
  const params = [];

  if (req.user.role === 'warga') {
    conditions.push('mr.user_id = ?');
    params.push(req.user.id);
  } else if (userId && userId !== 'all') {
    conditions.push('mr.user_id = ?');
    params.push(Number(userId));
  }

  if (status && status !== 'all') {
    conditions.push('mr.status = ?');
    params.push(String(status));
  }

  if (period && period !== 'all') {
    conditions.push('mr.period = ?');
    params.push(String(period));
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
       FROM meter_readings mr
       JOIN users u ON u.id = mr.user_id
       ${whereClause}
       ORDER BY mr.period DESC, mr.updated_at DESC`,
    )
    .all(...params);

  res.json({ readings: rows.map(formatReadingRow) });
});

app.post('/api/readings', requireAuth, upload.single('photo'), (req, res) => {
  const period = String(req.body.period || getCurrentPeriod()).trim();
  if (!/^\d{4}-\d{2}$/.test(period)) {
    return res.status(400).json({ error: 'Format periode harus YYYY-MM (contoh: 2026-11).' });
  }

  let targetUserId = req.user.id;
  if (req.user.role !== 'warga' && req.body.userId) {
    targetUserId = Number(req.body.userId);
  }

  const currentReading = Number(req.body.currentReading);
  const wargaNotes = String(req.body.wargaNotes || '').trim();
  const overwrite = String(req.body.overwrite || 'false') === 'true';

  if (!Number.isFinite(currentReading) || currentReading < 0) {
    return res.status(400).json({ error: 'Angka meteran saat ini wajib berupa angka valid.' });
  }

  const existing = db
    .prepare('SELECT * FROM meter_readings WHERE user_id = ? AND period = ?')
    .get(targetUserId, period);

  if (existing && existing.status === 'approved' && req.user.role === 'warga') {
    return res.status(409).json({
      error: 'Pencatatan untuk bulan ini sudah disetujui oleh RT dan tidak dapat diubah langsung.',
    });
  }

  if (existing && !overwrite) {
    return res.status(409).json({
      code: 'ALREADY_EXISTS',
      error: 'Data pencatatan untuk bulan ini sudah ada. Konfirmasi untuk menimpa data.',
      existing: formatReadingRow(existing),
    });
  }

  const { previousReading } = findPreviousReading(targetUserId, period);
  const activeTariff = getActiveTariff(db);
  const calc = calculateBill(currentReading, previousReading, activeTariff);

  if (!calc.valid) {
    return res.status(400).json({ error: calc.error });
  }

  let photoUrl = existing?.photo_url || '';
  if (req.file) {
    photoUrl = `/uploads/${req.file.filename}`;
  } else if (req.body.photoUrl) {
    photoUrl = String(req.body.photoUrl);
  }

  if (!photoUrl) {
    return res.status(400).json({ error: 'Foto bukti meteran air wajib diunggah.' });
  }

  let readingId;
  if (existing) {
    db.prepare(
      `UPDATE meter_readings
       SET previous_reading = ?, current_reading = ?, usage_m3 = ?,
           usage_cost = ?, fixed_cost = ?, total_bill = ?,
           breakdown_json = ?, tariff_snapshot_json = ?,
           photo_url = ?, warga_notes = ?,
           status = 'pending', rt_notes = '', verified_by = NULL, verified_by_name = '', verified_at = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).run(
      calc.previousReading,
      calc.currentReading,
      calc.usageM3,
      calc.usageCost,
      calc.fixedCost,
      calc.totalBill,
      JSON.stringify(calc.breakdown),
      JSON.stringify(calc.tariffSnapshot),
      photoUrl,
      wargaNotes,
      existing.id,
    );
    readingId = existing.id;
  } else {
    const inserted = db
      .prepare(
        `INSERT INTO meter_readings (
          user_id, period, previous_reading, current_reading, usage_m3,
          usage_cost, fixed_cost, total_bill, breakdown_json, tariff_snapshot_json,
          photo_url, warga_notes, status, payment_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid')`,
      )
      .run(
        targetUserId,
        period,
        calc.previousReading,
        calc.currentReading,
        calc.usageM3,
        calc.usageCost,
        calc.fixedCost,
        calc.totalBill,
        JSON.stringify(calc.breakdown),
        JSON.stringify(calc.tariffSnapshot),
        photoUrl,
        wargaNotes,
      );
    readingId = Number(inserted.lastInsertRowid);
  }

  const savedRow = db
    .prepare(
      `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
       FROM meter_readings mr
       JOIN users u ON u.id = mr.user_id
       WHERE mr.id = ?`,
    )
    .get(readingId);

  res.status(existing ? 200 : 201).json({
    ok: true,
    reading: formatReadingRow(savedRow),
  });
});

// RT / Admin verify reading (approve, reject, or correct meter value & approve)
app.patch('/api/readings/:id/verify', requireAuth, requireRole('rt', 'admin'), (req, res) => {
  const id = Number(req.params.id);
  const { action, correctedReading, rtNotes = '' } = req.body || {};

  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ error: "Aksi verifikasi harus 'approve' atau 'reject'." });
  }

  const existing = db.prepare('SELECT * FROM meter_readings WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Data pencatatan tidak ditemukan.' });
  }

  let currentReading = existing.current_reading;
  let usageM3 = existing.usage_m3;
  let usageCost = existing.usage_cost;
  let fixedCost = existing.fixed_cost;
  let totalBill = existing.total_bill;
  let breakdownJson = existing.breakdown_json;
  let tariffSnapshotJson = existing.tariff_snapshot_json;

  if (
    correctedReading !== undefined &&
    correctedReading !== null &&
    correctedReading !== ''
  ) {
    const parsed = Number(correctedReading);
    const activeTariff = getActiveTariff(db);
    const calc = calculateBill(parsed, existing.previous_reading, activeTariff);
    if (!calc.valid) {
      return res.status(400).json({ error: calc.error });
    }
    currentReading = calc.currentReading;
    usageM3 = calc.usageM3;
    usageCost = calc.usageCost;
    fixedCost = calc.fixedCost;
    totalBill = calc.totalBill;
    breakdownJson = JSON.stringify(calc.breakdown);
    tariffSnapshotJson = JSON.stringify(calc.tariffSnapshot);
  }

  const nextStatus = action === 'approve' ? 'approved' : 'rejected';
  db.prepare(
    `UPDATE meter_readings
     SET current_reading = ?, usage_m3 = ?, usage_cost = ?, fixed_cost = ?, total_bill = ?,
         breakdown_json = ?, tariff_snapshot_json = ?,
         status = ?, rt_notes = ?, verified_by = ?, verified_by_name = ?,
         verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(
    currentReading,
    usageM3,
    usageCost,
    fixedCost,
    totalBill,
    breakdownJson,
    tariffSnapshotJson,
    nextStatus,
    String(rtNotes).trim(),
    req.user.id,
    req.user.fullName,
    id,
  );

  const updated = db
    .prepare(
      `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
       FROM meter_readings mr
       JOIN users u ON u.id = mr.user_id
       WHERE mr.id = ?`,
    )
    .get(id);

  res.json({ ok: true, reading: formatReadingRow(updated) });
});

app.patch('/api/readings/:id/payment', requireAuth, requireRole('rt', 'admin'), (req, res) => {
  const id = Number(req.params.id);
  const { paymentStatus } = req.body || {};
  if (!['paid', 'unpaid'].includes(paymentStatus)) {
    return res.status(400).json({ error: "Status pembayaran harus 'paid' atau 'unpaid'." });
  }
  const existing = db.prepare('SELECT id FROM meter_readings WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Data pencatatan tidak ditemukan.' });
  }
  db.prepare(
    'UPDATE meter_readings SET payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
  ).run(paymentStatus, id);

  const updated = db
    .prepare(
      `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
       FROM meter_readings mr
       JOIN users u ON u.id = mr.user_id
       WHERE mr.id = ?`,
    )
    .get(id);

  res.json({ ok: true, reading: formatReadingRow(updated) });
});

app.delete('/api/readings/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM meter_readings WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Data pencatatan tidak ditemukan.' });
  }
  if (req.user.role === 'warga') {
    if (existing.user_id !== req.user.id || existing.status === 'approved') {
      return res.status(403).json({ error: 'Tidak dapat menghapus pencatatan yang sudah disetujui.' });
    }
  }
  db.prepare('DELETE FROM meter_readings WHERE id = ?').run(id);
  res.json({ ok: true });
});

// --- RESIDENTS DIRECTORY (RT & Admin) ---
app.get('/api/residents', requireAuth, requireRole('rt', 'admin'), (_req, res) => {
  const wargaRows = db
    .prepare(
      `SELECT * FROM users
       WHERE role = 'warga'
       ORDER BY house_block ASC, full_name ASC`,
    )
    .all();

  const readingRows = db
    .prepare(
      `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
       FROM meter_readings mr
       JOIN users u ON u.id = mr.user_id
       ORDER BY mr.period DESC`,
    )
    .all()
    .map(formatReadingRow);

  const readingsByUser = new Map();
  for (const r of readingRows) {
    if (!readingsByUser.has(r.userId)) readingsByUser.set(r.userId, []);
    readingsByUser.get(r.userId).push(r);
  }

  const residents = wargaRows.map((row) => {
    const user = sanitizeUser(row);
    const list = readingsByUser.get(user.id) || [];
    const valid = list.filter((r) => r.status !== 'rejected');
    const latest = list[0] || null;
    const totalUsageM3 = Math.round(valid.reduce((s, r) => s + r.usageM3, 0) * 100) / 100;
    const totalBill = Math.round(valid.reduce((s, r) => s + r.totalBill, 0));
    const avgUsageM3 = valid.length > 0 ? Math.round((totalUsageM3 / valid.length) * 100) / 100 : 0;
    const pendingCount = list.filter((r) => r.status === 'pending').length;
    const rejectedCount = list.filter((r) => r.status === 'rejected').length;
    const unpaidAmount = Math.round(
      valid
        .filter((r) => r.paymentStatus !== 'paid')
        .reduce((s, r) => s + r.totalBill, 0),
    );

    return {
      ...user,
      latestReading: latest,
      readingCount: list.length,
      totalUsageM3,
      avgUsageM3,
      totalBill,
      pendingCount,
      rejectedCount,
      unpaidAmount,
    };
  });

  res.json({ residents });
});

// --- ANALYTICS (All roles, scoped by permission) ---
app.get('/api/analytics', requireAuth, (req, res) => {
  const periodFilter = String(req.query.period || 'all').trim();
  let scope = 'user';
  let targetUserId = req.user.id;
  let selectedUser = req.user;

  if (req.user.role !== 'warga') {
    const requested = String(req.query.userId || 'all').trim();
    if (requested === 'all') {
      scope = 'all';
      targetUserId = null;
      selectedUser = null;
    } else {
      scope = 'user';
      targetUserId = Number(requested);
      const uRow = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId);
      if (!uRow) {
        return res.status(404).json({ error: 'Warga tidak ditemukan.' });
      }
      selectedUser = sanitizeUser(uRow);
    }
  }

  let rows;
  if (scope === 'all') {
    rows = db
      .prepare(
        `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
         FROM meter_readings mr
         JOIN users u ON u.id = mr.user_id
         WHERE u.role = 'warga'
         ORDER BY mr.period ASC`,
      )
      .all();
  } else {
    rows = db
      .prepare(
        `SELECT mr.*, u.full_name, u.username, u.house_block, u.meter_number
         FROM meter_readings mr
         JOIN users u ON u.id = mr.user_id
         WHERE mr.user_id = ?
         ORDER BY mr.period ASC`,
      )
      .all(targetUserId);
  }

  const formatted = rows.map(formatReadingRow);
  const analytics = buildAnalyticsPayload(formatted, { scope, periodFilter });

  res.json({
    scope,
    periodFilter,
    selectedUser,
    activeTariff: getActiveTariff(db),
    ...analytics,
  });
});

// --- ADMIN USER CRUD ---
app.get('/api/users', requireAuth, requireRole('admin'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*,
        (SELECT COUNT(*) FROM meter_readings mr WHERE mr.user_id = u.id) AS reading_count
       FROM users u
       ORDER BY
         CASE u.role WHEN 'admin' THEN 0 WHEN 'rt' THEN 1 ELSE 2 END,
         u.house_block ASC,
         u.full_name ASC`,
    )
    .all();

  const users = rows.map((row) => ({
    ...sanitizeUser(row),
    readingCount: row.reading_count || 0,
  }));

  res.json({ users });
});

app.post('/api/users', requireAuth, requireRole('admin'), (req, res) => {
  const {
    username,
    password,
    fullName,
    role = 'warga',
    houseBlock = '',
    meterNumber = '',
    phone = '',
    initialMeter = 0,
    isActive = true,
  } = req.body || {};

  if (!username || !password || !fullName) {
    return res.status(400).json({ error: 'Username, kata sandi, dan nama lengkap wajib diisi.' });
  }
  if (!['warga', 'rt', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Peran pengguna harus warga, rt, atau admin.' });
  }

  const cleanUsername = String(username).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    return res.status(400).json({
      error: 'Username minimal 3 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
    });
  }

  const dup = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
    .get(cleanUsername);
  if (dup) {
    return res.status(409).json({ error: `Username "${cleanUsername}" sudah digunakan.` });
  }

  const inserted = db
    .prepare(
      `INSERT INTO users (
        username, password_hash, full_name, role, house_block, meter_number, phone, initial_meter, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      cleanUsername,
      hashPassword(password),
      String(fullName).trim(),
      role,
      String(houseBlock).trim(),
      String(meterNumber).trim(),
      String(phone).trim(),
      Math.max(0, Number(initialMeter) || 0),
      isActive ? 1 : 0,
    );

  const created = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(Number(inserted.lastInsertRowid));

  res.status(201).json({ ok: true, user: sanitizeUser(created) });
});

app.put('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
  }

  const {
    username = existing.username,
    password,
    fullName = existing.full_name,
    role = existing.role,
    houseBlock = existing.house_block,
    meterNumber = existing.meter_number,
    phone = existing.phone,
    initialMeter = existing.initial_meter,
    isActive = Boolean(existing.is_active),
  } = req.body || {};

  if (!['warga', 'rt', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Peran pengguna tidak valid.' });
  }

  // Prevent demoting or deactivating the last active admin
  if (existing.role === 'admin' && (role !== 'admin' || !isActive)) {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?")
      .get(id);
    if (!activeAdmins || activeAdmins.count === 0) {
      return res.status(400).json({ error: 'Minimal harus ada satu akun Admin yang aktif.' });
    }
  }

  const cleanUsername = String(username).trim().toLowerCase();
  const dup = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
    .get(cleanUsername, id);
  if (dup) {
    return res.status(409).json({ error: `Username "${cleanUsername}" sudah digunakan.` });
  }

  const nextPasswordHash =
    password && String(password).trim().length > 0
      ? hashPassword(String(password).trim())
      : existing.password_hash;

  db.prepare(
    `UPDATE users
     SET username = ?, password_hash = ?, full_name = ?, role = ?,
         house_block = ?, meter_number = ?, phone = ?, initial_meter = ?,
         is_active = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(
    cleanUsername,
    nextPasswordHash,
    String(fullName).trim(),
    role,
    String(houseBlock).trim(),
    String(meterNumber).trim(),
    String(phone).trim(),
    Math.max(0, Number(initialMeter) || 0),
    isActive ? 1 : 0,
    id,
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  res.json({ ok: true, user: sanitizeUser(updated) });
});

app.delete('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) {
    return res.status(400).json({ error: 'Anda tidak dapat menghapus akun Anda sendiri.' });
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
  }
  if (existing.role === 'admin') {
    const otherAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND id != ?")
      .get(id);
    if (!otherAdmins || otherAdmins.count === 0) {
      return res.status(400).json({ error: 'Tidak dapat menghapus akun Admin terakhir.' });
    }
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Serve built frontend in production
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Error handler (including Multer errors)
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(400).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`TirtaWarga API listening on http://127.0.0.1:${PORT}`);
});
