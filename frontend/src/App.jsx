import { useEffect, useState } from 'react';
import { api, clearAuth, getAuth, setAuth, setUnauthorizedHandler } from './api';

const CATS = ['TRAVEL', 'MEALS', 'LODGING', 'SOFTWARE', 'OTHER'];
const money = (v, c = '') => (v == null || Number.isNaN(Number(v)) ? '-' : `${Number(v).toFixed(2)} ${c}`.trim());
const stamp = (v) => (v ? new Date(v).toLocaleString() : '-');
const shortId = (id) => (id ? id.slice(0, 8) : '-');
const pill = (s) => <span className={`pill ${(s || '').toLowerCase()}`}>{(s || '').replace(/_/g, ' ').toLowerCase()}</span>;

function Login({ onSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.login(email, password);
      if (!res?.token) throw { message: 'Login response did not include a token.' };
      const auth = { token: res.token, role: res.role, expiresAt: res.expiresAt, email };
      setAuth(auth);
      onSuccess(auth);
    } catch (err) { setError(err.message || 'Login failed'); } finally { setBusy(false); }
  }

  return (
    <form className="card login" onSubmit={submit}>
      <h2>Sign In</h2>
      {error && <p className="err-box">{error}</p>}
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      <button disabled={busy}>{busy ? 'Signing in...' : 'Sign In'}</button>
    </form>
  );
}

