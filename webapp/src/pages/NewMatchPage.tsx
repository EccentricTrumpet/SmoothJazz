import { useEffect, useState } from 'react';
import { CookiesProvider, useCookies } from 'react-cookie';
import { Link, useNavigate } from 'react-router-dom';
import { MatchResponse } from '../abstractions/messages';
import { CookieState } from '../abstractions/states';
import { apiUrl } from '../utils/basePath';

export default function NewMatchPage() {
  const [cookie, setCookie] = useCookies(['shengji'])
  const [cookieState, setCookieState] = useState(new CookieState());
  const navigate = useNavigate()

  useEffect(() => {
    const savedOptions = cookie['shengji'];
    setCookieState(new CookieState(savedOptions));
  }, [cookie])

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const name = event.target.name;
    let value: string | boolean | number = event.target.value;
    if (event.target instanceof HTMLInputElement && event.target.type === 'checkbox') {
      value = event.target.checked;
    } else if (event.target instanceof HTMLInputElement && event.target.type === 'number') {
      value = Number(event.target.value);
    }
    setCookieState(values => ({...values, [name]: value}));
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCookie('shengji', cookieState, { path: '/'});
    const response = await (await fetch(apiUrl('/match'), {
      method: 'POST',
      headers: new Headers({ 'Content-type': 'application/json' }),
      body: JSON.stringify(cookieState)
    })).text();
    navigate(`/${new MatchResponse(response).id}`, { state: { name: cookieState.name, match: response } });
  }

  return (
    <div className="sj-page">
      <CookiesProvider>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 style={{ margin: 0 }}>Create a new match</h1>
          <Link to="/">Home</Link>
        </div>
        <form onSubmit={handleSubmit}>
          <label htmlFor="name">Player name</label>
          <input
            autoFocus
            id="name"
            type="text"
            name="name"
            placeholder="Name"
            value={cookieState.name}
            onChange={handleChange}
            required
          />
          <label htmlFor="seats">Number of players</label>
          <select
            id="seats"
            name="seats"
            value={cookieState.seats}
            onChange={(e) => {
              const seats = Number(e.target.value);
              setCookieState(values => ({
                ...values,
                seats,
                fluidPartnerships: seats % 2 === 1 ? true : values.fluidPartnerships,
              }));
            }}
          >
            <option value={4}>4 players (2 decks)</option>
            <option value={5}>5 players (2 decks, fluid partnerships)</option>
            <option value={6}>6 players (3 decks)</option>
            <option value={7}>7 players (3 decks, fluid partnerships)</option>
            <option value={8}>8 players (4 decks)</option>
          </select>
          <label htmlFor="aiCount">AI players (AaronAI bots)</label>
          <select
            id="aiCount"
            name="aiCount"
            value={Math.min(cookieState.aiCount, cookieState.seats - 1)}
            onChange={(e) => setCookieState(values => ({ ...values, aiCount: Number(e.target.value) }))}
          >
            {Array.from({ length: cookieState.seats }, (_, i) => (
              <option key={i} value={i}>
                {i === 0 ? "0 AI bots (all human players)" : i === cookieState.seats - 1 ? `${i} AI bots (Solo vs AI)` : `${i} AI bot${i > 1 ? 's' : ''}`}
              </option>
            ))}
          </select>
          <details>
            <summary>Settings</summary>
            <fieldset>
              <label htmlFor="fluidPartnerships">
                <input
                  type="checkbox"
                  role="switch"
                  id="fluidPartnerships"
                  name="fluidPartnerships"
                  checked={cookieState.seats % 2 === 1 || cookieState.fluidPartnerships}
                  disabled={cookieState.seats % 2 === 1}
                  onChange={handleChange}
                />
                Fluid partnerships (找朋友 / Call-a-Friend)
              </label>
              <label htmlFor="debug">
                <input
                  type="checkbox"
                  role="switch"
                  id="debug"
                  name="debug"
                  checked={cookieState.debug}
                  onChange={handleChange}
                />
                Debug mode
              </label>
              <label htmlFor="logs">
                <input
                  type="checkbox"
                  role="switch"
                  id="logs"
                  name="logs"
                  checked={cookieState.logs}
                  onChange={handleChange}
                />
                Game logs
              </label>
              <label htmlFor="autoDeal">
                <input
                  type="checkbox"
                  role="switch"
                  id="autoDeal"
                  name="autoDeal"
                  checked={cookieState.autoDeal}
                  onChange={handleChange}
                />
                Auto deal cards
              </label>
              <label htmlFor="chaoDi">
                <input
                  type="checkbox"
                  role="switch"
                  id="chaoDi"
                  name="chaoDi"
                  checked={cookieState.chaoDi}
                  onChange={handleChange}
                />
                Chao Di (抄底 counter-bid kitty)
              </label>
              <label htmlFor="noTrumpCrossing">
                <input
                  type="checkbox"
                  role="switch"
                  id="noTrumpCrossing"
                  name="noTrumpCrossing"
                  checked={cookieState.noTrumpCrossing}
                  onChange={handleChange}
                />
                Allow No-Trump boss crossing (无主过河)
              </label>
              <label htmlFor="pointsThreshold">
                Points threshold per deck
                <input
                  type="number"
                  id="pointsThreshold"
                  name="pointsThreshold"
                  min={10}
                  max={40}
                  step={5}
                  value={cookieState.pointsThreshold}
                  onChange={handleChange}
                />
              </label>
              <label htmlFor="minPoints">
                Minimum points range bonus (e.g. 15)
                <input
                  type="number"
                  id="minPoints"
                  name="minPoints"
                  min={0}
                  max={60}
                  step={5}
                  value={cookieState.minPoints}
                  onChange={handleChange}
                />
              </label>
              <label htmlFor="kittyMultiplier">
                Kitty multiplier (扣底倍数)
                <select
                  id="kittyMultiplier"
                  name="kittyMultiplier"
                  value={cookieState.kittyMultiplier}
                  onChange={handleChange}
                >
                  <option value="exponential">Exponential (2x / 4x / 8x / 16x)</option>
                  <option value="linear">Linear (2x / 4x / 6x / 8x)</option>
                </select>
              </label>
              <label htmlFor="turnTimeout">
                Action timer per turn
                <select
                  id="turnTimeout"
                  name="turnTimeout"
                  value={cookieState.turnTimeout}
                  onChange={(e) => setCookieState(values => ({ ...values, turnTimeout: Number(e.target.value) }))}
                >
                  <option value={0}>No limit</option>
                  <option value={15}>15 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={60}>60 seconds</option>
                </select>
              </label>
            </fieldset>
          </details>
          <details>
            <summary>Card Counting Assistance (Beginner)</summary>
            <fieldset>
              <label htmlFor="cc-voids">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-voids"
                  checked={cookieState.cardCounting.voidSuits}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, voidSuits: e.target.checked } }))}
                />
                Track which player is out of which suit
              </label>
              <label htmlFor="cc-pairs">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-pairs"
                  checked={cookieState.cardCounting.pairs}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, pairs: e.target.checked } }))}
                />
                Track whether a player may still have pairs
              </label>
              <label htmlFor="cc-holders">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-holders"
                  checked={cookieState.cardCounting.cardHolders}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, cardHolders: e.target.checked } }))}
                />
                Track remaining cards &amp; possible holders
              </label>
              <label htmlFor="cc-hands">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-hands"
                  checked={cookieState.cardCounting.possibleHands}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, possibleHands: e.target.checked } }))}
                />
                Track which cards each player may have
              </label>
            </fieldset>
          </details>
          <button type="submit">
            Start
          </button>
        </form>
      </CookiesProvider>
    </div>
  );
}
