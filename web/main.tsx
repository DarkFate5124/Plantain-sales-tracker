import {FormEvent, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  PackagePlus,
  ClipboardList,
  Users,
  Truck,
  Wallet,
  BarChart3,
  Settings,
  Menu,
  PanelLeft,
  LogOut,
  Eye,
  EyeOff,
  Sprout,
} from 'lucide-react';
import {api} from './api';
import Setup from './Setup';
import Home from './Home';
import Sell from './Sell';
import Stock from './Stock';
import Customers from './Customers';
import Orders from './Orders';
import More from './More';
import {Inventory, History} from './Records';
import {Receipts, StockHistory} from './Receipts';
import {cache} from './useLoad';
import './index.css';
const fromHash = () => nav.find(n => '#' + n[0] === location.hash)?.[0] ?? 'dashboard';

const nav = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['sales', 'Sales', ShoppingCart],
  ['inventory', 'Inventory', Boxes],
  ['purchases', 'Purchases', PackagePlus],
  ['orders', 'Orders', ClipboardList],
  ['customers', 'Customers', Users],
  ['suppliers', 'Suppliers', Truck],
  ['payments', 'Payments', Wallet],
  ['reports', 'Reports', BarChart3],
  ['settings', 'Settings', Settings],
] as const;

function App() {
  const [status, setStatus] = useState('loading');
  const [page, setPage] = useState<string>(() => fromHash());
  const [toast, setToast] = useState(false);
  const [deep, setDeep] = useState(false);
  const [error, setError] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [small, setSmall] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () =>
    api('/api/app_settings').then(
      r => setStatus(r[0].setup_done_at ? 'ready' : 'setup'),
      e => setStatus(e.status === 401 ? 'login' : 'offline'),
    );
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    let timer = 0;
    const saved = () => {
      setToast(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setToast(false), 2200);
    };
    const scroll = () => setDeep(window.scrollY > 500);
    // the phone's Back button moves between pages
    const moved = () => {
      const show = () => {
        setPage(fromHash());
        setDrawer(false);
        window.scrollTo({top: 0, behavior: 'instant'});
      };
      const d = document as any;
      d.startViewTransition ? d.startViewTransition(show) : show();
    };
    addEventListener('saved', saved);
    addEventListener('scroll', scroll, {passive: true});
    addEventListener('hashchange', moved);
    return () => {
      removeEventListener('saved', saved);
      removeEventListener('scroll', scroll);
      removeEventListener('hashchange', moved);
    };
  }, []);
  const user = localStorage.getItem('username') || 'Owner';
  const signOut = () =>
    api('/logout', {}).then(() => {
      cache.clear();
      location.hash = '';
      setStatus('login');
    });
  const go = (p: string) => {
    location.hash = p;
    setDrawer(false);
  };
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await api('/login', {username: f.get('username'), password: f.get('password')});
      localStorage.setItem('username', String(f.get('username')));
      setError('');
      await api('/api/app_settings');
      await load();
    } catch (x: any) {
      setError(
        x.message === 'Sign in first'
          ? 'The browser did not keep you signed in. Use the https address, or set LOCAL=1 on your computer.'
          : x.status
            ? x.message
            : 'No connection. Try again.',
      );
    }
    setBusy(false);
  }
  const brand = (
    <span className="flex items-center gap-2 font-extrabold">
      <Sprout className="shrink-0 text-[#A7C957]" />
      <span className={small ? 'md:hidden' : ''}>Plantain Manager</span>
    </span>
  );

  if (status !== 'ready')
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#174B35] to-[#0c2a1f] p-4">
        <div className="page w-full max-w-sm rounded-2xl bg-[#F8F8F3] p-6 shadow-2xl sm:p-8">
          <h1 className="mb-1 flex items-center gap-2 text-2xl font-extrabold text-[#174B35]">
            <Sprout />
            Plantain Manager
          </h1>
          <p className="mb-6 text-sm text-[#78847C]">Stock, sales and money in one place.</p>
          {status === 'loading' && <p>Loading…</p>}
          {status === 'offline' && (
            <button className="btn" onClick={load}>
              No connection. Try again
            </button>
          )}
          {status === 'setup' && <Setup done={load} />}
          {status === 'login' && (
            <form onSubmit={login} className="space-y-4">
              <label className="block">
                Username
                <input className="field" name="username" required autoCapitalize="none" autoComplete="username" />
              </label>
              <label className="block">
                Password
                <span className="relative block">
                  <input
                    className="field pr-12"
                    name="password"
                    type={show ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    aria-label={show ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-4"
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </span>
              </label>
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
              <button className="btn" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}
        </div>
      </main>
    );

  const stock = (part: 'inventory' | 'purchases' | 'suppliers') => <Stock key={part} part={part} />;
  return (
    <div className="min-h-screen">
      {drawer && <div className="fixed inset-0 z-20 bg-black/40 md:hidden" onClick={() => setDrawer(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-[#10382a]/90 backdrop-blur-xl p-3 text-white transition-all md:visible md:translate-x-0 ${drawer ? '' : 'invisible -translate-x-full'} ${small ? 'md:w-16' : ''}`}
      >
        <div className="p-2">{brand}</div>
        <nav className="mt-3 flex-1 overflow-y-auto">
          {nav.map(([id, label, Icon]) => (
            <button
              key={id}
              title={label}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => go(id)}
              className={`my-0.5 flex w-full items-center gap-3 rounded-md px-3 py-3 text-sm font-semibold ${page === id ? 'bg-[#3B7650] text-white' : 'text-white/70 hover:bg-white/10'}`}
            >
              <Icon size={19} className="shrink-0" />
              <span className={small ? 'md:hidden' : ''}>{label}</span>
            </button>
          ))}
        </nav>
        <button
          onClick={signOut}
          title="Sign out"
          className="flex items-center gap-3 border-t border-white/20 p-3 text-sm"
        >
          <LogOut size={19} className="shrink-0" />
          <span className={small ? 'md:hidden' : ''}>{user} · Sign out</span>
        </button>
      </aside>
      <div className={`transition-all ${small ? 'md:pl-16' : 'md:pl-64'}`}>
        <header className="sticky top-0 z-10 flex items-center gap-3 glass border-b border-white/60 px-4 py-3">
          <button aria-label="Open menu" className="md:hidden" onClick={() => setDrawer(true)}>
            <Menu />
          </button>
          <button aria-label="Collapse sidebar" className="hidden md:block" onClick={() => setSmall(!small)}>
            <PanelLeft />
          </button>
          <div className="flex-1">
            <h1 className="font-extrabold">{nav.find(n => n[0] === page)?.[1]}</h1>
            <p className="text-xs text-[#78847C]">
              {new Date().toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'})}
            </p>
          </div>
          <span
            aria-label={user}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#A7C957] font-extrabold uppercase text-[#174B35]"
          >
            {user[0]}
          </span>
        </header>
        <main key={page} className="page mx-auto max-w-5xl p-4 pb-28 md:px-8 md:pb-10">
          {page === 'dashboard' && <Home go={go} />}
          {page === 'sales' && (
            <div className="mx-auto max-w-xl">
              <Sell />
              <Receipts />
            </div>
          )}
          {page === 'inventory' && (
            <>
              <Inventory />
              {stock('inventory')}
              <StockHistory />
            </>
          )}
          {page === 'purchases' && (
            <>
              {stock('purchases')}
              <History kind="purchases" />
            </>
          )}
          {page === 'suppliers' && (
            <>
              {stock('suppliers')}
              <History kind="suppliers" />
            </>
          )}
          {page === 'orders' && (
            <>
              <Orders />
              <History kind="orders" />
            </>
          )}
          {page === 'customers' && <Customers />}
          {(page === 'payments' || page === 'reports' || page === 'settings') && (
            <>
              <More key={page} part={page} signOut={signOut} />
              {page === 'payments' && <History kind="payments" />}
            </>
          )}
        </main>
      </div>
      {toast && (
        <div
          role="alert"
          className="glass page fixed inset-x-4 top-20 z-40 mx-auto max-w-xs rounded-full px-5 py-3 text-center font-extrabold text-[#174B35] shadow-xl"
        >
          ✓ Saved
        </div>
      )}
      {deep && (
        <button
          aria-label="Back to top"
          onClick={() => window.scrollTo({top: 0, behavior: 'smooth'})}
          className="glass fixed bottom-24 right-4 z-10 h-11 w-11 rounded-full font-bold shadow-lg md:bottom-6"
        >
          ↑
        </button>
      )}
      <nav
        aria-label="Quick menu"
        className="fixed inset-x-0 bottom-0 z-10 flex glass border-t border-white/60 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {nav
          .filter(n => ['dashboard', 'sales', 'orders', 'customers'].includes(n[0]))
          .map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => go(id)}
              className={`flex flex-1 flex-col items-center gap-1 py-2 text-xs font-semibold ${page === id ? 'text-[#174B35]' : 'text-[#78847C]'}`}
            >
              <span className={`rounded-full px-4 py-1 transition-colors ${page === id ? 'bg-[#A7C957]/40' : ''}`}>
                <Icon size={20} />
              </span>
              {label}
            </button>
          ))}
        <button
          onClick={() => setDrawer(true)}
          className="flex flex-1 flex-col items-center gap-1 py-2 text-xs font-semibold text-[#78847C]"
        >
          <span className="px-4 py-1">
            <Menu size={20} />
          </span>
          More
        </button>
      </nav>
    </div>
  );
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
createRoot(document.getElementById('root')!).render(<App />);
