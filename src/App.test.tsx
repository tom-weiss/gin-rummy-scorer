import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';

function fillRequiredNames() {
  fireEvent.change(screen.getByRole('textbox', { name: 'P1' }), { target: { value: 'Tom' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'P2' }), { target: { value: 'Jane' } });
}

function startGame() {
  fillRequiredNames();
  fireEvent.click(screen.getByRole('button', { name: 'Start Game' }));
}

describe('App', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders setup by default', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Gin Rummy Scorer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeDisabled();
  });

  it('moves directly to the next hand when gin is selected', () => {
    render(<App />);

    startGame();
    expect(screen.getByRole('heading', { name: 'Hand 1: Tom deals' })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Gin' })[0]);

    expect(screen.getByRole('heading', { name: 'Hand 2: Jane deals' })).toBeInTheDocument();

    const scoreRibbon = screen.getByLabelText('Running scores');
    expect(within(scoreRibbon).getByText('Tom')).toBeInTheDocument();
    expect(within(scoreRibbon).getByText('25')).toBeInTheDocument();
    expect(screen.queryByText('Target')).not.toBeInTheDocument();
    expect(screen.queryByText('Dealer')).not.toBeInTheDocument();
  });

  it('scores knock through two score-picking screens and applies undercut', () => {
    render(<App />);

    startGame();

    fireEvent.click(screen.getAllByRole('button', { name: 'Knock' })[0]);
    expect(screen.getByRole('heading', { name: "Tom knocked: choose Tom's deadwood" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Knocker deadwood 8' }));
    expect(screen.getByRole('heading', { name: "Tom knocked: choose Jane's deadwood" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Opponent deadwood 8' }));

    expect(screen.getByRole('heading', { name: 'Hand 2: Jane deals' })).toBeInTheDocument();
    const scoreRibbon = screen.getByLabelText('Running scores');
    expect(within(scoreRibbon).getByText('10')).toBeInTheDocument();
  });

  it('supports global undo across actions', () => {
    render(<App />);

    startGame();
    fireEvent.click(screen.getAllByRole('button', { name: 'Gin' })[0]);
    expect(screen.getByRole('heading', { name: 'Hand 2: Jane deals' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', { name: 'Hand 1: Tom deals' })).toBeInTheDocument();

    const scoreRibbon = screen.getByLabelText('Running scores');
    expect(within(scoreRibbon).getAllByText('0')).toHaveLength(2);
  });

  it('allows navigating back from opponent picker to knocker picker', () => {
    render(<App />);

    startGame();
    fireEvent.click(screen.getAllByRole('button', { name: 'Knock' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Knocker deadwood 8' }));

    expect(screen.getByRole('heading', { name: "Tom knocked: choose Jane's deadwood" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByRole('heading', { name: "Tom knocked: choose Tom's deadwood" })).toBeInTheDocument();
  });

  it('resumes a saved game from local storage', () => {
    window.localStorage.setItem(
      'gin-rummy-scorer-resume-state',
      JSON.stringify({
        config: {
          targetScore: 100,
          knockLimit: 10,
          ginBonus: 25,
          undercutBonus: 10,
          playerNames: ['Tom', 'Jane'],
          firstDealerIndex: 0,
        },
        hands: [
          {
            handNumber: 1,
            dealerIndex: 0,
            action: 'gin',
            actorIndex: 0,
            deadwood: [0, 0],
            awardedToIndex: 0,
            awardedPoints: 35,
            undercut: false,
            totalsAfterHand: [35, 0],
          },
        ],
        totals: [35, 0],
        ui: {
          screen: 'hand',
          currentDealerIndex: 1,
          pendingKnockerIndex: null,
          pendingDeadwood: [0, 0],
        },
      }),
    );

    render(<App />);

    const resumeButton = screen.getByRole('button', { name: 'Resume' });
    expect(resumeButton).toBeEnabled();

    fireEvent.click(resumeButton);

    expect(screen.getByRole('heading', { name: 'Hand 2: Jane deals' })).toBeInTheDocument();
    const scoreRibbon = screen.getByLabelText('Running scores');
    expect(within(scoreRibbon).getByText('Tom')).toBeInTheDocument();
    expect(within(scoreRibbon).getByText('Jane')).toBeInTheDocument();
    expect(within(scoreRibbon).getByText('35')).toBeInTheDocument();
    expect(within(scoreRibbon).getByText('0')).toBeInTheDocument();
  });
});
