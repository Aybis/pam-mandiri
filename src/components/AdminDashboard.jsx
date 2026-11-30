import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Pencil,
  Trash2,
  Search,
  ShieldCheck,
  Users,
  BarChart3,
  Sliders,
  X,
  CheckCircle2,
  Ban,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import AnalyticsPanel from './AnalyticsPanel.jsx';
import TariffSettingsPanel from './TariffSettingsPanel.jsx';

const EMPTY_USER_FORM = {
  username: '',
  password: '',
  fullName: '',
  role: 'warga',
  houseBlock: '',
  meterNumber: '',
  phone: '',
  initialMeter: 0,
  isActive: true,
};

export default function AdminDashboard({ user, onNotify }) {
  const [activeTab, setActiveTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [residents, setResidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedResidentId, setSelectedResidentId] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(EMPTY_USER_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function loadUsers() {
    setLoading(true);
    try {
      const [usersRes, residentsRes] = await Promise.all([
        apiRequest('/api/users'),
        apiRequest('/api/residents'),
      ]);
      setUsers(usersRes.users || []);
      setResidents(residentsRes.residents || []);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, [refreshKey]);

  const counts = useMemo(
    () => ({
      total: users.length,
      warga: users.filter((u) => u.role === 'warga').length,
      rt: users.filter((u) => u.role === 'rt').length,
      admin: users.filter((u) => u.role === 'admin').length,
      active: users.filter((u) => u.isActive).length,
    }),
    [users],
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.username} ${u.houseBlock} ${u.meterNumber} ${u.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, roleFilter, search]);

  function openCreateModal() {
    setEditingUser(null);
    setForm(EMPTY_USER_FORM);
    setModalOpen(true);
  }

  function openEditModal(u) {
    setEditingUser(u);
    setForm({
      username: u.username,
      password: '',
      fullName: u.fullName,
      role: u.role,
      houseBlock: u.houseBlock || '',
      meterNumber: u.meterNumber || '',
      phone: u.phone || '',
      initialMeter: u.initialMeter || 0,
      isActive: u.isActive,
    });
    setModalOpen(true);
  }

  async function handleSaveUser(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingUser) {
        const payload = { ...form };
        if (!payload.password) delete payload.password;
        await apiRequest(`/api/users/${editingUser.id}`, {
          method: 'PUT',
          body: payload,
        });
        onNotify?.(`Akun ${form.fullName} berhasil diperbarui.`, 'success');
      } else {
        await apiRequest('/api/users', {
          method: 'POST',
          body: form,
        });
        onNotify?.(`Akun baru ${form.fullName} (${form.role.toUpperCase()}) dibuat.`, 'success');
      }
      setModalOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      onNotify?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u) {
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PUT',
        body: { isActive: !u.isActive },
      });
      setRefreshKey((k) => k + 1);
      onNotify?.(`Akun ${u.fullName} sekarang ${!u.isActive ? 'AKTIF' : 'NONAKTIF'}.`, 'success');
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      setRefreshKey((k) => k + 1);
      onNotify?.(`Akun ${deleteTarget.fullName} dihapus.`, 'success');
    } catch (err) {
      onNotify?.(err.message, 'error');
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="rounded-3xl border border-[#EBEBEB] bg-[#FAFAFA] p-6 sm:p-7 flex flex-wrap items-center justify-between gap-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-violet-700">
            Dashboard Admin · Manajemen Akun & Sistem
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#111111]">
            {user.fullName}
          </h1>
          <p className="text-sm sm:text-base text-[#555555] mt-1">
            Kelola seluruh akun Warga, Ketua RT, dan Admin serta pantau grafik biaya Sankey.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#111111] hover:bg-[#2E2E2E] px-6 py-4 text-sm sm:text-base font-bold text-white shadow-[0_6px_20px_rgba(0,0,0,0.12)] transition cursor-pointer"
        >
          <UserPlus className="h-5 w-5" />
          Tambah Akun Baru
        </button>
      </div>

      {/* Large Pill Navigation Tabs */}
      <div className="flex flex-wrap gap-2 sm:gap-3 border-b border-[#EBEBEB] pb-3">
        {[
          { id: 'users', label: `Daftar Akun (${counts.total})`, icon: Users },
          { id: 'analytics', label: 'Grafik Sankey Cost', icon: BarChart3 },
          { id: 'tariff', label: 'Harga per Kubik (m³)', icon: Sliders },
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

      {/* TAB 1: USER CRUD */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#EBEBEB] bg-white p-5">
              <p className="text-sm text-[#666666]">Total Akun</p>
              <p className="font-mono-num mt-2 text-3xl font-bold text-[#111111]">{counts.total}</p>
              <p className="text-xs font-semibold text-emerald-700 mt-1">{counts.active} aktif</p>
            </div>
            <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-5">
              <p className="text-sm text-sky-900">Akun Warga</p>
              <p className="font-mono-num mt-2 text-3xl font-bold text-sky-900">{counts.warga}</p>
              <p className="text-xs text-sky-700 mt-1">Pelanggan air rumah</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5">
              <p className="text-sm text-emerald-900">Akun Ketua RT</p>
              <p className="font-mono-num mt-2 text-3xl font-bold text-emerald-900">{counts.rt}</p>
              <p className="text-xs text-emerald-700 mt-1">Verifikator & tarif</p>
            </div>
            <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-5">
              <p className="text-sm text-violet-900">Akun Admin</p>
              <p className="font-mono-num mt-2 text-3xl font-bold text-violet-900">{counts.admin}</p>
              <p className="text-xs text-violet-700 mt-1">Pengelola sistem</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `Semua (${counts.total})` },
                { id: 'warga', label: `Warga (${counts.warga})` },
                { id: 'rt', label: `RT (${counts.rt})` },
                { id: 'admin', label: `Admin (${counts.admin})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setRoleFilter(pill.id)}
                  className={`rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    roleFilter === pill.id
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
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, username, blok..."
                className="w-full rounded-full border border-[#CCCCCC] bg-white pl-10 pr-4 py-2.5 text-sm text-[#111111] placeholder-[#888888] focus:border-[#111111] focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[#EBEBEB] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAFAFA] text-xs uppercase tracking-wider text-[#666666] border-b border-[#EBEBEB]">
                  <tr>
                    <th className="px-6 py-3.5 font-semibold">Nama & Akun</th>
                    <th className="px-4 py-3.5 font-semibold">Peran</th>
                    <th className="px-4 py-3.5 font-semibold">Blok / No. Meter</th>
                    <th className="px-4 py-3.5 font-semibold">No. HP / WA</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Meter Awal</th>
                    <th className="px-4 py-3.5 font-semibold">Status</th>
                    <th className="px-6 py-3.5 text-right font-semibold">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-10 text-center text-[#717171]">
                        Memuat daftar akun...
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-10 text-center text-[#717171]">
                        Tidak ada pengguna yang cocok.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#FAFAFA] transition">
                        <td className="px-6 py-4">
                          <p className="font-bold text-[#111111]">{u.fullName}</p>
                          <p className="font-mono-num text-xs text-[#666666]">@{u.username}</p>
                        </td>
                        <td className="px-4 py-4">
                          <RoleBadge role={u.role} />
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-[#111111] font-medium">{u.houseBlock || '—'}</p>
                          <p className="font-mono-num text-xs text-[#666666]">
                            {u.meterNumber || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-[#484848]">{u.phone || '—'}</td>
                        <td className="font-mono-num px-4 py-4 text-right text-[#484848]">
                          {u.role === 'warga' ? `${u.initialMeter} m³` : '—'}
                        </td>
                        <td className="px-4 py-4">
                          <button
                            type="button"
                            onClick={() => toggleActive(u)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold cursor-pointer transition ${
                              u.isActive
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-[#DDDDDD] bg-[#F7F7F7] text-[#666666]'
                            }`}
                          >
                            {u.isActive ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" /> Nonaktif
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap space-x-2">
                          {u.role === 'warga' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedResidentId(String(u.id));
                                setActiveTab('analytics');
                              }}
                              className="rounded-full border border-sky-200 bg-sky-50 hover:bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-800 cursor-pointer"
                            >
                              Sankey
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#CCCCCC] bg-white hover:border-[#111111] px-3 py-1.5 text-xs font-semibold text-[#111111] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            disabled={u.id === user.id}
                            onClick={() => setDeleteTarget(u)}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-30 px-3 py-1.5 text-xs font-bold text-rose-700 transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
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

      {/* TAB 2: SANKEY ANALYTICS */}
      {activeTab === 'analytics' && (
        <AnalyticsPanel
          canSelectResident={true}
          residents={residents}
          selectedUserId={selectedResidentId}
          onSelectUserId={setSelectedResidentId}
          refreshKey={refreshKey}
        />
      )}

      {/* TAB 3: TARIFF */}
      {activeTab === 'tariff' && (
        <TariffSettingsPanel
          onNotify={onNotify}
          onTariffSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-[#DDDDDD] bg-white shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EBEBEB] px-6 py-4">
              <h3 className="text-lg font-bold text-[#111111] flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-violet-700" />
                {editingUser ? `Ubah Akun — ${editingUser.fullName}` : 'Buat Akun Pengguna Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-full border border-[#CCCCCC] p-2 text-[#111111] hover:bg-[#F7F7F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Contoh: Ahmad Fauzi"
                    className="w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    Peran (Role) *
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  >
                    <option value="warga">Warga (Penghuni Rumah)</option>
                    <option value="rt">Ketua RT (Verifikator & Tarif)</option>
                    <option value="admin">Admin (Pengelola Sistem)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    placeholder="ahmad_c10"
                    className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    {editingUser ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={editingUser ? 'Kosongkan jika tetap' : 'Minimal 4 karakter'}
                    className="w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    Blok & Nomor Rumah
                  </label>
                  <input
                    type="text"
                    value={form.houseBlock}
                    onChange={(e) => setForm({ ...form, houseBlock: e.target.value })}
                    placeholder="Blok D-04"
                    className="w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    Nomor Meteran Air
                  </label>
                  <input
                    type="text"
                    value={form.meterNumber}
                    onChange={(e) => setForm({ ...form, meterNumber: e.target.value })}
                    placeholder="MTR-05-007"
                    className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    No. HP / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="0812-xxxx-xxxx"
                    className="w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1">
                    Angka Meter Awal (m³)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.initialMeter}
                    onChange={(e) => setForm({ ...form, initialMeter: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-xl border border-[#CCCCCC] bg-white px-3.5 py-2.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#333333] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-5 w-5 rounded accent-emerald-600"
                />
                Akun aktif (dapat masuk ke aplikasi)
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#EBEBEB]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-[#CCCCCC] px-5 py-2.5 text-sm font-semibold text-[#222222] hover:bg-[#F7F7F7] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#111111] hover:bg-[#2E2E2E] px-6 py-2.5 text-sm font-bold text-white cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : editingUser ? 'Simpan Perubahan' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-3xl border border-[#DDDDDD] bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-[#111111]">
              Hapus Akun {deleteTarget.fullName}?
            </h3>
            <p className="mt-2 text-sm text-[#555555] leading-relaxed">
              Menghapus akun <strong className="text-[#111111]">@{deleteTarget.username}</strong> juga akan menghapus seluruh riwayat pencatatan meteran milik akun ini.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-full border border-[#CCCCCC] px-5 py-2.5 text-sm font-semibold text-[#222222] hover:bg-[#F7F7F7] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="rounded-full bg-rose-600 hover:bg-rose-700 px-5 py-2.5 text-sm font-bold text-white cursor-pointer"
              >
                Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RoleBadge({ role }) {
  if (role === 'admin') {
    return (
      <span className="inline-flex rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-bold text-violet-800">
        Admin
      </span>
    );
  }
  if (role === 'rt') {
    return (
      <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
        Ketua RT
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800">
      Warga
    </span>
  );
}
