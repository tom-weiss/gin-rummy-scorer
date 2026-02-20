import { useEffect, useMemo, useReducer, useState } from 'react';
import './index.css';
import {
  applyAward,
  calculateGinAward,
  calculateKnockAward,
  getOpponentIndex,
  getWinnerIndex,
  normalizePlayerIndex,
  normalizeTotals,
  sanitizeWholeNumber,
  type HandAward,
  type PlayerIndex,
  type PlayerTotals,
} from './lib/rules';
import type { Config, GameState, HandRecord, Screen, UIState } from './types';

const STORAGE_RESUME_KEY = 'gin-rummy-scorer-resume-state';
const STORAGE_CONFIG_KEY = 'gin-rummy-scorer-last-config';
const APP_VERSION = __APP_VERSION__;
const OPPONENT_DEADWOOD_MAX = 100;
const OPPONENT_PAGE_SIZE = 25;

interface GameStoreState {
  present: GameState;
  past: GameState[];
}

type GameStoreAction =
  | {
      type: 'apply';
      updater: (current: GameState) => GameState;
      trackUndo: boolean;
    }
  | { type: 'undo' };

function gameStoreReducer(state: GameStoreState, action: GameStoreAction): GameStoreState {
  if (action.type === 'undo') {
    if (state.past.length === 0) {
      return state;
    }

    const previous = state.past[state.past.length - 1];
    return {
      present: previous,
      past: state.past.slice(0, -1),
    };
  }

  const next = action.updater(state.present);

  if (next === state.present) {
    return state;
  }

  if (!action.trackUndo) {
    return {
      ...state,
      present: next,
    };
  }

  return {
    present: next,
    past: [...state.past, state.present],
  };
}

function createZeroTotals(): PlayerTotals {
  return [0, 0];
}

function createDefaultConfig(): Config {
  return {
    targetScore: 100,
    knockLimit: 10,
    ginBonus: 25,
    undercutBonus: 10,
    playerNames: ['', ''],
    firstDealerIndex: 0,
  };
}

function createDefaultUI(firstDealerIndex: PlayerIndex): UIState {
  return {
    screen: 'config',
    currentDealerIndex: firstDealerIndex,
    pendingKnockerIndex: null,
    pendingDeadwood: createZeroTotals(),
  };
}

function createInitialGameState(config: Config = createDefaultConfig()): GameState {
  const sanitizedConfig = sanitizeConfig(config);

  return {
    config: sanitizedConfig,
    hands: [],
    totals: createZeroTotals(),
    ui: createDefaultUI(sanitizedConfig.firstDealerIndex),
  };
}

function normalizePlayerNames(value: unknown): [string, string] {
  if (!Array.isArray(value)) {
    return ['', ''];
  }

  const first = typeof value[0] === 'string' ? value[0].trim() : '';
  const second = typeof value[1] === 'string' ? value[1].trim() : '';

  return [first, second];
}

function sanitizeConfig(config: Partial<Config>): Config {
  const defaults = createDefaultConfig();

  return {
    targetScore: Math.max(1, sanitizeWholeNumber(Number(config.targetScore), defaults.targetScore, 1)),
    knockLimit: Math.max(1, sanitizeWholeNumber(Number(config.knockLimit), defaults.knockLimit, 1)),
    ginBonus: Math.max(0, sanitizeWholeNumber(Number(config.ginBonus), defaults.ginBonus, 0)),
    undercutBonus: Math.max(0, sanitizeWholeNumber(Number(config.undercutBonus), defaults.undercutBonus, 0)),
    playerNames: normalizePlayerNames(config.playerNames ?? defaults.playerNames),
    firstDealerIndex: normalizePlayerIndex(Number(config.firstDealerIndex)),
  };
}

function fallbackPlayerName(name: string, index: number): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : `Player ${index + 1}`;
}

function getPlayerName(config: Config, playerIndex: PlayerIndex): string {
  return fallbackPlayerName(config.playerNames[playerIndex] ?? '', playerIndex);
}