function EmployeeView() {
  const blank = () => ({ amount: '', currency: 'USD', category: CATS[0], description: '' });
  const [form, setForm] = useState(blank);
  const [items, setItems] = useState([]);
  const [err, setErr] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.listExpenses().then((d) => { setItems(d || []); setLoadErr(''); }).catch((e) => setLoadErr(e.message));
  useEffect(() => { load(); }, []);

  async function submit(e) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await api.createExpense({ ...form, amount: form.amount === '' ? null : Number(form.amount) });
      setForm(blank());
      await load();
    } catch (e2) { setErr(e2); } finally { setBusy(false); }
  }

  const ferr = (k) => err?.fields?.[k] && <span className="field-err">{err.fields[k]}</span>;
  const extra = Object.entries(err?.fields || {}).filter(([k]) => !['amount', 'currency', 'category', 'description'].includes(k));

  return (
    <div className="stack">
      <form className="card" onSubmit={submit} noValidate>
        <h2>Submit Expense</h2>
        {err?.message && <p className="err-box">{err.message}</p>}
        {extra.map(([k, v]) => <p key={k} className="field-err">{k}: {v}</p>)}
        <div className="row">
          <label>Amount<input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />{ferr('amount')}</label>
          <label>Currency<input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} placeholder="USD" />{ferr('currency')}</label>
          <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>{ferr('category')}</label>
        </div>
        <label>Description<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />{ferr('description')}</label>
        <button disabled={busy}>{busy ? 'Submitting...' : 'Submit Expense'}</button>
      </form>

      <section className="card">
        <div className="bar"><h2>My Requests</h2><button type="button" className="ghost" onClick={load}>Refresh</button></div>
        {loadErr && <p className="err-box">{loadErr}</p>}
        {!items.length ? <p className="muted">No expense requests yet.</p> : (
          <table>
            <thead><tr><th>Created</th><th>Category</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.id}>
                  <td>{stamp(x.createdAt)}</td><td>{x.category}</td>
                  <td>{x.description}{x.decisionComment && <div className="muted">Note: {x.decisionComment}</div>}</td>
                  <td>{money(x.amount, x.currency)}</td><td>{pill(x.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function ApproverView({ status }) {
  const isPending = status === 'PENDING_REVIEW';
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [audit, setAudit] = useState([]);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadList = () => api.listExpenses(status).then((d) => setItems(d || [])).catch(setErr);
  const loadAudit = (id) => api.getAuditTrail(id).then((d) => setAudit(d || [])).catch(setErr);

  useEffect(() => { setSelected(null); setErr(null); loadList(); }, [status]);
  useEffect(() => { setAudit([]); setComment(''); setErr(null); if (selected?.id) loadAudit(selected.id); }, [selected?.id]);

  async function decide(action) {
    if (!selected) return;
    setErr(null);
    setBusy(true);
    try {
      const updated = await api.decideExpense(selected.id, action, comment);
      setComment('');
      setSelected(updated);
      await Promise.all([loadList(), loadAudit(selected.id)]);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }

  const canDecide = selected?.status === 'PENDING_REVIEW';

  return (
    <div className="split">
      <section className="card">
        <div className="bar">
          <h2>{isPending ? 'Pending Requests' : 'Approved Requests'}</h2>
          <button type="button" className="ghost" onClick={loadList}>Refresh</button>
        </div>
        {!items.length ? <p className="muted">No {isPending ? 'pending' : 'approved'} requests.</p> : (
          <table>
            <thead><tr><th>Employee</th><th>Category</th><th>Amount</th><th>{isPending ? 'Created' : 'Decided'}</th></tr></thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.id} className={selected?.id === x.id ? 'active' : 'clickable'} onClick={() => setSelected(x)}>
                  <td>{shortId(x.employeeId)}<div className="muted">{x.requiredApproverRole}</div></td>
                  <td>{x.category}<div className="muted">{x.description}</div></td>
                  <td>{money(x.amount, x.currency)}</td>
                  <td>{stamp(isPending ? x.createdAt : x.decidedAt || x.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card stack">
        <h2>{isPending ? 'Review & Audit Trail' : 'Details & Audit Trail'}</h2>
        {err?.message && <p className="err-box">{err.message}</p>}
        {!selected ? <p className="muted">Select a request to view details and its audit trail.</p> : (
          <>
            <div className="summary">
              <strong>{selected.category} — {money(selected.amount, selected.currency)}</strong>{pill(selected.status)}
              <p className="muted">{selected.description}</p>
              {selected.decisionComment && <p className="muted">Decision note: {selected.decisionComment}</p>}
            </div>
            {isPending && (
              <>
                <label>
                  Comment
                  <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Optional for approve, required for reject" />
                  {err?.fields?.comment && <span className="field-err">{err.fields.comment}</span>}
                </label>
                <div className="bar">
                  <button type="button" disabled={busy || !canDecide} onClick={() => decide('approve')}>Approve</button>
                  <button type="button" className="danger" disabled={busy || !canDecide} onClick={() => decide('reject')}>Reject</button>
                </div>
              </>
            )}
            <h3>Audit Trail</h3>
            {!audit.length ? <p className="muted">No audit entries.</p> : (
              <ul className="audit">
                {audit.map((a) => (
                  <li key={a.id}>
                    <div>
                      <strong>{a.action}</strong>{' '}
                      {a.toStatus && <span className="muted">({a.fromStatus ? `${a.fromStatus} -> ` : ''}{a.toStatus}) </span>}
                      by {a.actorType}{a.actorId ? ` ${shortId(a.actorId)}` : ''} <span className="muted">· {stamp(a.createdAt)}</span>
                    </div>
                    {a.comment && <div className="muted">{a.comment}</div>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default function App() {
  const [auth, setAuthState] = useState(getAuth);
  const [page, setPage] = useState('PENDING_REVIEW');
  const isApprover = auth?.role === 'TEAM_APPROVER' || auth?.role === 'SENIOR_APPROVER';

  useEffect(() => { setUnauthorizedHandler(() => setAuthState(null)); }, []);
  if (!auth) return <main className="wrap"><Login onSuccess={setAuthState} /></main>;

  return (
    <main className="wrap">
      <header className="bar">
        <div><strong>Expense Tracker</strong> <span className="muted">{auth.email} ({auth.role})</span></div>
        <div className="bar">
          {isApprover && (
            <>
              <button type="button" className={page === 'PENDING_REVIEW' ? '' : 'ghost'} onClick={() => setPage('PENDING_REVIEW')}>Pending</button>
              <button type="button" className={page === 'APPROVED' ? '' : 'ghost'} onClick={() => setPage('APPROVED')}>Approved</button>
            </>
          )}
          <button type="button" className="ghost" onClick={() => { clearAuth(); setPage('PENDING_REVIEW'); setAuthState(null); }}>Logout</button>
        </div>
      </header>
      {isApprover ? <ApproverView status={page} /> : <EmployeeView />}
    </main>
  );
}
