import { useEffect, useState } from 'react';
import {
  ArrowDownCircle, ArrowUpCircle, BellRing, Boxes, Building2, ContactRound, FileText,
  HandCoins, Landmark, PenTool, ReceiptText, ScrollText, Settings as SettingsIcon, Store, Users, Wallet, Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { currentMonthKey, fmtDate, isOverdue, isToday, money, todayISO } from '../lib/format';
import type { CashbookEntry, Expense, Invoice, InvoiceItem, Page, Product, Reminder, UdhaarTransaction } from '../types';
import { invoiceTotals } from './Invoices';
import { Badge, Card, Empty, ErrorBox, Loading } from '../components/ui';

interface Activity { id: string; label: string; date: string; amount: number; positive: boolean }

export default function Dashboard({ ctx }: { ctx: Ctx }) {
  const { t, currency } = ctx;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receivable, setReceivable] = useState(0);
  const [cash, setCash] = useState(0);
  const [monthExp, setMonthExp] = useState(0);
  const [committees, setCommittees] = useState(0);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [overdueUdhaar, setOverdueUdhaar] = useState<(UdhaarTransaction & { customerName: string })[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [lowStock, setLowStock] = useState(0);
  const [unpaidInvoices, setUnpaidInvoices] = useState(0);

  useEffect(() => {
    (async () => {
      if (!supabase) return;
      try {
        const [ud, cb, ex, cm, rm, cu] = await Promise.all([
          supabase.from('udhaar_transactions').select('*').order('txn_date', { ascending: false }),
          supabase.from('cashbook_entries').select('*').order('entry_date', { ascending: false }),
          supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
          supabase.from('committees').select('id,status'),
          supabase.from('reminders').select('*').eq('status', 'pending').order('due_date'),
          supabase.from('customers').select('id,name'),
        ]);
        for (const r of [ud, cb, ex, cm, rm, cu]) if (r.error) throw r.error;
        const udRows = (ud.data ?? []) as UdhaarTransaction[];
        const cbRows = (cb.data ?? []) as CashbookEntry[];
        const exRows = (ex.data ?? []) as Expense[];
        const names = new Map((cu.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]));

        setReceivable(udRows.reduce((s, r) => s + (r.type === 'given' ? Number(r.amount) : -Number(r.amount)), 0));
        setCash((ctx.profile?.opening_balance ?? 0) +
          cbRows.reduce((s, r) => s + (r.type === 'cash_in' ? Number(r.amount) : -Number(r.amount)), 0));
        setMonthExp(exRows.filter((r) => r.expense_date.startsWith(currentMonthKey()))
          .reduce((s, r) => s + Number(r.amount), 0));
        setCommittees((cm.data ?? []).filter((c: { status: string }) => c.status === 'active').length);
        setReminders((rm.data ?? []) as Reminder[]);
        setOverdueUdhaar(udRows
          .filter((r) => r.type === 'given' && r.due_date && isOverdue(r.due_date))
          .map((r) => ({ ...r, customerName: names.get(r.customer_id) ?? '' })));

        const acts: Activity[] = [
          ...udRows.slice(0, 8).map((r) => ({
            id: `u${r.id}`, date: r.txn_date, amount: Number(r.amount), positive: r.type === 'received',
            label: `${t.udhaar} · ${names.get(r.customer_id) ?? ''} · ${r.type === 'given' ? t.given : t.received}`,
          })),
          ...cbRows.slice(0, 8).map((r) => ({
            id: `c${r.id}`, date: r.entry_date, amount: Number(r.amount), positive: r.type === 'cash_in',
            label: `${t.cashbook} · ${r.description || r.category || (r.type === 'cash_in' ? t.cashIn : t.cashOut)}`,
          })),
          ...exRows.slice(0, 8).map((r) => ({
            id: `e${r.id}`, date: r.expense_date, amount: Number(r.amount), positive: false,
            label: `${t.expenses} · ${r.description || r.category}`,
          })),
        ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
        setActivity(acts);

        // Phase 2 cards — tolerant if 002_phase2.sql has not run yet.
        try {
          const [pr, inv, it] = await Promise.all([
            supabase.from('products').select('stock_qty,low_stock_alert'),
            supabase.from('invoices').select('*').in('status', ['unpaid', 'overdue']),
            supabase.from('invoice_items').select('*'),
          ]);
          if (!pr.error) {
            setLowStock(((pr.data ?? []) as Pick<Product, 'stock_qty' | 'low_stock_alert'>[])
              .filter((x) => Number(x.stock_qty) <= Number(x.low_stock_alert)).length);
          }
          if (!inv.error && !it.error) {
            const allItems = (it.data ?? []) as InvoiceItem[];
            setUnpaidInvoices(((inv.data ?? []) as Invoice[]).reduce(
              (sum, i) => sum + invoiceTotals(i, allItems.filter((x) => x.invoice_id === i.id)).total, 0));
          }
        } catch { /* Phase 2 tables not installed yet */ }
      } catch (err) {
        setError(err instanceof Error ? err.message : t.error);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <Loading t={t} />;
  const overdueCount = reminders.filter((r) => isOverdue(r.due_date)).length;
  const todayCount = reminders.filter((r) => isToday(r.due_date)).length;

  const cards = [
    { label: t.totalReceivable, value: money(receivable, currency), icon: HandCoins, page: 'udhaar' as const },
    { label: t.cashBalance, value: money(cash, currency), icon: Wallet, page: 'cashbook' as const },
    { label: t.monthExpenses, value: money(monthExp, currency), icon: ArrowDownCircle, page: 'expenses' as const },
    { label: t.activeCommittees, value: String(committees), icon: Users, page: 'committees' as const },
    { label: t.pendingReminders, value: String(reminders.length), icon: BellRing, page: 'reminders' as const },
    { label: t.lowStockItems, value: String(lowStock), icon: Boxes, page: 'stock' as const },
    { label: t.unpaidInvoices, value: money(unpaidInvoices, currency), icon: FileText, page: 'invoices' as const },
  ];

  const sections: { page: Page; label: string; icon: typeof Users }[] = [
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

  return (
    <div className="space-y-4">
      {error && <ErrorBox message={error} />}
      {/* All sections at the top — tap a card to open that section */}
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
        {sections.map((sec) => (
          <button key={sec.page} onClick={() => ctx.go(sec.page)} className="text-center">
            <Card className="flex h-full min-h-24 flex-col items-center justify-center gap-2 !p-3 transition hover:border-green-300 hover:shadow">
              <span className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-green-100 text-green-800">
                <sec.icon size={22} />
                {sec.page === 'reminders' && reminders.length > 0 && (
                  <span className="absolute -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ltr:-right-1.5 rtl:-left-1.5">
                    {reminders.length}
                  </span>
                )}
              </span>
              <span className="text-xs font-bold leading-tight text-slate-700">{sec.label}</span>
            </Card>
          </button>
        ))}
      </div>
      {(overdueCount > 0 || todayCount > 0) && (
        <button onClick={() => ctx.go('reminders')}
          className="flex w-full items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-start text-sm font-semibold text-amber-800">
          <BellRing size={18} />
          {overdueCount > 0 && <span>{t.overdue}: {overdueCount}</span>}
          {todayCount > 0 && <span>{t.dueToday}: {todayCount}</span>}
        </button>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {cards.map((c) => (
          <button key={c.label} onClick={() => ctx.go(c.page)} className="text-start">
            <Card className="h-full transition hover:border-green-300 hover:shadow">
              <c.icon className="mb-2 text-green-700" size={22} />
              <div className="text-lg font-extrabold text-slate-800">{c.value}</div>
              <div className="text-xs text-slate-500">{c.label}</div>
            </Card>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 font-bold">{t.recentActivity}</h3>
          {activity.length === 0 ? <Empty text={t.nothingYet} /> : (
            <ul className="divide-y divide-slate-100">
              {activity.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{a.label}</span>
                    <span className="text-xs text-slate-400">{fmtDate(a.date)}</span>
                  </span>
                  <span className={`flex items-center gap-1 font-bold ${a.positive ? 'text-green-700' : 'text-red-600'}`}>
                    {a.positive ? <ArrowUpCircle size={15} /> : <ArrowDownCircle size={15} />}
                    {money(a.amount, currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-bold">{t.upcomingReminders}</h3>
              <button onClick={() => ctx.go('reminders')} className="text-sm font-semibold text-green-700 hover:underline">{t.viewAll}</button>
            </div>
            {reminders.length === 0 ? <Empty text={t.nothingYet} /> : (
              <ul className="divide-y divide-slate-100">
                {reminders.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.title}</span>
                      <span className="text-xs text-slate-400">{fmtDate(r.due_date)}{r.related_name ? ` · ${r.related_name}` : ''}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      {r.amount != null && <span className="font-bold">{money(Number(r.amount), currency)}</span>}
                      {isOverdue(r.due_date) ? <Badge tone="red">{t.overdue}</Badge>
                        : isToday(r.due_date) ? <Badge tone="amber">{t.dueToday}</Badge> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-bold">{t.overdueUdhaar}</h3>
              <button onClick={() => ctx.go('udhaar')} className="text-sm font-semibold text-green-700 hover:underline">{t.viewAll}</button>
            </div>
            {overdueUdhaar.length === 0 ? <Empty text={t.nothingYet} /> : (
              <ul className="divide-y divide-slate-100">
                {overdueUdhaar.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span><span className="block font-medium">{r.customerName}</span>
                      <span className="text-xs text-red-500">{t.dueDate}: {fmtDate(r.due_date)} ({todayISO()})</span></span>
                    <span className="font-bold text-red-600">{money(Number(r.amount), currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
