import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  BellRing, Boxes, Building2, ContactRound, FileText, HandCoins, Landmark,
  LayoutDashboard, LayoutGrid, LogOut, PenTool, Settings as SettingsIcon, Store,
  ScrollText, Users, Wallet, ReceiptText, Zap,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { dictionaries } from './lib/i18n';
import { todayISO } from './lib/format';
import type { Ctx } from './lib/ctx';
import type { Lang, Page, Profile } from './types';
import Auth from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Committees from './pages/Committees';
import Udhaar from './pages/Udhaar';
import CashBook from './pages/CashBook';
import Expenses from './pages/Expenses';
import Reminders from './pages/Reminders';
import Settings from './pages/Settings';
import Shop from './pages/Shop';
import Stock from './pages/Stock';
import Invoices from './pages/Invoices';
import Loans from './pages/Loans';
import Rent from './pages/Rent';
import Bills from './pages/Bills';
import Crm from './pages/Crm';
import Slip from './pages/Slip';
import UrduDesigner from './pages/UrduDesigner';
import { Loading } from './components/ui';
import { InstallAppButton } from './components/InstallApp';

export default function App() {
  const [lang, setLangState] = useState<Lang>(() =>
    (localStorage.getItem('daily-hisab-lang') as Lang) || 'ur');
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [page, setPage] = useState<Page>('dashboard');
  const [badge, setBadge] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [recovery, setRecovery] = useState(() =>
    window.location.hash.includes('type=recovery'));
  // Public Urdu Designer: #urdu-designer (or ?designer) opens the designer
  // directly with NO login gate, so anyone can create and download.
  const isPublicDesigner = () =>
    window.location.hash.includes('urdu-designer')
    || new URLSearchParams(window.location.search).has('designer');
  const [publicDesigner, setPublicDesigner] = useState(isPublicDesigner);
  useEffect(() => {
    const onHash = () => setPublicDesigner(isPublicDesigner());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const t = dictionaries[lang];

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem('daily-hisab-lang', l);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const refreshBadges = useCallback(async () => {
    if (!supabase) return;
    const { count } = await supabase.from('reminders')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending').lte('due_date', todayISO());
    setBadge(count ?? 0);
  }, []);

  useEffect(() => {
    if (!supabase || !session) { setProfile(null); return; }
    (async () => {
      const uid = session.user.id;
      const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
      if (data) {
        setProfile(data as Profile);
        if (!localStorage.getItem('daily-hisab-lang')) setLang((data as Profile).language);
      } else {
        // Trigger normally creates this; create as fallback (e.g. older accounts).
        const { data: created } = await supabase.from('profiles')
          .insert({ id: uid, full_name: (session.user.user_metadata?.full_name as string) || '' })
          .select().single();
        if (created) setProfile(created as Profile);
      }
      refreshBadges();
    })();
  }, [session, refreshBadges, setLang]);

  if (publicDesigner && !recovery) {
    const publicCtx: Ctx = {
      t, lang, setLang, currency: 'PKR', profile: null,
      setProfile: () => undefined, userId: session?.user.id ?? '',
      go: () => undefined, refreshBadges: () => undefined,
    };
    return (
      <div dir={lang === 'ur' ? 'rtl' : 'ltr'} className="min-h-screen bg-green-50/60">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-green-100 bg-white/95 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="h-9 w-9 shrink-0 rounded-lg" />
            <div className="whitespace-nowrap text-[15px] font-extrabold text-green-900">{t.urduDesigner}</div>
          </div>
          <div className="inline-flex shrink-0 overflow-hidden rounded-full border border-green-200 text-xs font-semibold">
            <button onClick={() => setLang('ur')} className={`px-2.5 py-1 ${lang === 'ur' ? 'bg-green-700 text-white' : 'text-green-800'}`}>اردو</button>
            <button onClick={() => setLang('en')} className={`px-2.5 py-1 ${lang === 'en' ? 'bg-green-700 text-white' : 'text-green-800'}`}>EN</button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl p-4 pb-16 sm:p-6">
          <UrduDesigner ctx={publicCtx} />
          <footer className="mt-10 border-t border-green-100 pt-4 text-center text-xs text-slate-400">
            Daily Hisab — Your Money. Your Records. One Place. · by <span className="font-bold text-green-800">Muhammad Adeel Ubaid</span>
          </footer>
        </main>
      </div>
    );
  }

  if (!isSupabaseConfigured) {
    return (
      <div dir={lang === 'ur' ? 'rtl' : 'ltr'} className="flex min-h-screen items-center justify-center bg-gradient-to-b from-green-700 to-green-900 p-4">
        <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
          <div className="mb-4 text-center">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="mx-auto mb-3 h-16 w-16 rounded-2xl shadow" />
            <h1 className="text-2xl font-extrabold text-green-900">Daily Hisab</h1>
            <p className="mt-1 text-sm text-slate-500">{t.tagline}</p>
          </div>
          <h2 className="mb-2 font-bold">{t.setupTitle}</h2>
          <p className="mb-3 text-sm text-slate-600">{t.setupBody}</p>
          <pre dir="ltr" className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-left text-xs text-green-200">
{`VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-publishable-key`}
          </pre>
          <p className="mt-3 text-xs text-slate-500">{t.setupNote}</p>
          <div className="mt-5 inline-flex overflow-hidden rounded-full border border-green-200 text-sm font-semibold">
            <button onClick={() => setLang('ur')} className={`px-4 py-1.5 ${lang === 'ur' ? 'bg-green-700 text-white' : 'text-green-800'}`}>اردو</button>
            <button onClick={() => setLang('en')} className={`px-4 py-1.5 ${lang === 'en' ? 'bg-green-700 text-white' : 'text-green-800'}`}>English</button>
          </div>
        </div>
      </div>
    );
  }

  if (!authReady) return <div className="p-6"><Loading t={t} /></div>;
  if (recovery) return <Auth t={t} lang={lang} setLang={setLang} recovery onRecoveryDone={() => setRecovery(false)} />;
  if (!session) return <Auth t={t} lang={lang} setLang={setLang} />;

  const ctx: Ctx = {
    t, lang, setLang,
    currency: profile?.currency || 'PKR',
    profile, setProfile,
    userId: session.user.id,
    go: (p: Page) => { setPage(p); setMoreOpen(false); },
    refreshBadges,
  };

  const nav: { page: Page; label: string; icon: typeof LayoutDashboard }[] = [
    { page: 'dashboard', label: t.dashboard, icon: LayoutDashboard },
    { page: 'committees', label: t.committees, icon: Users },
    { page: 'udhaar', label: t.udhaar, icon: HandCoins },
    { page: 'cashbook', label: t.cashbook, icon: Wallet },
    { page: 'expenses', label: t.expenses, icon: ReceiptText },
    { page: 'reminders', label: t.reminders, icon: BellRing },
    { page: 'shop', label: t.shop, icon: Store },
    { page: 'stock', label: t.stock, icon: Boxes },
    { page: 'invoices', label: t.invoices, icon: FileText },
    { page: 'slip', label: t.slip, icon: ScrollText },
    { page: 'loans', label: t.loans, icon: Landmark },
    { page: 'rent', label: t.rent, icon: Building2 },
    { page: 'bills', label: t.bills, icon: Zap },
    { page: 'crm', label: t.crm, icon: ContactRound },
    { page: 'urduDesigner', label: t.urduDesigner, icon: PenTool },
    { page: 'settings', label: t.settings, icon: SettingsIcon },
  ];
  const pageTitle = nav.find((n) => n.page === page)?.label ?? '';

  const navButton = (n: (typeof nav)[number], mobile: boolean) => (
    <button key={n.page} onClick={() => { setPage(n.page); setMoreOpen(false); }}
      className={mobile
        ? `relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold leading-tight ${page === n.page ? 'text-green-700' : 'text-slate-500'}`
        : `relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${page === n.page ? 'bg-green-700 text-white shadow-sm' : 'text-slate-600 hover:bg-green-50'}`}>
      <n.icon size={mobile ? 21 : 19} />
      <span className={mobile ? 'max-w-full truncate whitespace-nowrap' : ''}>{n.label}</span>
      {n.page === 'reminders' && badge > 0 && (
        <span className={`absolute flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ${mobile ? 'top-0.5 ltr:right-1/4 rtl:left-1/4' : 'ltr:right-3 rtl:left-3'}`}>
          {badge}
        </span>
      )}
    </button>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-green-100 bg-white p-4 lg:flex">
        <div className="mb-6 flex items-center gap-3 px-1">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="h-11 w-11 rounded-xl" />
          <div>
            <div className="font-extrabold leading-tight text-green-900">Daily Hisab</div>
            <div className="text-[11px] leading-tight text-slate-500">{t.tagline}</div>
          </div>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto pe-1">{nav.map((n) => navButton(n, false))}</nav>
        <div className="mt-auto space-y-3 border-t border-slate-100 pt-4">
          <p className="px-1 text-[11px] text-slate-400">Daily Hisab by <span className="font-bold text-green-800">Muhammad Adeel Ubaid</span></p>
          <div className="px-1 text-sm">
            <div className="truncate font-bold">{profile?.full_name || session.user.email}</div>
            <div className="truncate text-xs text-slate-400" dir="ltr">{session.user.email}</div>
          </div>
          <div className="flex items-center justify-between px-1">
            <div className="inline-flex overflow-hidden rounded-full border border-green-200 text-xs font-semibold">
              <button onClick={() => setLang('ur')} className={`px-3 py-1 ${lang === 'ur' ? 'bg-green-700 text-white' : 'text-green-800'}`}>اردو</button>
              <button onClick={() => setLang('en')} className={`px-3 py-1 ${lang === 'en' ? 'bg-green-700 text-white' : 'text-green-800'}`}>EN</button>
            </div>
            <button onClick={() => supabase?.auth.signOut()}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:underline">
              <LogOut size={16} />{t.signOut}
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Mobile / tablet top bar */}
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-green-100 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="h-9 w-9 shrink-0 rounded-lg" />
            <div className="whitespace-nowrap text-[15px] font-extrabold text-green-900">Daily Hisab</div>
          </div>
          <div className="flex items-center gap-2">
            <InstallAppButton t={t} variant="header" />
            <div className="inline-flex shrink-0 overflow-hidden rounded-full border border-green-200 text-xs font-semibold">
              <button onClick={() => setLang('ur')} className={`px-2.5 py-1 ${lang === 'ur' ? 'bg-green-700 text-white' : 'text-green-800'}`}>اردو</button>
              <button onClick={() => setLang('en')} className={`px-2.5 py-1 ${lang === 'en' ? 'bg-green-700 text-white' : 'text-green-800'}`}>EN</button>
            </div>
            <button onClick={() => supabase?.auth.signOut()} aria-label={t.signOut} className="shrink-0 text-red-600"><LogOut size={19} /></button>
          </div>
        </header>

        {/* Mobile section bar: all sections, horizontally scrollable, under the header */}
        <div className="flex gap-2 overflow-x-auto border-b border-green-100 bg-white/95 px-3 py-2 backdrop-blur lg:hidden"
          style={{ scrollbarWidth: 'none' }}>
          {nav.map((n) => (
            <button key={n.page} onClick={() => { setPage(n.page); setMoreOpen(false); }}
              className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${page === n.page ? 'bg-green-700 text-white shadow-sm' : 'bg-green-50 text-green-900'}`}>
              <n.icon size={15} />
              <span>{n.label}</span>
              {n.page === 'reminders' && badge > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-6xl p-4 pb-32 sm:p-6 lg:pb-8">
          <h1 className="mb-4 text-xl font-extrabold text-slate-800">{pageTitle}</h1>
          {page === 'dashboard' && <Dashboard ctx={ctx} />}
          {page === 'committees' && <Committees ctx={ctx} />}
          {page === 'udhaar' && <Udhaar ctx={ctx} />}
          {page === 'cashbook' && <CashBook ctx={ctx} />}
          {page === 'expenses' && <Expenses ctx={ctx} />}
          {page === 'reminders' && <Reminders ctx={ctx} />}
          {page === 'shop' && <Shop ctx={ctx} />}
          {page === 'stock' && <Stock ctx={ctx} />}
          {page === 'invoices' && <Invoices ctx={ctx} />}
          {page === 'slip' && <Slip ctx={ctx} />}
          {page === 'loans' && <Loans ctx={ctx} />}
          {page === 'rent' && <Rent ctx={ctx} />}
          {page === 'bills' && <Bills ctx={ctx} />}
          {page === 'crm' && <Crm ctx={ctx} />}
          {page === 'urduDesigner' && <UrduDesigner ctx={ctx} />}
          {page === 'settings' && <Settings ctx={ctx} />}
          <footer className="mt-10 border-t border-green-100 pt-4 text-center text-xs text-slate-400">
            Daily Hisab — Your Money. Your Records. One Place. · by <span className="font-bold text-green-800">Muhammad Adeel Ubaid</span>
          </footer>
        </main>

        {/* Mobile bottom navigation: first 4 + More sheet for the rest.
            Hidden on Urdu Designer so its toolbars are never covered;
            the section chip bar at the top still navigates. */}
        {moreOpen && page !== 'urduDesigner' && (
          <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMoreOpen(false)}>
            <div className="absolute inset-x-2 bottom-32 rounded-2xl bg-white p-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}>
              <div className="grid grid-cols-4 gap-1">
                {nav.slice(4).map((n) => navButton(n, true))}
              </div>
            </div>
          </div>
        )}
        {page !== 'urduDesigner' && (
        <nav className="fixed inset-x-2 bottom-14 z-40 flex rounded-2xl border border-green-100 bg-white/95 shadow-lg backdrop-blur lg:hidden">
          {nav.slice(0, 4).map((n) => navButton(n, true))}
          <button onClick={() => setMoreOpen((v) => !v)}
            className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold leading-tight ${nav.slice(4).some((n) => n.page === page) ? 'text-green-700' : 'text-slate-500'}`}>
            <LayoutGrid size={21} />
            <span className="max-w-full truncate whitespace-nowrap">{t.more}</span>
            {badge > 0 && (
              <span className="absolute top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ltr:right-1/4 rtl:left-1/4">
                {badge}
              </span>
            )}
          </button>
        </nav>
        )}
      </div>
    </div>
  );
}
