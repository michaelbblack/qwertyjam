import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react';
import { motion } from 'framer-motion';
import { useGameStore } from '../game/store';
import { getRecord } from '../game/records';
import { KEY_PRIORITY, useKeyScope } from './input/keyScope';
import { TapeMenu, type KeyPart, type TapeItem } from './parts/TapeMenu';
import { CrowdStrip, type CrowdStripHandle } from './results/CrowdStrip';
import { KeyReport, type KeyReportHandle } from './results/KeyReport';
import { Pace } from './results/pace';
import { previousBestAccuracy } from './results/previousBest';
import { Replay } from './results/replay';
import { ResultScene } from './results/ResultScene';
import { playReveal, type RevealStage } from './results/reveal';
import { describeRun, slowerSpeed, type ResultRun } from './results/run';
import { SettlementSheet, type SheetHandle } from './results/SettlementSheet';
import { Sticker } from './stickers/Sticker';
import { fontsReady } from './theme/fonts';
import { stickerMotion } from './theme/motion';
import { useDirector } from './transition/Director';
import './results/results.css';

const GRADE_C = 2;
const GRADE_B = 3;
const HEADLINE_REM = 3.7;
const BUTTON_GUARD_MS = 320; // an Enter meant to skip must not press a button that has only just appeared
const OPENING_SEC = 7; // of a full combo, played back by the instrument itself
const OPENING_VELOCITY = 0.45;

// Read once, when the screen mounts: the store clears all this when the next run is launched from here
function readRun(): ResultRun | null {
  const { earlyResults, getResults, recordInfo, progressInfo, controller } = useGameStore.getState();
  const results = earlyResults ?? getResults();
  if (!results) return null;
  const { song, layerIndex } = results;
  return describeRun({
    results,
    early: earlyResults !== null,
    recordInfo,
    progressInfo,
    previousBest: earlyResults
      ? (getRecord(song.id, layerIndex)?.accuracy ?? null)
      : previousBestAccuracy(song.id, layerIndex),
    keyForNote: (note) => controller.getKeyForNote(note),
  });
}

export function Results(): JSX.Element | null {
  const [run] = useState(readRun);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  useEffect(() => {
    if (!run) returnToMenu(); // nothing was played
  }, [run, returnToMenu]);

  return run && <Settlement run={run} />;
}

