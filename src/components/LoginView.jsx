import React, { useState } from 'react';
import { Droplets, ArrowRight, Home, Users, ShieldCheck, Type } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

const DEMO_ACCOUNTS = [
  {
    role: 'Warga',
    label: 'Budi Santoso',
    meta: 'Blok A-01 · Ada tagihan menunggu cek RT',
    username: 'budi',
    password: 'warga123',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: Home,
  },
  {
    role: 'Warga',
    label: 'Rina Kusuma',
    meta: 'Blok C-05 · Siap coba foto meteran bulan ini',
    username: 'rina',
    password: 'warga123',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: Home,
  },
  {
    role: 'Ketua RT',
    label: 'Hendra Wijaya',
    meta: 'RT 05 · Cek foto warga, pilih warga & atur tarif/m³',
    username: 'pakrt',
    password: 'rt123',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: Users,
  },
  {
    role: 'Admin',
    label: 'Administrator',
    meta: 'Kelola semua akun Warga, RT & Admin',
    username: 'admin',
    password: 'admin123',
    badgeCls: 'bg-violet-50 text-violet-800 border-violet-200',
    icon: ShieldCheck,
  },
];

export default function LoginView({ onLoginSuccess, largeText, onToggleLargeText }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function doLogin(u, p) {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { username: u, password: p },
        token: '',
      });
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    doLogin(username.trim(), password);
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Clean Minimal Header */}
      <header className="border-b border-[#EBEBEB] px-5 sm:px-10 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#111111] text-white">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-[#111111] block leading-none">
              TirtaWarga
            </span>
            <span className="text-xs text-[#717171]">Catat Meteran Air Perumahan</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleLargeText}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
            largeText
              ? 'border-[#111111] bg-[#111111] text-white'
              : 'border-[#DDDDDD] bg-white text-[#222222] hover:border-[#111111]'
          }`}
        >
          <Type className="h-4 w-4" />
          {largeText ? 'Huruf Besar Aktif' : 'Perbesar Huruf'}
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left: Senior-Friendly Big Login Card */}
          <div className="lg:col-span-6 rounded-3xl border border-[#DDDDDD] bg-white p-7 sm:p-9 shadow-[0_6px_24px_rgba(0,0,0,0.06)]">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#717171]">
              Masuk Akun
            </p>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#111111] leading-snug">
              Selamat datang di TirtaWarga
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#555555] leading-relaxed">
              Masukkan nama akun dan kata sandi Anda untuk mencatat meteran air dan melihat tagihan bulanan.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                    Nama Akun (Username)
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: budi, pakrt, atau admin"
                    className="w-full rounded-2xl border border-[#B0B0B0] bg-white px-4 py-3.5 text-base font-medium text-[#111111] placeholder-[#9E9E9E] focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[#111111] mb-1.5">
                    Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-2xl border border-[#B0B0B0] bg-white px-4 py-3.5 text-base font-medium text-[#111111] placeholder-[#9E9E9E] focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#111111] hover:bg-[#2E2E2E] disabled:opacity-50 px-5 py-4 text-base font-semibold text-white transition cursor-pointer"
              >
                {loading ? 'Sedang masuk...' : 'Masuk Sekarang'}
                {!loading && <ArrowRight className="h-5 w-5" />}
              </button>
            </form>
          </div>

          {/* Right: Quick Demo Accounts with Color-Coded Role Badges */}
          <div className="lg:col-span-6 space-y-5 pt-1">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#111111]">
                Masuk Cepat (Akun Demo)
              </h2>
              <p className="text-sm text-[#555555] mt-1">
                Cukup sentuh salah satu kartu di bawah untuk langsung mencoba aplikasi tanpa mengetik.
              </p>
            </div>

            <div className="space-y-3">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.username}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.password);
                      doLogin(acc.username, acc.password);
                    }}
                    className="group w-full flex items-center justify-between gap-4 rounded-2xl border border-[#EBEBEB] bg-white hover:border-[#111111] hover:shadow-[0_6px_18px_rgba(0,0,0,0.06)] px-5 py-4 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#EBEBEB] bg-[#F7F7F7] text-[#111111] group-hover:bg-[#111111] group-hover:text-white transition">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-[#111111] truncate">
                            {acc.label}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${acc.badgeCls}`}
                          >
                            {acc.role}
                          </span>
                        </div>
                        <p className="text-sm text-[#666666] truncate mt-0.5">{acc.meta}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-sm font-semibold text-[#111111]">
                        {acc.username}
                      </p>
                      <p className="font-mono-num text-xs text-[#717171]">{acc.password}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="text-sm text-[#666666] pt-1">
              Warga lain (sandi <code className="font-mono-num font-semibold text-[#111111]">warga123</code>):{' '}
              siti · zenith · dewi · agus
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
