import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Contract, Interface, JsonRpcProvider } from 'ethers';
import { api, authHeaders, errorText, loadSession } from '../api.js';
import { electionAbi, phaseNames } from '../abi.js';
import { controlClass, Field, Notice, Panel, Shell, StatusPill } from '../components/Shell.jsx';

function rpc() {
  return new JsonRpcProvider(import.meta.env.VITE_RPC_URL || 'http://127.0.0.1:8545');
}

export function ElectionsPage() {
  const [elections, setElections] = useState([]);
  const [error, setError] = useState('');
  const session = loadSession();

  useEffect(() => {
    if (!session) return;
    api
      .get('/elections', { headers: authHeaders() })
      .then((response) => setElections(response.data))
      .catch((err) => setError(errorText(err)));
  }, [session]);

  return (
    <Shell>
      <Panel title="Open elections" eyebrow="Voter">
        {!session && <Notice>Sign in to see elections you can vote in.</Notice>}
        {error && <Notice tone="seal">{error}</Notice>}
        <div className="grid gap-4">
          {elections.map((election) => (
            <article key={election.electionId} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl">{election.title}</h2>
                <StatusPill status={election.status} />
              </div>
              <p className="mt-2 text-sm text-ink/75">{election.description}</p>
              <p className="mt-2 text-sm">
                {election.eligible ? 'You are on the voter list.' : 'You are not on the approved list.'}
                {election.tokenIssued ? ' A token was already issued.' : ''}
              </p>
              <Link className="mt-3 inline-block" to={`/elections/${election.electionId}`}>
                Open ballot
              </Link>
            </article>
          ))}
          {session && elections.length === 0 && !error && <p>No elections have been published yet.</p>}
        </div>
      </Panel>
    </Shell>
  );
}

export function BallotPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [election, setElection] = useState(null);
  const [choice, setChoice] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = JSON.parse(sessionStorage.getItem(`pending_vote_${id}`) || 'null');
    if (saved) setChoice(saved.candidate);
    api
      .get(`/elections/${id}`, { headers: authHeaders() })
      .then((response) => setElection(response.data))
      .catch((err) => setError(errorText(err)));
  }, [id]);

  async function cast() {
    setBusy(true);
    setError('');
    setMessage('Submitted, awaiting confirmation.');
    try {
      const pendingKey = `pending_vote_${id}`;
      let ballot = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
      if (!ballot) {
        const issued = await api.post(`/elections/${id}/token`, {}, { headers: authHeaders() });
        ballot = { ...issued.data, candidate: choice };
        sessionStorage.setItem(pendingKey, JSON.stringify(ballot));
      }
      const receipt = await api.post('/gateway/vote', {
        contractAddress: ballot.contractAddress,
        candidate: ballot.candidate,
        tokenId: ballot.tokenId,
        expiry: ballot.expiry,
        signature: ballot.signature,
      });
      sessionStorage.removeItem(pendingKey);
      sessionStorage.setItem('last_receipt', JSON.stringify({ ...receipt.data, electionId: id }));
      navigate('/receipt');
    } catch (err) {
      setMessage('');
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!election) {
    return (
      <Shell>
        <Panel title="Ballot">{error ? <Notice tone="seal">{error}</Notice> : <p>Loading the ballot…</p>}</Panel>
      </Shell>
    );
  }

  const pending = sessionStorage.getItem(`pending_vote_${id}`);
  const canVote = election.status === 'Voting' && election.eligible && (!election.tokenIssued || pending);

  return (
    <Shell>
      <Panel title={election.title} eyebrow="Ballot" action={<StatusPill status={election.status} />}>
        <p className="mb-4 max-w-2xl text-ink/80">{election.description}</p>
        {election.tokenIssued && !pending && (
          <Notice tone="seal">A token was already issued for this election. A lost token cannot be replaced.</Notice>
        )}
        {canVote && (
          <Notice>You receive one token. If you leave before the receipt appears, use the same browser session to retry. A new token will not be issued.</Notice>
        )}
        <div className="mt-4 grid gap-3">
          {election.candidates.map((candidate) => (
            <button
              key={candidate.candidateId}
              type="button"
              onClick={() => setChoice(candidate.chainIndex)}
              className={`rounded-2xl border p-4 text-left ${choice === candidate.chainIndex ? 'border-pine bg-moss' : 'border-line bg-card'}`}
            >
              <span className="font-display text-2xl">{candidate.name}</span>
              <span className="mt-1 block text-sm text-ink/75">{candidate.manifesto}</span>
            </button>
          ))}
        </div>
        {message && <div className="mt-4"><Notice tone="moss">{message}</Notice></div>}
        {error && <div className="mt-4"><Notice tone="seal">{error}</Notice></div>}
        <button className="mt-5 rounded-full bg-pine px-5 py-3 text-white disabled:opacity-50" type="button" disabled={!canVote || choice === null || busy} onClick={cast}>
          {busy ? 'Waiting for the ledger…' : 'Confirm vote'}
        </button>
      </Panel>
    </Shell>
  );
}

