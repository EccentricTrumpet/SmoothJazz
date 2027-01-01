import { useEffect, useState } from 'react';
import { CookiesProvider, useCookies } from 'react-cookie';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MatchResponse } from '../abstractions/messages';
import { CookieState } from '../abstractions/states';
import { apiUrl } from '../utils/basePath';

interface MatchSummary {
  id: number;
  phase: number;
  settings: { seats: number };
  players: { pid: number; name: string }[];
}

export default function JoinMatchPage() {
  const [searchParams] = useSearchParams();
  const [cookie, setCookie] = useCookies(['shengji']);
  const [cookieState, setCookieState] = useState(new CookieState());
  const [match, setMatch] = useState(searchParams.get("match_id") ?? "");
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [err, setErr] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const savedOptions = cookie['shengji'];
    setCookieState(new CookieState(savedOptions));
  }, [cookie]);

  useEffect(() => {
    fetch(apiUrl('/matches'))
      .then(r => (r.ok ? r.json() : { matches: [] }))
      .then(data => setMatches(data.matches || []))
      .catch(() => {});
  }, []);

  const handleNameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const name = event.target.name;
    const value = event.target.value;
    setCookieState(values => ({ ...values, [name]: value }));
  };

  const joinById = async (targetId: string) => {
    setErr("");
    if (!cookieState.name.trim()) {
      setErr("Please enter your player name first.");
      return;
    }
    setCookie('shengji', cookieState, { path: '/' });
    const res = await fetch(apiUrl(`/match/${targetId}`));
    if (!res.ok) {
      setErr(`Match #${targetId} was not found.`);
      return;
    }
    const response = await res.text();
    navigate(`/${new MatchResponse(response).id}`, {
      state: { name: cookieState.name.trim(), match: response }
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await joinById(match);
  };

  return (
    <div className="sj-page">
      <CookiesProvider>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 style={{ margin: 0 }}>Join a match</h1>
          <Link to="/">Home</Link>
        </div>
        {err && <p style={{ color: '#e05a5a', fontWeight: 600 }}>{err}</p>}
        <form onSubmit={handleSubmit}>
          <label htmlFor="name">Player name</label>
          <input
            autoFocus
            id="name"
            type="text"
            name="name"
            placeholder="Name"
            value={cookieState.name}
            onChange={handleNameChange}
            required
          />
          <label htmlFor="match">Match ID</label>
          <input
            id="match"
            type="number"
            name="match"
            placeholder="Match ID"
            value={match}
            onChange={(e) => setMatch(e.target.value)}
            required
          />
          <button type="submit">Join</button>
        </form>

        {matches.length > 0 && (
          <section style={{ marginTop: 24 }}>
            <h3>Active &amp; Recent Matches</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {matches.slice(-10).reverse().map(m => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 14px',
                    borderRadius: 12,
                    border: '1px solid var(--muted-border-color)',
                    gap: 10,
                  }}
                >
                  <div>
                    <strong>Match #{m.id}</strong> ({m.players.length}/{m.settings.seats} players)
                    <div style={{ fontSize: '0.82rem', opacity: 0.8 }}>
                      {m.players.map(p => p.name).join(', ') || 'Empty lobby'}
                    </div>
                  </div>
                  <button
                    type="button"
                    style={{ width: 'auto', margin: 0, padding: '8px 14px' }}
                    onClick={() => joinById(String(m.id))}
                  >
                    {m.phase === 0 ? 'Join' : 'Rejoin'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </CookiesProvider>
    </div>
  );
}
