import type { PlayerIndex, PlayerTotals } from './lib/rules';

export type Screen = 'config' | 'hand' | 'knock-knocker' | 'knock-opponent' | 'summary';

export interface Config {
  targetScore: number;
  knockLimit: number;
  ginBonus: number;
  undercutBonus: number;
  playerNames: [string, string];
  firstDealerIndex: PlayerIndex;
}

export interface HandRecord {
  handNumber: number;
  dealerIndex: PlayerIndex;
  action: 'gin' | 'knock';
  actorIndex: PlayerIndex;
  deadwood: PlayerTotals;
  awardedToIndex: PlayerIndex;
  awardedPoints: number;
  undercut: boolean;
  totalsAfterHand: PlayerTotals;
}

export interface UIState {
  screen: Screen;
  currentDealerIndex: PlayerIndex;
  pendingKnockerIndex: PlayerIndex | null;
  pendingDeadwood: PlayerTotals;
}

export interface GameState {
  config: Config;
  hands: HandRecord[];
  totals: PlayerTotals;
  ui: UIState;
}