export function ReceiptPage() {
  const receipt = JSON.parse(sessionStorage.getItem('last_receipt') || 'null');
  return (
    <Shell>
      <Panel title="Your receipt" eyebrow="Confirmed">
        {!receipt && <Notice>There is no receipt in this browser session. The server does not keep a copy.</Notice>}
        {receipt && (
          <div className="space-y-3">
            <Notice tone="moss">The vote is confirmed. Save this transaction hash. It is the only copy tied to your ballot.</Notice>
            <p className="break-all font-mono text-sm">Transaction {receipt.txHash}</p>
            <p>Block {receipt.blockNumber}</p>
            <p>Status {receipt.status}</p>
            <button
              className="rounded-full border border-line px-4 py-2"
              type="button"
              onClick={() => navigator.clipboard.writeText(receipt.txHash)}
            >
              Copy hash
            </button>
            <Link className="ml-3" to={`/verify?tx=${receipt.txHash}`}>
              Verify on the ledger
            </Link>
          </div>
        )}
      </Panel>
    </Shell>
  );
}

export function VerifyPage() {
  const [params] = useSearchParams();
  const [txHash, setTxHash] = useState(params.get('tx') || '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function verify(event) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const provider = rpc();
      const receipt = await provider.getTransactionReceipt(txHash.trim());
      if (!receipt) throw new Error('That transaction is not on this network yet.');
      const iface = new Interface(electionAbi);
      const found = receipt.logs
        .map((log) => {
          try {
            return iface.parseLog(log);
          } catch {
            return null;
          }
        })
        .find((log) => log?.name === 'VoteCast');
      if (!found) throw new Error('The transaction does not contain a VoteCast record.');
      setResult({
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        status: receipt.status === 1 ? 'confirmed' : 'failed',
        candidate: Number(found.args.candidate),
        tokenId: found.args.tokenId,
      });
    } catch (err) {
      setError(err.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <Panel title="Verify a receipt" eyebrow="Anyone can check">
        <form className="max-w-2xl" onSubmit={verify}>
          <Field label="Transaction hash">
            <input className={controlClass} value={txHash} onChange={(event) => setTxHash(event.target.value)} required />
          </Field>
          <button className="rounded-full bg-pine px-5 py-3 text-white" disabled={busy} type="submit">
            {busy ? 'Reading the ledger…' : 'Verify'}
          </button>
        </form>
        {error && <div className="mt-4"><Notice tone="seal">{error}</Notice></div>}
        {result && (
          <div className="mt-4 space-y-2">
            <Notice tone="moss">This hash matches a confirmed VoteCast record. It does not reveal the voter’s name.</Notice>
            <p>Block {result.blockNumber}</p>
            <p>Candidate index {result.candidate}</p>
            <p className="break-all font-mono text-sm">Token {result.tokenId}</p>
          </div>
        )}
      </Panel>
    </Shell>
  );
}

export function AuditPage() {
  const [address, setAddress] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setReport(null);
    try {
      const provider = rpc();
      const contract = new Contract(address.trim(), electionAbi, provider);
      const phase = phaseNames[Number(await contract.phase())] || 'Unknown';
      const count = Number(await contract.candidateCount());
      const names = [];
      for (let index = 0; index < count; index += 1) names.push(await contract.candidateNames(index));
      const events = await contract.queryFilter(contract.filters.VoteCast());
      const eventCounts = Array.from({ length: count }, () => 0);
      for (const item of events) eventCounts[Number(item.args.candidate)] += 1;
      let official = null;
      try {
        official = [];
        for (let index = 0; index < count; index += 1) official.push(Number(await contract.getTally(index)));
      } catch {
        official = null;
      }
      setReport({ phase, names, eventCounts, official, total: events.length });
    } catch (err) {
      setError(err.shortMessage || err.message || 'The contract could not be read.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <Panel title="Audit the tally" eyebrow="Observer">
        <p className="mb-4 max-w-2xl text-sm text-ink/75">
          Enter the election contract address. The count below is rebuilt from VoteCast events on the local ledger.
          Those events are visible during voting; the official getter waits until the election is closed.
        </p>
        <form className="max-w-2xl" onSubmit={onSubmit}>
          <Field label="Contract address">
            <input className={controlClass} value={address} onChange={(event) => setAddress(event.target.value)} required />
          </Field>
          <button className="rounded-full bg-ink px-5 py-3 text-white" disabled={busy} type="submit">
            {busy ? 'Reading events…' : 'Rebuild tally'}
          </button>
        </form>
        {error && <div className="mt-4"><Notice tone="seal">{error}</Notice></div>}
        {report && (
          <div className="mt-5 space-y-3">
            <StatusPill status={report.phase} />
            <p>{report.total} VoteCast events.</p>
            <ul className="space-y-2">
              {report.names.map((name, index) => (
                <li key={name} className="flex items-center justify-between rounded-2xl border border-line px-4 py-3">
                  <span>{name}</span>
                  <span>
                    Events {report.eventCounts[index]}
                    {report.official ? ` · Official ${report.official[index]}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            {report.official && report.official.every((value, index) => value === report.eventCounts[index]) && (
              <Notice tone="moss">The official tally matches the VoteCast events for every candidate.</Notice>
            )}
          </div>
        )}
      </Panel>
    </Shell>
  );
}
