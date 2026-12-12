import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, authHeaders, errorText } from '../api.js';
import { controlClass, Field, Notice, Panel, Shell, StatusPill } from '../components/Shell.jsx';

export function AdminHome() {
  const [elections, setElections] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/elections', { headers: authHeaders() })
      .then((response) => setElections(response.data))
      .catch((err) => setError(errorText(err)));
  }, []);

  return (
    <Shell>
      <Panel
        title="Election desk"
        eyebrow="Administrator"
        action={
          <Link className="rounded-full bg-pine px-4 py-2 text-white no-underline" to="/admin/elections/new">
            New election
          </Link>
        }
      >
        {error && <Notice tone="seal">{error}</Notice>}
        <div className="grid gap-3">
          {elections.map((election) => (
            <Link key={election.electionId} className="rounded-2xl border border-line p-4 no-underline" to={`/admin/elections/${election.electionId}`}>
              <span className="flex items-center justify-between gap-3">
                <span className="font-display text-2xl text-ink">{election.title}</span>
                <StatusPill status={election.status} />
              </span>
            </Link>
          ))}
          {elections.length === 0 && !error && <p>No elections yet.</p>}
        </div>
      </Panel>
    </Shell>
  );
}

export function NewElectionPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: '', description: '', startTime: '', endTime: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.post(
        '/elections',
        {
          ...form,
          startTime: new Date(form.startTime).toISOString(),
          endTime: new Date(form.endTime).toISOString(),
        },
        { headers: authHeaders() },
      );
      navigate(`/admin/elections/${response.data.electionId}`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <Panel title="Create an election" eyebrow="Setup">
        <form className="max-w-xl" onSubmit={onSubmit}>
          <Field label="Title">
            <input className={controlClass} value={form.title} onChange={(event) => set('title', event.target.value)} required />
          </Field>
          <Field label="Description">
            <textarea className={controlClass} rows="3" value={form.description} onChange={(event) => set('description', event.target.value)} />
          </Field>
          <Field label="Voting opens">
            <input className={controlClass} type="datetime-local" value={form.startTime} onChange={(event) => set('startTime', event.target.value)} required />
          </Field>
          <Field label="Voting closes">
            <input className={controlClass} type="datetime-local" value={form.endTime} onChange={(event) => set('endTime', event.target.value)} required />
          </Field>
          {error && <Notice tone="seal">{error}</Notice>}
          <button className="mt-3 rounded-full bg-pine px-5 py-3 text-white" disabled={busy} type="submit">
            {busy ? 'Creating the ballot box…' : 'Create election'}
          </button>
        </form>
      </Panel>
    </Shell>
  );
}

