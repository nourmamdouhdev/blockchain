import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText, saveSession } from '../api.js';
import { controlClass, Field, Notice, Panel, Shell } from '../components/Shell.jsx';

export function HomePage() {
  return (
    <Shell>
      <section className="grid items-center gap-8 md:grid-cols-[1.3fr_0.7fr]">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-pine">Blockchain-based voting prototype</p>
          <h1 className="mt-3 max-w-xl font-display text-5xl leading-[1.05] md:text-6xl">
            One ballot. A public record. A receipt you can check.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink/80">
            Sign in with your national ID and a one-time code. The ballot box is a smart contract. The database never
            stores who you voted for.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link className="rounded-full bg-pine px-5 py-3 text-white no-underline" to="/login">
              Vote
            </Link>
            <Link className="rounded-full border border-line bg-card px-5 py-3 no-underline" to="/verify">
              Check a receipt
            </Link>
          </div>
        </div>
        <ol className="space-y-3 rounded-3xl border border-line bg-card p-6">
          {['Confirm your identity', 'Choose one candidate', 'Keep the transaction receipt', 'Match it on the ledger'].map(
            (step, index) => (
              <li key={step} className="flex gap-3">
                <span className="font-display text-2xl text-pine">{index + 1}</span>
                <span className="pt-1">{step}</span>
              </li>
            ),
          )}
        </ol>
      </section>
    </Shell>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', nationalId: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await api.post('/auth/register', form);
      navigate('/login');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Shell>
      <Panel title="Create a voter account" eyebrow="Registration">
        <form className="max-w-lg" onSubmit={onSubmit}>
          <Field label="Full name">
            <input className={controlClass} value={form.fullName} onChange={(event) => set('fullName', event.target.value)} required />
          </Field>
          <Field label="National ID">
            <input className={controlClass} inputMode="numeric" value={form.nationalId} onChange={(event) => set('nationalId', event.target.value)} required />
          </Field>
          <Field label="Email">
            <input className={controlClass} type="email" value={form.email} onChange={(event) => set('email', event.target.value)} required />
          </Field>
          <Field label="Password">
            <input className={controlClass} type="password" value={form.password} onChange={(event) => set('password', event.target.value)} required />
          </Field>
          {error && <Notice tone="seal">{error}</Notice>}
          <button className="mt-4 rounded-full bg-pine px-5 py-3 text-white" disabled={pending} type="submit">
            {pending ? 'Creating account…' : 'Create account'}
          </button>
        </form>
      </Panel>
    </Shell>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ nationalId: '', password: '' });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const response = await api.post('/auth/login', form);
      sessionStorage.setItem('pending_login', JSON.stringify({ nationalId: form.nationalId, devOtp: response.data.devOtp || '' }));
      navigate('/otp');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Shell>
      <Panel title="Sign in" eyebrow="Identity">
        <form className="max-w-lg" onSubmit={onSubmit}>
          <Field label="National ID">
            <input className={controlClass} inputMode="numeric" value={form.nationalId} onChange={(event) => setForm({ ...form, nationalId: event.target.value })} required />
          </Field>
          <Field label="Password">
            <input className={controlClass} type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
          </Field>
          {error && <Notice tone="seal">{error}</Notice>}
          <button className="mt-4 rounded-full bg-pine px-5 py-3 text-white" disabled={pending} type="submit">
            {pending ? 'Checking…' : 'Send one-time code'}
          </button>
          <p className="mt-4 text-sm">
            New voter? <Link to="/register">Create an account</Link>
          </p>
        </form>
      </Panel>
    </Shell>
  );
}

export function OtpPage() {
  const navigate = useNavigate();
  const pending = JSON.parse(sessionStorage.getItem('pending_login') || '{}');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.post('/auth/verify-otp', { nationalId: pending.nationalId, code });
      saveSession(response.data);
      sessionStorage.removeItem('pending_login');
      navigate(response.data.user.role === 'admin' ? '/admin' : '/elections');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <Panel title="Enter the code" eyebrow="One-time password">
        <form className="max-w-lg" onSubmit={onSubmit}>
          {pending.devOtp && (
            <div className="mb-4">
              <Notice tone="moss">Development code: {pending.devOtp}. This appears only when email delivery is not configured.</Notice>
            </div>
          )}
          <Field label="6-digit code">
            <input className={controlClass} inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} required />
          </Field>
          {error && <Notice tone="seal">{error}</Notice>}
          <button className="mt-4 rounded-full bg-pine px-5 py-3 text-white" disabled={busy} type="submit">
            {busy ? 'Checking…' : 'Continue'}
          </button>
        </form>
      </Panel>
    </Shell>
  );
}
