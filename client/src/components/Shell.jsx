import { Link, NavLink } from 'react-router-dom';
import { loadSession, saveSession } from '../api.js';

export function Shell({ children }) {
  const session = loadSession();
  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-6 md:px-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <Link to="/" className="no-underline">
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-pine">Institutional election</p>
          <p className="font-display text-3xl text-ink">Ledger Ballot</p>
        </Link>
        <nav className="flex flex-wrap items-center gap-2 text-sm">
          <NavLink className={navClass} to="/elections">
            Elections
          </NavLink>
          <NavLink className={navClass} to="/verify">
            Verify receipt
          </NavLink>
          <NavLink className={navClass} to="/audit">
            Audit tally
          </NavLink>
          {session?.user?.role === 'admin' && (
            <NavLink className={navClass} to="/admin">
              Admin
            </NavLink>
          )}
          {session ? (
            <button
              className="rounded-full border border-line bg-card px-4 py-2"
              onClick={() => {
                saveSession(null);
                window.location.assign('/');
              }}
              type="button"
            >
              Sign out
            </button>
          ) : (
            <Link className="rounded-full bg-pine px-4 py-2 text-white no-underline" to="/login">
              Sign in
            </Link>
          )}
        </nav>
      </header>
      {children}
    </div>
  );
}

function navClass({ isActive }) {
  return `rounded-full px-4 py-2 no-underline ${isActive ? 'bg-sand text-ink' : 'text-ink/80'}`;
}

export function Panel({ title, eyebrow, children, action }) {
  return (
    <section className="rounded-3xl border border-line bg-card p-6 shadow-[0_20px_50px_rgba(26,35,50,0.04)]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          {eyebrow && <p className="text-xs uppercase tracking-[0.18em] text-gold">{eyebrow}</p>}
          <h1 className="font-display text-4xl leading-tight">{title}</h1>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, children }) {
  return (
    <label className="mb-4 block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

export const controlClass =
  'w-full rounded-2xl border border-line bg-paper px-4 py-3 outline-none';

export function Notice({ tone = 'sand', children }) {
  const tones = {
    sand: 'bg-sand text-ink',
    moss: 'bg-moss text-pine',
    seal: 'bg-red-50 text-seal',
  };
  return <p className={`rounded-2xl px-4 py-3 text-sm ${tones[tone]}`}>{children}</p>;
}

export function StatusPill({ status }) {
  return <span className="rounded-full bg-sand px-3 py-1 text-xs font-medium uppercase tracking-wide">{status}</span>;
}
