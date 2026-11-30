import React, { useCallback, useEffect, useState } from 'react';
import { Droplets, LogOut, CheckCircle2, AlertCircle, Type } from 'lucide-react';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api.js';
import LoginView from './components/LoginView.jsx';
import WargaDashboard from './components/WargaDashboard.jsx';
import RtDashboard from './components/RtDashboard.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';

const FONT_PREF_KEY = 'tirtawarga_large_text';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [toast, setToast] = useState(null);
  const [largeText, setLargeText] = useState(() => {
    try {
      return localStorage.getItem(FONT_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (largeText) {
      root.classList.add('text-large');
    } else {
      root.classList.remove('text-large');
    }
    try {
      localStorage.setItem(FONT_PREF_KEY, largeText ? '1' : '0');
    } catch {
      // ignore
    }
  }, [largeText]);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    async function checkSession() {
      const token = getStoredToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const res = await apiRequest('/api/auth/me');
        setUser(res.user);
      } catch {
        setStoredToken('');
        setUser(null);
      } finally {
        setBooting(false);
      }
    }
    checkSession();
  }, []);

  function handleLoginSuccess(token, loggedUser) {
    setStoredToken(token);
    setUser(loggedUser);
    notify(`Selamat datang, ${loggedUser.fullName}.`, 'success');
  }

  function handleLogout() {
    setStoredToken('');
    setUser(null);
    notify('Anda berhasil keluar dari aplikasi.', 'success');
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-[#717171] text-base">
        Memuat TirtaWarga...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView
          onLoginSuccess={handleLoginSuccess}
          largeText={largeText}
          onToggleLargeText={() => setLargeText((v) => !v)}
        />
        <ToastBanner toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  const roleStyle =
    user.role === 'admin'
      ? { label: 'Admin', cls: 'bg-violet-50 text-violet-800 border-violet-200' }
      : user.role === 'rt'
        ? { label: 'Ketua RT', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
        : { label: 'Warga', cls: 'bg-sky-50 text-sky-800 border-sky-200' };

  return (
    <div className="min-h-screen bg-white text-[#1F2937]">
      {/* Clean Airbnb-Inspired Header with Senior-Friendly Controls */}
      <header className="sticky top-0 z-30 border-b border-[#EBEBEB] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-8 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#111111] text-white shrink-0">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold tracking-tight text-[#111111] leading-none">
                TirtaWarga
              </p>
              <p className="text-xs text-[#717171] mt-1">
                Catat Meteran Air Perumahan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Elder-Friendly Font Size Toggle */}
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              title="Ubah ukuran huruf agar lebih nyaman dibaca"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                largeText
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#DDDDDD] bg-white text-[#222222] hover:border-[#111111]'
              }`}
            >
              <Type className="h-4 w-4" />
              <span>{largeText ? 'Huruf Besar' : 'Perbesar Huruf'}</span>
            </button>

            <div className="hidden md:flex items-center gap-3 rounded-full border border-[#EBEBEB] bg-[#FAFAFA] pl-4 pr-2.5 py-1.5">
              <div className="text-right leading-tight">
                <p className="text-sm font-semibold text-[#111111]">{user.fullName}</p>
                <p className="text-xs text-[#717171]">
                  {user.houseBlock || `@${user.username}`}
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${roleStyle.cls}`}
              >
                {roleStyle.label}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DDDDDD] bg-white hover:border-[#111111] hover:bg-[#F7F7F7] px-4 py-2 text-xs sm:text-sm font-semibold text-[#111111] transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Spacious Centered Main Content */}
      <main className="mx-auto max-w-6xl px-4 sm:px-8 py-7 sm:py-10">
        {user.role === 'warga' && <WargaDashboard user={user} onNotify={notify} />}
        {user.role === 'rt' && <RtDashboard user={user} onNotify={notify} />}
        {user.role === 'admin' && <AdminDashboard user={user} onNotify={notify} />}
      </main>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

function ToastBanner({ toast, onClose }) {
  if (!toast) return null;
  const isErr = toast.type === 'error';
  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-md">
      <div
        onClick={onClose}
        className={`flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm font-semibold shadow-[0_12px_32px_rgba(0,0,0,0.16)] cursor-pointer transition ${
          isErr
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : 'border-emerald-200 bg-emerald-950 text-white'
        }`}
      >
        {isErr ? (
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
        )}
        <span className="leading-relaxed">{toast.message}</span>
      </div>
    </div>
  );
}