function sanitizeHandRecord(value: unknown): HandRecord | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const raw = value as Partial<HandRecord>;
  const handNumber = Math.max(1, sanitizeWholeNumber(Number(raw.handNumber), 1, 1));
  const dealerIndex = normalizePlayerIndex(Number(raw.dealerIndex));
  const action = raw.action === 'gin' ? 'gin' : raw.action === 'knock' ? 'knock' : null;

  if (!action) {
    return null;
  }

  return {
    handNumber,
    dealerIndex,
    action,
    actorIndex: normalizePlayerIndex(Number(raw.actorIndex)),
    deadwood: normalizeTotals(raw.deadwood),
    awardedToIndex: normalizePlayerIndex(Number(raw.awardedToIndex)),
    awardedPoints: sanitizeWholeNumber(Number(raw.awardedPoints), 0, 0),
    undercut: Boolean(raw.undercut),
    totalsAfterHand: normalizeTotals(raw.totalsAfterHand),
  };
}

function normalizeScreen(value: unknown): Screen {
  if (
    value === 'hand' ||
    value === 'knock-knocker' ||
    value === 'knock-opponent' ||
    value === 'summary' ||
    value === 'config'
  ) {
    return value;
  }

  return 'config';
}

function readSavedGameState(): GameState | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const raw = window.localStorage.getItem(STORAGE_RESUME_KEY);

  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;

    if (!parsed || typeof parsed !== 'object' || !parsed.config || !parsed.ui) {
      return null;
    }

    const config = sanitizeConfig(parsed.config);
    const hands = Array.isArray(parsed.hands)
      ? parsed.hands
          .map((entry) => sanitizeHandRecord(entry))
          .filter((entry): entry is HandRecord => entry !== null)
      : [];

    return {
      config,
      hands,
      totals: normalizeTotals(parsed.totals),
      ui: {
        screen: normalizeScreen(parsed.ui.screen),
        currentDealerIndex: normalizePlayerIndex(Number(parsed.ui.currentDealerIndex ?? config.firstDealerIndex)),
        pendingKnockerIndex:
          parsed.ui.pendingKnockerIndex === 0 || parsed.ui.pendingKnockerIndex === 1
            ? parsed.ui.pendingKnockerIndex
            : null,
        pendingDeadwood: normalizeTotals(parsed.ui.pendingDeadwood),
      },
    };
  } catch {
    return null;
  }
}

function readSavedConfig(): Config | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const raw = window.localStorage.getItem(STORAGE_CONFIG_KEY);

  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<Config>;
    return sanitizeConfig(parsed);
  } catch {
    return null;
  }
}

function getBootState(): { savedGameState: GameState | null; initialConfig: Config } {
  const savedGameState = readSavedGameState();
  const savedConfig = readSavedConfig();

  if (savedConfig) {
    return { savedGameState, initialConfig: savedConfig };
  }

  if (savedGameState) {
    return { savedGameState, initialConfig: savedGameState.config };
  }

  return { savedGameState: null, initialConfig: createDefaultConfig() };
}

function buildStateAfterHand(
  previousState: GameState,
  action: 'gin' | 'knock',
  actorIndex: PlayerIndex,
  deadwood: PlayerTotals,
  award: HandAward,
): GameState {
  const nextTotals = applyAward(previousState.totals, award);
  const handRecord: HandRecord = {
    handNumber: previousState.hands.length + 1,
    dealerIndex: previousState.ui.currentDealerIndex,
    action,
    actorIndex,
    deadwood,
    awardedToIndex: award.awardedToIndex,
    awardedPoints: award.awardedPoints,
    undercut: award.undercut,
    totalsAfterHand: nextTotals,
  };
  const nextDealerIndex = normalizePlayerIndex((previousState.ui.currentDealerIndex + 1) % 2);
  const nextWinnerIndex = getWinnerIndex(nextTotals, previousState.config.targetScore);

  return {
    ...previousState,
    hands: [...previousState.hands, handRecord],
    totals: nextTotals,
    ui: {
      screen: nextWinnerIndex === null ? 'hand' : 'summary',
      currentDealerIndex: nextDealerIndex,
      pendingKnockerIndex: null,
      pendingDeadwood: createZeroTotals(),
    },
  };
}