export function ManageElectionPage() {
  const { id } = useParams();
  const [election, setElection] = useState(null);
  const [candidate, setCandidate] = useState({ name: '', manifesto: '' });
  const [voters, setVoters] = useState('');
  const [turnout, setTurnout] = useState(null);
  const [report, setReport] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await api.get(`/elections/${id}`, { headers: authHeaders() });
    setElection(response.data);
    if (['Voting', 'Closed', 'Tallied'].includes(response.data.status)) {
      const turn = await api.get(`/elections/${id}/turnout`, { headers: authHeaders() });
      setTurnout(turn.data);
    }
    if (['Closed', 'Tallied'].includes(response.data.status)) {
      const published = await api.get(`/elections/${id}/results`, { headers: authHeaders() });
      const recon = await api.get(`/elections/${id}/reconciliation`, { headers: authHeaders() });
      setResults(published.data);
      setReport(recon.data);
    }
  }

  useEffect(() => {
    load().catch((err) => setError(errorText(err)));
  }, [id]);

  async function run(action) {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!election) {
    return (
      <Shell>
        <Panel title="Election">{error ? <Notice tone="seal">{error}</Notice> : <p>Loading…</p>}</Panel>
      </Shell>
    );
  }

  return (
    <Shell>
      <Panel title={election.title} eyebrow="Manage" action={<StatusPill status={election.status} />}>
        <p className="mb-2 break-all text-sm">Contract {election.contractAddress}</p>
        <p className="mb-4 text-sm text-ink/70">
          {new Date(election.startTime).toLocaleString()} – {new Date(election.endTime).toLocaleString()}
          {election.voterListLocked ? ' · Voter list locked' : ''}
        </p>
        {error && <div className="mb-3"><Notice tone="seal">{error}</Notice></div>}
        {info && <div className="mb-3"><Notice tone="moss">{info}</Notice></div>}

        <div className="mb-6 flex flex-wrap gap-2">
          {election.status === 'Created' && (
            <button className="rounded-full bg-ink px-4 py-2 text-white" type="button" disabled={busy} onClick={() => run(() => api.post(`/elections/${id}/registration`, {}, { headers: authHeaders() }))}>
              Begin registration
            </button>
          )}
          {election.status === 'Registration' && (
            <button className="rounded-full bg-pine px-4 py-2 text-white" type="button" disabled={busy || election.candidates.length < 2} onClick={() => run(() => api.post(`/elections/${id}/start`, {}, { headers: authHeaders() }))}>
              Start voting
            </button>
          )}
          {election.status === 'Voting' && (
            <button className="rounded-full bg-seal px-4 py-2 text-white" type="button" disabled={busy} onClick={() => run(() => api.post(`/elections/${id}/end`, {}, { headers: authHeaders() }))}>
              End voting
            </button>
          )}
          {election.status === 'Closed' && (
            <button className="rounded-full bg-pine px-4 py-2 text-white" type="button" disabled={busy} onClick={() => run(() => api.post(`/elections/${id}/publish`, {}, { headers: authHeaders() }))}>
              Publish results
            </button>
          )}
        </div>

        <h2 className="font-display text-2xl">Candidates</h2>
        <ul className="mb-3 mt-2 space-y-2">
          {election.candidates.map((item) => (
            <li key={item.candidateId} className="rounded-2xl border border-line px-4 py-3">
              <span className="font-medium">{item.name}</span>
              <span className="mt-1 block text-sm text-ink/70">{item.manifesto}</span>
            </li>
          ))}
        </ul>
        {['Created', 'Registration'].includes(election.status) && (
          <form
            className="mb-6 grid gap-3 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              run(async () => {
                await api.post(`/elections/${id}/candidates`, candidate, { headers: authHeaders() });
                setCandidate({ name: '', manifesto: '' });
                setInfo('Candidate added.');
              });
            }}
          >
            <input className={controlClass} placeholder="Name" value={candidate.name} onChange={(event) => setCandidate({ ...candidate, name: event.target.value })} required />
            <input className={controlClass} placeholder="Manifesto" value={candidate.manifesto} onChange={(event) => setCandidate({ ...candidate, manifesto: event.target.value })} />
            <button className="rounded-full border border-line px-4 py-2 md:col-span-2" type="submit" disabled={busy}>
              Add candidate
            </button>
          </form>
        )}

        {!election.voterListLocked && election.status !== 'Voting' && election.status !== 'Closed' && election.status !== 'Tallied' && (
          <form
            className="mb-6"
            onSubmit={(event) => {
              event.preventDefault();
              const nationalIds = voters.split(/\s+/).map((item) => item.trim()).filter(Boolean);
              run(async () => {
                const response = await api.post(`/elections/${id}/voters`, { nationalIds }, { headers: authHeaders() });
                setVoters('');
                setInfo(`${response.data.imported} voter records approved.`);
              });
            }}
          >
            <Field label="Approved national IDs, one per line">
              <textarea className={controlClass} rows="4" value={voters} onChange={(event) => setVoters(event.target.value)} />
            </Field>
            <button className="rounded-full border border-line px-4 py-2" type="submit" disabled={busy}>
              Approve voters
            </button>
          </form>
        )}

        {turnout && (
          <Notice>
            Turnout is tokens issued, not choices: {turnout.tokensIssued} of {turnout.approved} approved voters have received a token.
          </Notice>
        )}

        {results && (
          <div className="mt-4">
            <h2 className="font-display text-2xl">Results</h2>
            <ul className="mt-2 space-y-2">
              {results.candidates.map((item) => (
                <li key={item.candidateId} className="flex justify-between rounded-2xl bg-sand px-4 py-3">
                  <span>{item.name}</span>
                  <span>{item.votes}</span>
                </li>
              ))}
            </ul>
            {report && (
              <p className="mt-3 text-sm">
                Reconciliation: {report.approvedVoters} approved, {report.tokensIssued} tokens issued, {report.votesRecorded} votes on chain. An observer can rebuild the same tally from the contract address on the audit page.
              </p>
            )}
          </div>
        )}
      </Panel>
    </Shell>
  );
}
