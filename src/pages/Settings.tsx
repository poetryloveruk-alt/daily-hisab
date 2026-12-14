import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/ctx';
import { num } from '../lib/format';
import type { Lang, Profile } from '../types';
import { Btn, Card, ErrorBox, Field } from '../components/ui';
import { InstallAppCard } from '../components/InstallApp';

const CURRENCIES = ['PKR', 'INR', 'USD', 'GBP', 'EUR', 'AED', 'SAR', 'CAD', 'AUD'];

export default function Settings({ ctx }: { ctx: Ctx }) {
  const { t } = ctx;
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('PKR');
  const [language, setLanguage] = useState<Lang>(ctx.lang);
  const [opening, setOpening] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (ctx.profile) {
      setFullName(ctx.profile.full_name);
      setPhone(ctx.profile.phone);
      setCurrency(ctx.profile.currency);
      setLanguage(ctx.profile.language);
      setOpening(String(ctx.profile.opening_balance ?? 0));
    }
  }, [ctx.profile]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setSaved(false);
    (async () => {
      try {
        if (!supabase) return;
        const patch = {
          full_name: fullName.trim(), phone: phone.trim(), currency,
          language, opening_balance: num(opening),
        };
        const { data, error: err } = await supabase.from('profiles')
          .upsert({ id: ctx.userId, ...patch }).select().single();
        if (err) throw err;
        ctx.setProfile(data as Profile);
        ctx.setLang(language);
        setSaved(true);
      } catch (err) { setError(err instanceof Error ? err.message : t.error); }
      finally { setBusy(false); }
    })();
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
    <InstallAppCard t={t} />
    <Card>
      <h3 className="mb-4 font-bold">{t.profile}</h3>
      <form onSubmit={save} className="space-y-3">
        <Field label={t.fullName}><input value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label={t.phone}><input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.currency}>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={t.language}>
            <select value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
              <option value="ur">اردو</option><option value="en">English</option>
            </select>
          </Field>
        </div>
        <Field label={`${t.openingBalance} (${t.cashbook})`}>
          <input type="number" step="any" value={opening} onChange={(e) => setOpening(e.target.value)} />
        </Field>
        {error && <ErrorBox message={error} />}
        {saved && <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{t.saved}</div>}
        <Btn type="submit" disabled={busy}>{t.save}</Btn>
      </form>
    </Card>
    </div>
  );
}
