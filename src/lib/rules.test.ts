import {
  applyAward,
  calculateGinAward,
  calculateKnockAward,
  getWinnerIndex,
} from './rules';

describe('gin scoring', () => {
  it('awards only the configured gin bonus to the player who called gin', () => {
    expect(calculateGinAward(0, 25)).toEqual({
      awardedToIndex: 0,
      awardedPoints: 25,
      undercut: false,
    });

    expect(calculateGinAward(1, 30)).toEqual({
      awardedToIndex: 1,
      awardedPoints: 30,
      undercut: false,
    });
  });
});

describe('knock scoring', () => {
  it('awards deadwood difference to the knocker when the knocker is lower', () => {
    expect(calculateKnockAward(0, [6, 11], 10, 10)).toEqual({
      awardedToIndex: 0,
      awardedPoints: 5,
      undercut: false,
    });
  });

  it('awards deadwood difference plus undercut bonus to opponent on undercut', () => {
    expect(calculateKnockAward(0, [8, 8], 10, 10)).toEqual({
      awardedToIndex: 1,
      awardedPoints: 10,
      undercut: true,
    });

    expect(calculateKnockAward(1, [4, 9], 10, 12)).toEqual({
      awardedToIndex: 0,
      awardedPoints: 17,
      undercut: true,
    });
  });

  it('rejects knocks above the configured knock limit', () => {
    expect(() => calculateKnockAward(0, [11, 20], 10, 10)).toThrow(
      'Knocker deadwood cannot exceed 10.',
    );
  });
});

describe('totals and winner', () => {
  it('applies hand awards to running totals', () => {
    const totalsAfterGin = applyAward([0, 0], calculateGinAward(0, 25));
    expect(totalsAfterGin).toEqual([25, 0]);

    const totalsAfterKnock = applyAward(totalsAfterGin, calculateKnockAward(1, [15, 5], 10, 10));
    expect(totalsAfterKnock).toEqual([25, 10]);
  });

  it('returns winner index once target score is reached', () => {
    expect(getWinnerIndex([99, 98], 100)).toBeNull();
    expect(getWinnerIndex([100, 70], 100)).toBe(0);
    expect(getWinnerIndex([45, 120], 100)).toBe(1);
  });
});