function Settlement({ run }: { run: ResultRun }): JSX.Element {
  const { covered, launch } = useDirector();
  const canvas = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<SheetHandle>(null);
  const strip = useRef<CrowdStripHandle>(null);
  const report = useRef<KeyReportHandle>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const menu = useRef<KeyPart>(null);
  const pace = useRef<Pace>(null);
  const replay = useRef<Replay>(null);
  const buttonsLiveAt = useRef(0);

  const [headline, setHeadline] = useState(false);
  const [stamped, setStamped] = useState(false);
  const [reported, setReported] = useState(false);
  const [ready, setReady] = useState(false);
  const [xpCounted, setXpCounted] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [walking, setWalking] = useState(false);
  const award = run.achievements[0];

  useEffect(() => {
    if (!canvas.current) return;
    const scene = new ResultScene(canvas.current, run);
    const player = new Replay(run, useGameStore.getState().controller.audioEngine, (lit) => report.current?.light(lit));
    const clock = new Pace();
    pace.current = clock;
    replay.current = player;
    const stage: RevealStage = {
      flick: (grade) => scene.flick(grade),
      dark: () => scene.dark(),
      slam: () => scene.slam(),
      partial: () => scene.partial(),
      headline: () => setHeadline(true),
      sheet: () => sheet.current?.drop(),
      score: (points) => sheet.current?.score(points),
      row: (pair) => sheet.current?.row(pair),
      strip: () => sheet.current?.strip(),
      growStrip: (share) => strip.current?.grow(share),
      wholeSheet: () => sheet.current?.whole(),
      stamp: () => setStamped(true),
      keyReport: () => setReported(true),
      ready: () => {
        setReady(true);
        if (run.fullCombo) player.play(0, OPENING_SEC, OPENING_VELOCITY);
      },
      xpLine: () => setXpCounted(true),
      xpBar: (fraction, ms) => sheet.current?.xpBar(fraction, ms),
      level: (level) => sheet.current?.level(level),
      sticker: () => setStuck(true),
      finished: () => {
        const shownAchievementId = run.early ? null : (run.achievements[0]?.id ?? null);
        window.dispatchEvent(new CustomEvent('keytar:reveal-done', { detail: { shownAchievementId } }));
      },
    };
    void playReveal(run, stage, clock);
    return () => {
      clock.stop();
      player.stop();
      scene.dispose();
    };
  }, [run]);

  // The longest lines get smaller type, so they stay clear of the sticker, or of the sheet when there is none
  useLayoutEffect(() => {
    const el = title.current;
    if (!el) return;
    const room = award && run.grade >= GRADE_C ? 31.5 : 40;
    const fit = () => {
      el.style.fontSize = '';
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const shrink = (room * rem) / el.offsetWidth;
      if (shrink < 1) el.style.fontSize = `${HEADLINE_REM * shrink}rem`;
    };
    fit();
    void fontsReady().then(fit);
  }, [run, award]);

  // Counted from when the buttons are really there, however slow the frame
  useLayoutEffect(() => {
    if (ready) buttonsLiveAt.current = performance.now() + BUTTON_GUARD_MS;
  }, [ready]);

  // On the way out the instrument stops playing by itself
  useEffect(() => {
    if (covered) replay.current?.stop();
  }, [covered]);

  const items = useMemo((): TapeItem[] => {
    const { selectSong, setSpeed, startGame, returnToMenu } = useGameStore.getState();
    const playAt = (speed: number) => (button: HTMLButtonElement) => {
      selectSong(run.song, run.layerIndex);
      setSpeed(speed);
      void launch(button.getBoundingClientRect(), () => startGame());
    };
    const setList: TapeItem = { label: 'Set list', note: 'pick another', onSelect: () => returnToMenu() };
    if (run.early) return [{ label: 'From the top', note: 'play the whole set', onSelect: playAt(run.speed) }, setList];
    const encore: TapeItem = { label: 'Encore', note: 'play it again', onSelect: playAt(run.speed) };
    const slow = slowerSpeed(run.speed);
    if (run.grade >= GRADE_B || slow === null) return [encore, setList];
    const slower: TapeItem = { label: 'Slower', note: `at ${slow.toFixed(2)}×`, onSelect: playAt(slow) };
    return run.grade < GRADE_C ? [slower, encore, setList] : [encore, slower, setList];
  }, [run, launch]);

  const onWalk = (on: boolean) => {
    setWalking(on);
    if (!on) menu.current?.focus();
  };

  useKeyScope(KEY_PRIORITY.screen, (e) => {
    if (walking) {
      strip.current?.key(e);
      return;
    }
    if (e.repeat) return;
    if (e.key === 'Escape') {
      useGameStore.getState().returnToMenu();
      return;
    }
    const confirm = e.key === 'Enter' || e.key === ' ';
    if (!ready) {
      if (confirm) pace.current?.skip();
      return;
    }
    if (confirm && performance.now() < buttonsLiveAt.current) {
      buttonsLiveAt.current = performance.now() + 200; // still hammering: wait for a pause
      return;
    }
    if (e.key === 'ArrowUp') strip.current?.enter();
    else menu.current?.key(e);
  });

  const dead = !run.early && run.grade < GRADE_C;
  return (
    <section className={`screen results${dead ? ' dead' : ''}${walking ? ' walking' : ''}`} aria-labelledby="results-headline">
      <canvas ref={canvas} className="house" aria-hidden="true" />
      <div className={`gradecap${headline ? ' show' : ''}`}>
        <p>{run.summary}</p>
        <h1 ref={title} id="results-headline">{run.headline}</h1>
      </div>
      <KeyReport ref={report} run={run} shown={reported} />
      <div className="award" aria-live="polite">
        {stuck && award && (
          <>
            <motion.div variants={stickerMotion} initial="from" animate="shown">
              <Sticker id={award.id} />
            </motion.div>
            <p>
              <b>{award.name}</b>
              {award.desc}
            </p>
          </>
        )}
      </div>
      <SettlementSheet ref={sheet} run={run} stamped={stamped} xpCounted={xpCounted}>
        <CrowdStrip ref={strip} run={run} replay={() => replay.current} active={ready} walking={walking} onWalk={onWalk} />
      </SettlementSheet>
      <div className="next">{ready && <TapeMenu ref={menu} items={items} row autoFocus label="What next" />}</div>
      <p className="sr" role="status">
        {ready && `${run.early ? run.summary : `Grade ${run.letter}`}. ${run.score.toLocaleString('en-US')} points. ${run.headline}.`}
      </p>
    </section>
  );
}
