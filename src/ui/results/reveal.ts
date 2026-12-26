// The order in which the night is told: rejected grades flick past, the dark, the grade, the sheet line by line,
// the strip, the stamp, the key report, the buttons, then XP and the sticker.
import { cues } from '../sound/cues';
import type { Pace } from './pace';
import type { ResultRun } from './run';

export interface RevealStage {
  flick(grade: number): void; // a rejected letter, dim
  dark(): void;
  slam(): void; // the real grade
  partial(): void; // how far a cut set got
  headline(): void;
  sheet(): void; // the sheet drops in, showing down to the score
  score(points: number): void;
  row(pair: number): void; // feed the sheet to this pair of rows
  strip(): void; // feed to the crowd strip
  growStrip(share: number): void;
  wholeSheet(): void;
  stamp(): void;
  keyReport(): void;
  ready(): void; // buttons are up
  xpLine(): void;
  xpBar(fraction: number, ms: number): void;
  level(level: number): void;
  sticker(): void;
  finished(): void; // toasts may play again
}

const FLICK_MS = [210, 170, 135, 105, 80];
const GRADE_C = 2;
const GRADE_A = 4;
const GRADE_S = 5;
const ROW_PAIRS = 4;
const SCORE_STEPS = 22;
const STRIP_STEPS = 18;

async function showGrade(run: ResultRun, stage: RevealStage, pace: Pace): Promise<boolean> {
  if (run.early) {
    stage.partial();
    cues.lamp(0);
    setTimeout(cues.drop, 160);
    return true;
  }
  for (let i = 0; i < run.grade && !pace.skipped; i++) {
    stage.flick(i);
    cues.lamp(i);
    if (!(await pace.wait(FLICK_MS[i]))) return false;
  }
  stage.dark();
  const kind = run.grade >= GRADE_C;
  if (kind && !pace.skipped) cues.roll(0.45);
  if (!(await pace.wait(kind ? 470 : 200))) return false;
  stage.slam();
  if (kind) {
    cues.slam();
    cues.lamp(run.grade, true);
  } else {
    cues.drop();
    setTimeout(cues.latch, 260);
  }
  if (run.grade >= GRADE_A) cues.cheer(run.grade === GRADE_S ? 1.4 : 1.2);
  return true;
}

async function feedSheet(run: ResultRun, stage: RevealStage, pace: Pace): Promise<boolean> {
  stage.sheet();
  cues.tape();
  if (!(await pace.wait(420))) return false;
  for (let i = 1; i <= SCORE_STEPS && !pace.skipped; i++) {
    stage.score(Math.round(run.score * (1 - (1 - i / SCORE_STEPS) ** 3)));
    if (i % 3 === 0) cues.tick();
    if (!(await pace.wait(22))) return false;
  }
  stage.score(run.score);
  for (let pair = 0; pair < ROW_PAIRS && !pace.skipped; pair++) {
    stage.row(pair);
    cues.tick();
    cues.move(pair * 2);
    if (!(await pace.wait(95))) return false;
  }
  stage.strip();
  for (let i = 1; i <= STRIP_STEPS && !pace.skipped; i++) {
    stage.growStrip(i / STRIP_STEPS);
    if (!(await pace.wait(18))) return false;
  }
  stage.growStrip(1);
  stage.wholeSheet();
  return pace.wait(200);
}

// One run can be worth several levels, so the bar fills and rolls over once for each
async function fillXp({ xp }: ResultRun, stage: RevealStage, pace: Pace): Promise<boolean> {
  if (!xp.gained) return true;
  if (!(await pace.rest(260))) return false;
  stage.xpLine();
  const steps = xp.after.level - xp.before.level;
  const ms = steps > 3 ? 210 : 480;
  for (let level = xp.before.level + 1; level <= xp.after.level; level++) {
    stage.xpBar(1, ms);
    if (!(await pace.rest(ms + 30))) return false;
    stage.xpBar(0, 0);
    stage.level(level);
    cues.latch();
    if (level === xp.after.level) cues.slam();
  }
  stage.xpBar(xp.after.progress, 600);
  return true;
}

export async function playReveal(run: ResultRun, stage: RevealStage, pace: Pace): Promise<void> {
  if (!(await pace.wait(450))) return;
  if (!(await showGrade(run, stage, pace))) return;
  if (!(await pace.wait(180))) return;
  stage.headline();
  if (!(await pace.wait(run.early ? 300 : 650))) return;
  if (!(await feedSheet(run, stage, pace))) return;
  if (run.fullCombo || run.newRecord) {
    stage.stamp();
    setTimeout(cues.slam, 130);
  }
  stage.keyReport();
  cues.tape();
  if (!(await pace.wait(260))) return;
  stage.ready();
  if (!(await fillXp(run, stage, pace))) return;

  // Never a sticker on a D or an F: those wait, with the toasts, for the next menu
  if (!run.early && run.grade < GRADE_C) return;
  if (run.achievements.length) {
    if (!(await pace.rest(600))) return;
    stage.sticker();
    cues.tape();
    setTimeout(cues.latch, 120);
  }
  stage.finished();
}
