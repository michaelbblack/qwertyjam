import { describe, expect, it } from 'vitest';
import { ScoreEngine } from '../../src/engine/ScoreEngine';
import { TimingEngine, type TimingGrade } from '../../src/engine/TimingEngine';

const play = (...grades: TimingGrade[]) => {
  const engine = new ScoreEngine();
  for (const g of grades) engine.registerHit(g);
  return engine;
};
const times = (n: number, grade: TimingGrade) => Array<TimingGrade>(n).fill(grade);

describe('score', () => {
  it('multiplies from combos of 10, 25 and 50, which is also where the venue grows', () => {
    const multiplierAt = (combo: number) => play(...times(combo, 'perfect')).getComboMultiplierValue();
    expect([9, 10, 24, 25, 49, 50].map(multiplierAt)).toEqual([1, 2, 2, 3, 3, 4]);
  });

  it('adds up points, combo and accuracy', () => {
    expect(play('perfect', 'great', 'good', 'miss', 'perfect').getState()).toMatchObject({
      score: 900, combo: 1, maxCombo: 3, totalNotes: 5, accuracy: 65,
    });
  });

  it('turns accuracy into a letter', () => {
    const letter = (perfects: number) => play(...times(perfects, 'perfect'), ...times(100 - perfects, 'miss')).getLetterGrade();
    expect([95, 94, 90, 80, 70, 60, 59].map(letter)).toEqual(['S', 'A', 'A', 'B', 'C', 'D', 'F']);
  });
});

describe('timing', () => {
  const engine = (speed = 1) => {
    const t = new TimingEngine(120, speed);
    t.buildSchedule([{ note: 'C4', beat: 2, duration: 1 }, { note: 'C4', beat: 4, duration: 1 }]);
    return t;
  };

  it.each([[0.04, 'perfect'], [0.05, 'great'], [0.1, 'good'], [0.14, 'miss']] as const)('grades %f s off as %s', (off, grade) => {
    expect(engine().gradeInput('C4', 1 - off + 1e-9)?.grade).toBe(grade);
    expect(engine().gradeInput('C4', 1 + off - 1e-9)?.grade).toBe(grade);
  });

  it('matches the nearest note of that pitch, and nothing half a second away', () => {
    expect(engine().gradeInput('C4', 1.6)?.noteIndex).toBe(1);
    expect(engine().gradeInput('D4', 1)).toBeNull();
    expect(engine().gradeInput('C4', 0.4)).toBeNull();
  });

  it('stretches with speed and keeps what was already hit', () => {
    const t = engine();
    t.gradeInput('C4', 1);
    t.setSpeed(0.5);
    expect(t.noteSchedule.map((n) => [n.time, n.grade])).toEqual([[2, 'perfect'], [4, null]]);
  });
});
