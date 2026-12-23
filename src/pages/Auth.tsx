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
  const [googleBusy, setGoogleBusy] = useState(false);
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

  const signInWithGoogle = async () => {
    if (!supabase) return;
    setGoogleBusy(true); setError(''); setNotice('');
    try {
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` },
      });
      if (err) throw err;
      // On success the browser leaves for Google and returns to redirectTo
      // with the session in the URL hash, which supabase-js picks up.
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
      setGoogleBusy(false);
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
          <Btn type="submit" disabled={busy || googleBusy} className="w-full py-2.5">
            {recovery ? t.setNewPassword : mode === 'forgot' ? t.sendResetLink : mode === 'in' ? t.signIn : t.signUp}
          </Btn>
        </form>
        {!recovery && mode !== 'forgot' && (
          <>
            <div className="my-4 flex items-center gap-3 text-xs font-semibold text-slate-400">
              <span className="h-px flex-1 bg-slate-200" />
              {t.orDivider}
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <button type="button" onClick={signInWithGoogle} disabled={busy || googleBusy}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white py-2.5 font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">
              <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
                <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
                <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
                <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
                <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
              </svg>
              {googleBusy ? t.connectingGoogle : t.continueWithGoogle}
            </button>
          </>
        )}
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
