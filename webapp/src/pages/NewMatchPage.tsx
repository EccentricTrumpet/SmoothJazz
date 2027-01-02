import { useEffect, useState } from 'react';
import { CookiesProvider, useCookies } from 'react-cookie';
import { Link, useNavigate } from 'react-router-dom';
import { MatchResponse } from '../abstractions/messages';
import { CookieState } from '../abstractions/states';
import { apiUrl } from '../utils/basePath';
import { useUIOptions } from '../utils/UIOptionsContext';

export default function NewMatchPage() {
  const [cookie, setCookie] = useCookies(['shengji']);
  const [cookieState, setCookieState] = useState(new CookieState());
  const navigate = useNavigate();
  const { lang, toggleLanguage, tr } = useUIOptions();

  useEffect(() => {
    const savedOptions = cookie['shengji'];
    setCookieState(new CookieState(savedOptions));
  }, [cookie]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const name = event.target.name;
    let value: string | boolean | number = event.target.value;
    if (event.target instanceof HTMLInputElement && event.target.type === 'checkbox') {
      value = event.target.checked;
    } else if (event.target instanceof HTMLInputElement && event.target.type === 'number') {
      value = Number(event.target.value);
    }
    setCookieState(values => ({ ...values, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCookie('shengji', cookieState, { path: '/' });
    const response = await (await fetch(apiUrl('/match'), {
      method: 'POST',
      headers: new Headers({ 'Content-type': 'application/json' }),
      body: JSON.stringify(cookieState)
    })).text();
    navigate(`/${new MatchResponse(response).id}`, { state: { name: cookieState.name, match: response } });
  };

  return (
    <div className="sj-page">
      <CookiesProvider>
        <div className="sj-topbar">
          <h1 style={{ margin: 0, fontSize: "1.6rem" }}>{tr("createMatchTitle")}</h1>
          <div className="sj-topbar-actions">
            <button type="button" className="secondary outline sj-lang-btn" onClick={toggleLanguage}>
              {lang === "en" ? "中文" : "EN"}
            </button>
            <Link to="/">{tr("home")}</Link>
          </div>
        </div>
        <form onSubmit={handleSubmit}>
          <label htmlFor="name">{tr("playerName")}</label>
          <input
            autoFocus
            id="name"
            type="text"
            name="name"
            placeholder={tr("namePlaceholder")}
            value={cookieState.name}
            onChange={handleChange}
            required
          />
          <label htmlFor="seats">{tr("numPlayers")}</label>
          <select
            id="seats"
            name="seats"
            value={cookieState.seats}
            onChange={(e) => {
              const seats = Number(e.target.value);
              setCookieState(values => ({
                ...values,
                seats,
                aiCount: Math.min(values.aiCount, seats - 1),
                fluidPartnerships: seats % 2 === 1 ? true : values.fluidPartnerships,
              }));
            }}
          >
            <option value={4}>{tr("players4")}</option>
            <option value={5}>{tr("players5")}</option>
            <option value={6}>{tr("players6")}</option>
            <option value={7}>{tr("players7")}</option>
            <option value={8}>{tr("players8")}</option>
          </select>
          <label htmlFor="aiCount">{tr("aiPlayersLabel")}</label>
          <select
            id="aiCount"
            name="aiCount"
            value={Math.min(cookieState.aiCount, cookieState.seats - 1)}
            onChange={(e) => setCookieState(values => ({ ...values, aiCount: Number(e.target.value) }))}
          >
            {Array.from({ length: cookieState.seats }, (_, i) => (
              <option key={i} value={i}>
                {i === 0
                  ? tr("aiNone")
                  : i === cookieState.seats - 1
                  ? `${i} ${tr("aiSolo")}`
                  : `${i} ${i > 1 ? tr("aiBotPlural") : tr("aiBotSingular")}`}
              </option>
            ))}
          </select>
          <label htmlFor="aiDifficulty">{tr("aiDifficultyLabel")}</label>
          <select
            id="aiDifficulty"
            name="aiDifficulty"
            value={cookieState.aiDifficulty}
            onChange={(e) =>
              setCookieState(values => ({
                ...values,
                aiDifficulty: e.target.value as "easy" | "medium" | "hard",
              }))
            }
          >
            <option value="easy">{tr("aiEasy")}</option>
            <option value="medium">{tr("aiMedium")}</option>
            <option value="hard">{tr("aiHard")}</option>
          </select>
          <details>
            <summary>{tr("settingsSummary")}</summary>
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
                {tr("fluidPartnerships")}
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
                {tr("debugMode")}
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
                {tr("gameLogs")}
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
                {tr("autoDeal")}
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
                {tr("chaoDi")}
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
                {tr("noTrumpCrossing")}
              </label>
              <label htmlFor="pointsThreshold">
                {tr("pointsThreshold")}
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
                {tr("minPoints")}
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
                {tr("kittyMultiplier")}
                <select
                  id="kittyMultiplier"
                  name="kittyMultiplier"
                  value={cookieState.kittyMultiplier}
                  onChange={handleChange}
                >
                  <option value="exponential">{tr("multiplierExp")}</option>
                  <option value="linear">{tr("multiplierLin")}</option>
                </select>
              </label>
              <label htmlFor="turnTimeout">
                {tr("turnTimeout")}
                <select
                  id="turnTimeout"
                  name="turnTimeout"
                  value={cookieState.turnTimeout}
                  onChange={(e) => setCookieState(values => ({ ...values, turnTimeout: Number(e.target.value) }))}
                >
                  <option value={0}>{tr("noLimit")}</option>
                  <option value={15}>{tr("seconds15")}</option>
                  <option value={30}>{tr("seconds30")}</option>
                  <option value={60}>{tr("seconds60")}</option>
                </select>
              </label>
            </fieldset>
          </details>
          <details>
            <summary>{tr("cardCountingSummary")}</summary>
            <fieldset>
              <label htmlFor="cc-voids">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-voids"
                  checked={cookieState.cardCounting.voidSuits}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, voidSuits: e.target.checked } }))}
                />
                {tr("ccVoidSuits")}
              </label>
              <label htmlFor="cc-pairs">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-pairs"
                  checked={cookieState.cardCounting.pairs}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, pairs: e.target.checked } }))}
                />
                {tr("ccPairs")}
              </label>
              <label htmlFor="cc-holders">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-holders"
                  checked={cookieState.cardCounting.cardHolders}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, cardHolders: e.target.checked } }))}
                />
                {tr("ccCardHolders")}
              </label>
              <label htmlFor="cc-hands">
                <input
                  type="checkbox"
                  role="switch"
                  id="cc-hands"
                  checked={cookieState.cardCounting.possibleHands}
                  onChange={(e) => setCookieState(v => ({ ...v, cardCounting: { ...v.cardCounting, possibleHands: e.target.checked } }))}
                />
                {tr("ccPossibleHands")}
              </label>
            </fieldset>
          </details>
          <button type="submit">{tr("startMatch")}</button>
        </form>
      </CookiesProvider>
    </div>
  );
}
