import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import type { Dict } from '../lib/i18n';
import type { Lang } from '../types';
import { Btn, ErrorBox, Field } from '../components/ui';

export default function Auth({ t, lang, setLang, recovery = false, onRecoveryDone }: {
  t: Dict; lang: Lang; setLang: (l: Lang) => void;
  recovery?: boolean; onRecoveryDone?: () => void;
}) {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (recovery) {
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) throw err;
        setNotice(t.passwordUpdated);
        window.history.replaceState(null, '', window.location.pathname);
        onRecoveryDone?.();
      } else if (mode === 'forgot') {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        });
        if (err) throw err;
        setNotice(t.resetLinkSent);
      } else if (mode === 'up') {
        const { data, error: err } = await supabase.auth.signUp({
          email, password, options: { data: { full_name: fullName }, emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` },
        });
        if (err) throw err;
        if (!data.session) setNotice(t.confirmEmail);
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-green-700 to-green-900 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-6 text-center">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Daily Hisab logo" className="mx-auto mb-3 h-16 w-16 rounded-2xl shadow" />
          <h1 className="text-2xl font-extrabold text-green-900">Daily Hisab</h1>
          <p className="mt-1 text-sm text-slate-500">{t.tagline}</p>
          <div className="mt-4 inline-flex overflow-hidden rounded-full border border-green-200 text-sm font-semibold">
            <button onClick={() => setLang('ur')} className={`px-4 py-1.5 ${lang === 'ur' ? 'bg-green-700 text-white' : 'text-green-800'}`}>اردو</button>
            <button onClick={() => setLang('en')} className={`px-4 py-1.5 ${lang === 'en' ? 'bg-green-700 text-white' : 'text-green-800'}`}>English</button>
          </div>
        </div>
        <h2 className="mb-4 text-center text-lg font-bold">
          {recovery || mode === 'forgot' ? t.resetPassword : mode === 'in' ? t.welcomeBack : t.createYourAccount}
        </h2>
        <form onSubmit={submit} className="space-y-3">
          {!recovery && mode === 'up' && (
            <Field label={t.fullName}>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
            </Field>
          )}
          {!recovery && (
            <Field label={t.email}>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" dir="ltr" />
            </Field>
          )}
          {(recovery || mode !== 'forgot') && (
            <Field label={recovery ? t.newPassword : t.password}>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6}
                autoComplete={mode === 'in' && !recovery ? 'current-password' : 'new-password'} dir="ltr" />
            </Field>
          )}
          {error && <ErrorBox message={error} />}
          {notice && <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</div>}
          <Btn type="submit" disabled={busy} className="w-full py-2.5">
            {recovery ? t.setNewPassword : mode === 'forgot' ? t.sendResetLink : mode === 'in' ? t.signIn : t.signUp}
          </Btn>
        </form>
        {!recovery && mode === 'in' && (
          <button onClick={() => { setMode('forgot'); setError(''); setNotice(''); }}
            className="mt-3 w-full text-center text-sm font-semibold text-green-700 hover:underline">
            {t.forgotPassword}
          </button>
        )}
        {!recovery && (
          <button onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(''); setNotice(''); }}
            className="mt-4 w-full text-center text-sm font-semibold text-green-700 hover:underline">
            {mode === 'forgot' ? t.backToSignIn : mode === 'in' ? t.noAccount : t.haveAccount}
          </button>
        )}
        <p className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
          Daily Hisab by <span className="font-bold text-green-800">Muhammad Adeel Ubaid</span>
        </p>
      </div>
    </div>
  );
}
