import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function CustomerResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setError('Customer authentication is not configured.');
      return;
    }
    let mounted = true;
    const params = new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search);
    const urlError = params.get('error_description') || params.get('error');
    if (urlError) {
      setError(decodeURIComponent(urlError.replace(/\+/g, ' ')));
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' && session) setReady(true);
    });
    void supabase.auth.getSession().then(({ data: sessionData, error: sessionError }) => {
      if (!mounted) return;
      if (sessionData.session) setReady(true);
      else if (sessionError) setError('The recovery link is invalid or has expired.');
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return toast.error('Use at least 8 characters with a letter and number.');
    }
    if (password !== confirmPassword) return toast.error('Passwords do not match.');
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) return toast.error(updateError.message);
    await supabase.auth.signOut();
    setComplete(true);
    window.history.replaceState({}, '', '/account/reset-password');
  };

  if (complete) {
    return <main className="container-x max-w-md py-12"><div className="rounded-3xl border bg-card p-8 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" /><h1 className="mt-3 text-xl font-black">Password updated</h1><p className="mt-2 text-sm text-muted-foreground">Your recovery session has been closed. Sign in with your new password.</p><button onClick={() => navigate('/account')} className="mt-5 h-11 w-full rounded-xl bg-maroon font-bold text-maroon-foreground">Return to customer sign in</button></div></main>;
  }

  return (
    <main className="container-x max-w-md py-12">
      <div className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
        <KeyRound className="h-9 w-9 text-primary" />
        <h1 className="mt-3 text-2xl font-black">Choose a new password</h1>
        {error ? <div className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}<Link to="/account" className="mt-3 block font-bold underline">Request a new recovery email</Link></div> : !ready ? <div className="mt-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block space-y-1"><span className="text-xs font-semibold">New password</span><span className="relative block"><input className="h-11 w-full rounded-xl border bg-background px-3 pr-11 text-sm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required /><button type="button" onClick={() => setShowPassword(value => !value)} className="absolute inset-y-0 right-0 px-3" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></span></label>
            <label className="block space-y-1"><span className="text-xs font-semibold">Confirm password</span><input className="h-11 w-full rounded-xl border bg-background px-3 text-sm" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required /></label>
            <button disabled={busy} className="flex h-11 w-full items-center justify-center rounded-xl bg-maroon font-bold text-maroon-foreground disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Update password'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