function isConfigWithoutProgress(state: GameState): boolean {
  return state.ui.screen === 'config' && state.hands.length === 0 && state.totals[0] === 0 && state.totals[1] === 0;
}

function App() {
  const [bootState] = useState(() => getBootState());
  const [savedGameState, setSavedGameState] = useState<GameState | null>(bootState.savedGameState);
  const [opponentPickerPage, setOpponentPickerPage] = useState(0);
  const [gameStore, dispatchGameStore] = useReducer(gameStoreReducer, bootState.initialConfig, (initialConfig) => ({
    present: createInitialGameState(initialConfig),
    past: [],
  }));
  const [knockError, setKnockError] = useState<string | null>(null);

  const gameState = gameStore.present;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(gameState.config));
    } catch {
      // Ignore storage failures in unsupported contexts.
    }
  }, [gameState.config]);

  useEffect(() => {
    try {
      if (isConfigWithoutProgress(gameState)) {
        return;
      }

      window.localStorage.setItem(STORAGE_RESUME_KEY, JSON.stringify(gameState));
      setSavedGameState(gameState);
    } catch {
      // Ignore storage failures in unsupported contexts.
    }
  }, [gameState]);

  useEffect(() => {
    if (gameState.ui.screen !== 'knock-opponent' && opponentPickerPage !== 0) {
      setOpponentPickerPage(0);
    }
  }, [gameState.ui.screen, opponentPickerPage]);

  function applyGameUpdate(updater: (current: GameState) => GameState, trackUndo = true) {
    dispatchGameStore({
      type: 'apply',
      updater,
      trackUndo,
    });
  }

  const { config, ui } = gameState;
  const playerEntries = useMemo(
    () =>
      ([0, 1] as PlayerIndex[]).map((playerIndex) => ({
        playerIndex,
        name: getPlayerName(config, playerIndex),
        score: gameState.totals[playerIndex],
      })),
    [config, gameState.totals],
  );
  const currentDealerName = getPlayerName(config, ui.currentDealerIndex);
  const currentHandNumber = gameState.hands.length + 1;
  const winnerIndex = getWinnerIndex(gameState.totals, config.targetScore);
  const winnerName = winnerIndex === null ? null : getPlayerName(config, winnerIndex);
  const canStartGame = config.playerNames.every((name) => name.trim().length > 0);
  const canUndo = gameStore.past.length > 0;

  const pendingKnockerIndex = ui.pendingKnockerIndex;
  const pendingOpponentIndex = pendingKnockerIndex === null ? null : getOpponentIndex(pendingKnockerIndex);
  const pendingKnockerName = pendingKnockerIndex === null ? null : getPlayerName(config, pendingKnockerIndex);
  const pendingOpponentName = pendingOpponentIndex === null ? null : getPlayerName(config, pendingOpponentIndex);

  const knockSelectionMax = Math.min(100, Math.max(1, config.knockLimit));
  const knockerDeadwoodChoices = useMemo(
    () => Array.from({ length: knockSelectionMax }, (_, index) => index + 1),
    [knockSelectionMax],
  );
  const opponentPageCount = Math.ceil((OPPONENT_DEADWOOD_MAX + 1) / OPPONENT_PAGE_SIZE);
  const clampedOpponentPickerPage = Math.max(0, Math.min(opponentPickerPage, opponentPageCount - 1));
  const opponentPageStart = clampedOpponentPickerPage * OPPONENT_PAGE_SIZE;
  const opponentPageEnd = Math.min(OPPONENT_DEADWOOD_MAX, opponentPageStart + OPPONENT_PAGE_SIZE - 1);
  const opponentDeadwoodChoices = useMemo(
    () => Array.from({ length: opponentPageEnd - opponentPageStart + 1 }, (_, index) => opponentPageStart + index),
    [opponentPageEnd, opponentPageStart],
  );

  const headerLine = useMemo(() => {
    if (ui.screen === 'config') {
      return 'Gin Rummy Scorer';
    }

    if (ui.screen === 'hand') {
      return `Hand ${currentHandNumber}: ${currentDealerName} deals`;
    }

    if (ui.screen === 'knock-knocker') {
      return pendingKnockerName
        ? `${pendingKnockerName} knocked: choose ${pendingKnockerName}'s deadwood`
        : 'Knock';
    }

    if (ui.screen === 'knock-opponent') {
      return pendingOpponentName
        ? `${pendingKnockerName} knocked: choose ${pendingOpponentName}'s deadwood`
        : 'Knock';
    }

    return winnerName ? `${winnerName} wins` : 'Game Complete';
  }, [
    currentDealerName,
    currentHandNumber,
    pendingKnockerName,
    pendingOpponentName,
    ui.screen,
    winnerName,
  ]);

  function updateConfig(updater: (currentConfig: Config) => Config) {
    applyGameUpdate(
      (currentState) => ({
        ...currentState,
        config: sanitizeConfig(updater(currentState.config)),
      }),
      false,
    );
  }

  function onNumericConfigChange(
    key: 'targetScore' | 'knockLimit' | 'ginBonus' | 'undercutBonus',
    value: string,
  ) {
    const parsed = Number.parseInt(value, 10);

    updateConfig((currentConfig) => ({
      ...currentConfig,
      [key]: Number.isFinite(parsed) ? parsed : currentConfig[key],
    }));
  }

  function onPlayerNameChange(playerIndex: PlayerIndex, value: string) {
    updateConfig((currentConfig) => {
      const nextNames: [string, string] = [...currentConfig.playerNames] as [string, string];
      nextNames[playerIndex] = value;

      return {
        ...currentConfig,
        playerNames: nextNames,
      };
    });
  }

  function startGame() {
    setKnockError(null);

    applyGameUpdate((currentState) => {
      const normalizedConfig = sanitizeConfig(currentState.config);

      if (normalizedConfig.playerNames.some((name) => name.trim().length === 0)) {
        return currentState;
      }

      return {
        config: normalizedConfig,
        hands: [],
        totals: createZeroTotals(),
        ui: {
          screen: 'hand',
          currentDealerIndex: normalizedConfig.firstDealerIndex,
          pendingKnockerIndex: null,
          pendingDeadwood: createZeroTotals(),
        },
      };
    });
  }

  function resumeSavedGame() {
    if (!savedGameState) {
      return;
    }

    setKnockError(null);

    applyGameUpdate(() => savedGameState);
  }

  function moveToNextHand(
    action: 'gin' | 'knock',
    actorIndex: PlayerIndex,
    deadwood: PlayerTotals,
    award: HandAward,
  ) {
    applyGameUpdate((currentState) => buildStateAfterHand(currentState, action, actorIndex, deadwood, award));
  }

  function recordGin(ginnerIndex: PlayerIndex) {
    setKnockError(null);
    const award = calculateGinAward(ginnerIndex, config.ginBonus);
    moveToNextHand('gin', ginnerIndex, createZeroTotals(), award);
  }

  function beginKnockEntry(knockerIndex: PlayerIndex) {
    setKnockError(null);

    applyGameUpdate((currentState) => ({
      ...currentState,
      ui: {
        ...currentState.ui,
        screen: 'knock-knocker',
        pendingKnockerIndex: knockerIndex,
        pendingDeadwood: createZeroTotals(),
      },
    }));
  }

  function selectKnockerDeadwood(value: number) {
    if (pendingKnockerIndex === null) {
      return;
    }

    const selected = sanitizeWholeNumber(value, 1, 1, knockSelectionMax);
    setKnockError(null);
    setOpponentPickerPage(0);

    applyGameUpdate((currentState) => {
      if (currentState.ui.pendingKnockerIndex === null) {
        return currentState;
      }

      const nextDeadwood: PlayerTotals = [...currentState.ui.pendingDeadwood] as PlayerTotals;
      nextDeadwood[currentState.ui.pendingKnockerIndex] = selected;

      return {
        ...currentState,
        ui: {
          ...currentState.ui,
          screen: 'knock-opponent',
          pendingDeadwood: nextDeadwood,
        },
      };
    });
  }

  function backToKnockerSelection() {
    setKnockError(null);
    setOpponentPickerPage(0);

    applyGameUpdate((currentState) => ({
      ...currentState,
      ui: {
        ...currentState.ui,
        screen: 'knock-knocker',
      },
    }));
  }

  function cancelKnockEntry() {
    setKnockError(null);
    setOpponentPickerPage(0);

    applyGameUpdate((currentState) => ({
      ...currentState,
      ui: {
        ...currentState.ui,
        screen: 'hand',
        pendingKnockerIndex: null,
        pendingDeadwood: createZeroTotals(),
      },
    }));
  }

  function selectOpponentDeadwood(value: number) {
    if (pendingKnockerIndex === null || pendingOpponentIndex === null) {
      return;
    }

    const selected = sanitizeWholeNumber(value, 0, 0, OPPONENT_DEADWOOD_MAX);
    const deadwood: PlayerTotals = [...ui.pendingDeadwood] as PlayerTotals;
    deadwood[pendingOpponentIndex] = selected;

    try {
      const award = calculateKnockAward(
        pendingKnockerIndex,
        deadwood,
        config.knockLimit,
        config.undercutBonus,
      );

      setKnockError(null);
      moveToNextHand('knock', pendingKnockerIndex, deadwood, award);
    } catch (error) {
      setKnockError(
        error instanceof Error ? error.message : 'Unable to score this hand. Please check values.',
      );
    }
  }

  function changeOpponentPage(nextPage: number) {
    setOpponentPickerPage(Math.max(0, Math.min(nextPage, opponentPageCount - 1)));
  }

  function undoLastAction() {
    if (!canUndo) {
      return;
    }

    setKnockError(null);
    dispatchGameStore({ type: 'undo' });
  }

  function newGame() {
    setKnockError(null);
    setSavedGameState(null);

    try {
      window.localStorage.removeItem(STORAGE_RESUME_KEY);
    } catch {
      // Ignore storage failures in unsupported contexts.
    }

    applyGameUpdate((currentState) => createInitialGameState(currentState.config));
  }

  function renderScoreRibbon() {
    if (ui.screen === 'config') {
      return null;
    }

    const leaderIndex =
      gameState.totals[0] === gameState.totals[1]
        ? null
        : gameState.totals[0] > gameState.totals[1]
          ? (0 as PlayerIndex)
          : (1 as PlayerIndex);
    const gap = Math.abs(gameState.totals[0] - gameState.totals[1]);

    return (
      <section className="score-ribbon" aria-label="Running scores">
        <div className="score-ribbon-track">
          {playerEntries.map((entry) => {
            const isLeading = leaderIndex === entry.playerIndex;

            return (
              <article className={`score-chip${isLeading ? ' is-leading' : ''}`} key={entry.playerIndex}>
                <p className="score-chip-name">{entry.name}</p>
                <p className="score-chip-value">{entry.score}</p>
                <p className="score-chip-status">
                  {leaderIndex === null ? 'Tied' : isLeading ? 'Leading' : 'Chasing'}
                </p>
              </article>
            );
          })}
        </div>
        <p className="score-ribbon-summary">
          {leaderIndex === null ? 'Scores are tied' : `${getPlayerName(config, leaderIndex)} leads by ${gap}`}
        </p>
      </section>
    );
  }

  function renderHandLogResult(hand: HandRecord): string {
    const actorName = getPlayerName(config, hand.actorIndex);

    if (hand.action === 'gin') {
      return `${actorName} gin`;
    }

    return `${actorName} knock`;
  }

  const isGameComplete = ui.screen === 'summary' && winnerIndex !== null;

  return (
    <div className="app-shell">
      <header className="app-header is-game-header">
        <h1 className="app-title">{headerLine}</h1>
        <div className="header-game-actions">
          <button
            type="button"
            onClick={undoLastAction}
            className="secondary-button header-icon-button"
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo"
          >
            ↶
          </button>
        </div>
      </header>

      <main className={`app-content screen-${ui.screen}`}>
        {ui.screen === 'config' && (
          <section className="panel config-panel">
            <div className="form-grid compact-two-col">
              <label className="field">
                <span>Target score</span>
                <input
                  type="number"
                  min={1}
                  value={config.targetScore}
                  onChange={(event) => onNumericConfigChange('targetScore', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Knock limit</span>
                <input
                  type="number"
                  min={1}
                  value={config.knockLimit}
                  onChange={(event) => onNumericConfigChange('knockLimit', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Gin bonus</span>
                <input
                  type="number"
                  min={0}
                  value={config.ginBonus}
                  onChange={(event) => onNumericConfigChange('ginBonus', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Undercut bonus</span>
                <input
                  type="number"
                  min={0}
                  value={config.undercutBonus}
                  onChange={(event) => onNumericConfigChange('undercutBonus', event.target.value)}
                />
              </label>
            </div>

            <div className="config-players-section">
              <p className="section-caption">Players</p>

              <div className="players-grid">
                <label className="field">
                  <span>P1</span>
                  <input
                    type="text"
                    maxLength={18}
                    value={config.playerNames[0]}
                    placeholder="Player 1"
                    onChange={(event) => onPlayerNameChange(0, event.target.value)}
                  />
                </label>

                <label className="field">
                  <span>P2</span>
                  <input
                    type="text"
                    maxLength={18}
                    value={config.playerNames[1]}
                    placeholder="Player 2"
                    onChange={(event) => onPlayerNameChange(1, event.target.value)}
                  />
                </label>
              </div>

              <label className="field">
                <span>First dealer</span>
                <select
                  value={config.firstDealerIndex}
                  onChange={(event) => {
                    const nextIndex = Number.parseInt(event.target.value, 10);

                    updateConfig((currentConfig) => ({
                      ...currentConfig,
                      firstDealerIndex: normalizePlayerIndex(nextIndex),
                    }));
                  }}
                >
                  <option value={0}>{fallbackPlayerName(config.playerNames[0], 0)}</option>
                  <option value={1}>{fallbackPlayerName(config.playerNames[1], 1)}</option>
                </select>
              </label>
            </div>
          </section>
        )}

        {ui.screen === 'hand' && (
          <section className="panel playing-panel">
            {renderScoreRibbon()}
            <p className="subtitle">Select who knocked or went gin.</p>

            <div className="hand-action-grid">
              {playerEntries.map((entry) => (
                <article className="hand-action-card" key={entry.playerIndex}>
                  <p className="hand-action-name">{entry.name}</p>
                  <div className="hand-action-buttons">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => beginKnockEntry(entry.playerIndex)}
                    >
                      Knock
                    </button>
                    <button
                      type="button"
                      className="primary-action"
                      onClick={() => recordGin(entry.playerIndex)}
                    >
                      Gin
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {ui.screen === 'knock-knocker' && pendingKnockerIndex !== null && (
          <section className="panel bidding-panel">
            {renderScoreRibbon()}
            <p className="subtitle">Select {pendingKnockerName}&apos;s deadwood.</p>

            <div className="score-choice-grid score-choice-grid-knocker">
              {knockerDeadwoodChoices.map((value) => (
                <button
                  type="button"
                  key={value}
                  className={`score-choice${ui.pendingDeadwood[pendingKnockerIndex] === value ? ' is-selected' : ''}`}
                  onClick={() => selectKnockerDeadwood(value)}
                  aria-label={`Knocker deadwood ${value}`}
                >
                  {value}
                </button>
              ))}
            </div>

            <p className="helper-text">Knock limit: {config.knockLimit}</p>
            {knockError && <p className="error-message">{knockError}</p>}
          </section>
        )}

        {ui.screen === 'knock-opponent' && pendingOpponentIndex !== null && (
          <section className="panel bidding-panel">
            {renderScoreRibbon()}
            <p className="subtitle">Select {pendingOpponentName}&apos;s deadwood (0-100).</p>
            <div className="score-page-controls" role="group" aria-label="Deadwood page selector">
              <button
                type="button"
                className="secondary-button score-page-button"
                onClick={() => changeOpponentPage(clampedOpponentPickerPage - 1)}
                disabled={clampedOpponentPickerPage === 0}
                aria-label="Previous deadwood page"
              >
                Prev
              </button>
              <p className="score-page-label">
                {opponentPageStart}-{opponentPageEnd}
              </p>
              <button
                type="button"
                className="secondary-button score-page-button"
                onClick={() => changeOpponentPage(clampedOpponentPickerPage + 1)}
                disabled={clampedOpponentPickerPage >= opponentPageCount - 1}
                aria-label="Next deadwood page"
              >
                Next
              </button>
            </div>

            <div className="score-choice-grid score-choice-grid-opponent">
              {opponentDeadwoodChoices.map((value) => (
                <button
                  type="button"
                  key={value}
                  className="score-choice"
                  onClick={() => selectOpponentDeadwood(value)}
                  aria-label={`Opponent deadwood ${value}`}
                >
                  {value}
                </button>
              ))}
            </div>

            <p className="helper-text">Tap a value to score this hand.</p>
            {knockError && <p className="error-message">{knockError}</p>}
          </section>
        )}

        {ui.screen === 'summary' && (
          <section className="panel summary-panel">
            {renderScoreRibbon()}
            <p className="summary-heading">Final Scores</p>
            <table className="table-felt summary-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {playerEntries.map((entry) => (
                  <tr key={entry.playerIndex}>
                    <td>{entry.name}</td>
                    <td>{entry.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="summary-heading">Hand Log</p>
            <table className="table-felt game-summary-table">
              <thead>
                <tr>
                  <th>H</th>
                  <th>Dealer</th>
                  <th>Result</th>
                  <th>Award</th>
                  <th>{getPlayerName(config, 0)} Rem</th>
                  <th>{getPlayerName(config, 1)} Rem</th>
                  <th>Totals</th>
                </tr>
              </thead>
              <tbody>
                {gameState.hands.map((hand) => (
                  <tr key={hand.handNumber}>
                    <td>{hand.handNumber}</td>
                    <td>{getPlayerName(config, hand.dealerIndex)}</td>
                    <td>{renderHandLogResult(hand)}</td>
                    <td>
                      {getPlayerName(config, hand.awardedToIndex)} +{hand.awardedPoints}
                      {hand.undercut ? ' (UC)' : ''}
                    </td>
                    <td>{hand.deadwood[0]}</td>
                    <td>{hand.deadwood[1]}</td>
                    <td>
                      {hand.totalsAfterHand[0]}-{hand.totalsAfterHand[1]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>

      <footer className="app-footer">
        {ui.screen === 'config' && (
          <div className="footer-actions config-two-col">
            <p className="footer-version">Version {APP_VERSION}</p>
            {savedGameState ? (
              <button type="button" onClick={resumeSavedGame}>
                Resume
              </button>
            ) : (
              <button type="button" disabled>
                Resume
              </button>
            )}

            <button type="button" className="primary-action" onClick={startGame} disabled={!canStartGame}>
              Start Game
            </button>
          </div>
        )}

        {ui.screen === 'hand' && (
          <div className="footer-actions">
            <button type="button" className="secondary-button" onClick={newGame}>
              Reset Game
            </button>
          </div>
        )}

        {ui.screen === 'knock-knocker' && (
          <div className="footer-actions">
            <button type="button" className="secondary-button" onClick={cancelKnockEntry}>
              Cancel
            </button>
          </div>
        )}

        {ui.screen === 'knock-opponent' && (
          <div className="footer-actions config-two-col">
            <button type="button" className="secondary-button" onClick={cancelKnockEntry}>
              Cancel
            </button>
            <button type="button" className="secondary-button" onClick={backToKnockerSelection}>
              Back
            </button>
          </div>
        )}

        {ui.screen === 'summary' && (
          <div className="footer-actions">
            <p className="footer-note">{isGameComplete && winnerName ? `${winnerName} reached ${config.targetScore}` : 'Game Over'}</p>
            <button type="button" className="primary-action" onClick={newGame}>
              New Game
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}

export default App;
