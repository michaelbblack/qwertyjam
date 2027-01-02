import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { SONG_LIBRARY } from '../data/songs';
import type { Song } from '../data/songs/types';
import { getBestGradeForSong, getRecord } from '../game/records';
import { useGameStore, type ImportedEntry } from '../game/store';
import { KEY_PRIORITY, useKeyScope } from './input/keyScope';
import { Fader } from './parts/Fader';
import { focusWhenLive, type KeyPart } from './parts/keyPart';
import { partLabels } from './parts/partNames';
import { Switch } from './parts/Switch';
import {
  IMPORT_ROW,
  clockTime,
  isLayerLocked,
  plural,
  rowsFor,
  selectionKey,
  splitImportError,
  tabKey,
  timedNotes,
  type SongRow,
} from './select/chart';
import { HandsMap } from './select/HandsMap';
import { CRATES, LoadingDock, type DockState } from './select/LoadingDock';
import { Preview } from './select/preview';
import { SetList } from './select/SetList';
import { ShortcutBar, type Shortcut } from './select/ShortcutBar';
import { SongTitle } from './select/SongTitle';
import { StagePlot } from './select/StagePlot';
import { planStage } from './select/stagePlan';
import { shake } from './select/useFocusFollows';
import { useTabDrop } from './select/useTabDrop';
import { Wristbands } from './select/Wristbands';
import { cues } from './sound/cues';
import { useDirector } from './transition/Director';
import './select/select.css';

const TAB_EXTENSIONS = '.gp3,.gp4,.gp5,.gpx,.gp';
const PAGE = 8;
const SPEED = { min: 0.25, max: 2, step: 0.05 };
const CRATE_MS = 230;
const HURRY_MS = 60; // the file is already read: do not keep anyone waiting for the crates
const SWITCH_DELAY_MS = 30; // lets the spotlight move before the new part's chart is written
const PRESS_MS = 180;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Where the cursor was when the screen was last left, and what had been played by then
let remembered: { cursor: string; layer: number; played: Song | null } | null = null;

function startingPoint(): { cursor: string; layer: number } {
  const { selectedSong, selectedLayer } = useGameStore.getState();
  if (remembered && remembered.played === selectedSong) return remembered;
  // Come back to whatever was last played rather than the top of the list
  if (selectedSong) return { cursor: selectionKey(selectedSong), layer: selectedLayer };
  return { cursor: SONG_LIBRARY[0].id, layer: 0 };
}

export function SongSelect(): JSX.Element {
  const imported = useGameStore((s) => s.imported);
  const importError = useGameStore((s) => s.importError);
  const loadingSong = useGameStore((s) => s.loadingSong);
  const speed = useGameStore((s) => s.speed);
  const metronome = useGameStore((s) => s.metronome);
  const { selectSong, setSpeed, setScreen, setSettingsOpen, setImportedTrack, toggleMetronome } = useGameStore.getState();
  const { covered, launch } = useDirector();

  const [cursor, setCursor] = useState(() => startingPoint().cursor); // a song's selection key, or the import row
  const [band, setBand] = useState(() => startingPoint()); // the wristband, and the song it was put on for
  const [genre, setGenre] = useState('All');
  const [query, setQuery] = useState('');
  const [wantedPart, setWantedPart] = useState<{ tabId: string; track: number } | null>(null);
  const [loading, setLoading] = useState<{ what: string; crate: number } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null); // the song Delete was pressed on once
  const [pressed, setPressed] = useState(false);
  const [preview] = useState(() => new Preview());

  const list = useRef<HTMLUListElement>(null);
  const genreTabs = useRef<HTMLDivElement>(null);
  const bands = useRef<HTMLDivElement>(null);
  const rack = useRef<HTMLDivElement>(null);
  const fader = useRef<KeyPart>(null);
  const metronomeSwitch = useRef<KeyPart>(null);
  const go = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const importing = useRef(false);
  const wantsPreview = useRef(false); // the next chart to settle gets played
  const mounted = useRef(true);

  // Imported tabs sit at the top of the set, above the built-in songs
  const set = useMemo<SongRow[]>(
    () => [...imported.map((e) => e.song), ...SONG_LIBRARY].map((song, i) => ({ key: selectionKey(song), song, number: i + 1 })),
    [imported],
  );
  const genres = useMemo(() => ['All', ...new Set(set.map((r) => r.song.genre))], [set]);
  const cleared = useMemo(
    () => set.filter(({ song }) => getBestGradeForSong(song.id, song.layers.length) !== null).length,
    [set],
  );

  const rows = rowsFor(set, genre, query);
  const row = cursor === IMPORT_ROW && !query ? undefined : rows.find((r) => r.key === cursor) ?? rows[0];
  const nothing = Boolean(query) && rows.length === 0;
  const song = row?.song ?? null;
  const selected = row?.key ?? (nothing ? null : IMPORT_ROW);
  // A different part can have fewer layers than the one that was selected
  const layer = song && band.cursor === selected ? Math.min(band.layer, song.layers.length - 1) : 0;

  const entry: ImportedEntry | undefined = song?.band && imported.find((e) => e.summary.tabId === song.band?.tabId);
  const tracks = entry?.summary.tracks;
  const plan = useMemo(() => (tracks ? planStage(tracks) : null), [tracks]);
  const track = entry && wantedPart?.tabId === entry.summary.tabId ? wantedPart.track : entry?.trackIndex;
  const switching = entry !== undefined && track !== entry.trackIndex;
  const labels = useMemo(() => partLabels(tracks?.map((t) => t.name) ?? []), [tracks]);
  const partName = labels[tracks?.findIndex((t) => t.index === track) ?? -1] ?? song?.partName ?? 'Lead';

  const notes = useMemo(() => (song ? timedNotes(song, layer) : []), [song, layer]);
  const record = song && getRecord(song.id, layer);

  // --- Moving about ---

  const settle = () => preview.stop();

  // Choosing a song puts focus back on the list, or Enter would still press the last control it was on
  const focusList = () => list.current?.focus({ preventScroll: true });

  const pick = (key: string, quiet = false) => {
    if (key === selected) return;
    settle();
    setRemoving(null);
    wantsPreview.current = key !== IMPORT_ROW && !quiet;
    setCursor(key);
    setBand({ cursor: key, layer: 0 });
    setWantedPart(null);
    setFresh(null);
    if (key !== IMPORT_ROW && !importing.current) forgetImportError();
    if (!quiet) cues.move(rows.findIndex((r) => r.key === key));
  };

  const step = (by: number, wrap: boolean) => {
    const keys = rows.map((r) => r.key);
    if (!query) keys.push(IMPORT_ROW);
    if (keys.length === 0) return;
    focusList();
    const to = keys.indexOf(selected ?? '') + by;
    pick(keys[wrap ? (to + keys.length) % keys.length : Math.max(0, Math.min(keys.length - 1, to))]);
  };

  const search = (text: string) => {
    focusList();
    cues.tape();
    setQuery(text);
    const first = rowsFor(set, genre, text)[0];
    // Clearing the search stays on the song it found
    if (text && first) pick(first.key);
    else settle();
  };

  const browse = (to: string) => {
    cues.tick();
    setGenre(to);
    setQuery('');
    const next = rowsFor(set, to, '');
    if (next.length > 0 && !next.some((r) => r.key === selected)) pick(next[0].key);
  };

  const goToImportRow = (quiet = false) => {
    focusList();
    setQuery('');
    setGenre('All');
    pick(IMPORT_ROW, quiet);
  };

  const pickPart = (index: number) => {
    if (!entry || index === track) return;
    settle();
    wantsPreview.current = true;
    setWantedPart({ tabId: entry.summary.tabId, track: index });
    setBand({ cursor: tabKey(entry.summary.tabId), layer: 0 });
    cues.latch();
    cues.move(index);
  };

  const stepPart = (by: number) => {
    if (!plan || plan.order.length < 2) return;
    const at = plan.order.indexOf(track ?? -1);
    pickPart(plan.order[(at + by + plan.order.length) % plan.order.length]);
  };

  const pickLayer = (index: number) => {
    if (!song?.layers[index]) return;
    if (isLayerLocked(song, index)) {
      cues.deny();
      shake(bands.current?.children[index]);
      return;
    }
    if (index === layer) return;
    settle();
    wantsPreview.current = false;
    setBand({ cursor: selected ?? '', layer: index });
    cues.latch();
  };

  const nudgeSpeed = (by: number) => {
    const next = Number((Math.round((speed + by) / SPEED.step) * SPEED.step).toFixed(2));
    if (next < SPEED.min || next > SPEED.max) return;
    cues.tick();
    setSpeed(next);
  };

  const flipMetronome = () => {
    toggleMetronome();
    cues.stick(!metronome);
  };

  const leaveFor = (where: () => void) => {
    settle();
    where();
  };

  // The first press asks, the second does it
  const remove = () => {
    if (!entry || !selected || loadingSong || importing.current) return;
    if (removing !== selected) {
      setRemoving(selected);
      cues.deny();
      return;
    }
    const at = rows.findIndex((r) => r.key === selected);
    const next = rows[at + 1] ?? rows[at - 1];
    const { tabId, title } = entry.summary;
    focusList();
    pick(next?.key ?? IMPORT_ROW, true);
    if (!next) setGenre('All');
    cues.tape();
    useGameStore.getState().removeImported(tabId);
    useGameStore.getState().pushToast({ icon: '✓', title: 'Off the set', desc: `${title} is gone. Your scores are kept in case you load it in again.` });
  };

  // --- Going on, and loading in ---

  const goOn = () => {
    if (loadingSong || covered || importing.current) return;
    setPressed(true);
    setTimeout(() => setPressed(false), PRESS_MS);
    if (!song) {
      fileInput.current?.click();
      return;
    }
    if (switching) return; // the part's chart is a moment away
    if (isLayerLocked(song, layer)) {
      cues.deny();
      shake(bands.current?.children[layer]);
      return;
    }
    settle();
    selectSong(song, layer);
    void launch(go.current?.getBoundingClientRect() ?? null, () => useGameStore.getState().startGame());
  };

  const loadIn = async (files: File[]) => {
    if (importing.current || files.length === 0) return;
    importing.current = true;
    goToImportRow(true);
    const what = files.length === 1 ? files[0].name : `${files.length} tabs`;
    const crateArrives = (crate: number) => {
      if (!mounted.current) return;
      setLoading({ what, crate });
      cues.latch();
    };

    // The parser says nothing until it has finished, so the crates roll in on a timer and wait before the last one
    crateArrives(0);
    await wait(CRATE_MS);
    let added: ImportedEntry[] | null = null;
    const reading = useGameStore.getState().importTabFiles(files).then((entries) => (added = entries));
    for (let crate = 1; crate < CRATES - 1; crate++) {
      if (added !== null && (added as ImportedEntry[]).length === 0) break;
      crateArrives(crate);
      await wait(added ? HURRY_MS : CRATE_MS);
    }
    const loaded = await reading;
    if (loaded.length > 0) {
      crateArrives(CRATES - 1);
      await wait(CRATE_MS);
    }
    importing.current = false;
    announce(loaded);
    if (!mounted.current) return;
    setLoading(null);
    if (loaded.length === 0) {
      cues.slam();
      cues.deny();
      return;
    }
    const key = selectionKey(loaded[0].song);
    preview.stop();
    wantsPreview.current = true;
    setQuery('');
    setGenre('All');
    setCursor(key);
    setBand({ cursor: key, layer: 0 });
    setWantedPart(null); // a file loaded in again starts on its usual part
    setFresh(key);
    cues.tape();
    setTimeout(() => cues.latch(), 140);
  };

  // --- Effects ---

  useEffect(() => {
    if (!wantsPreview.current || !song || switching || covered) return;
    wantsPreview.current = false;
    preview.cue(song, notes);
  }, [song, notes, switching, covered, preview]);

  // Move the spotlight first, then write the chart
  useEffect(() => {
    if (!wantedPart) return;
    const timer = setTimeout(() => setImportedTrack(wantedPart.tabId, wantedPart.track), SWITCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [wantedPart, setImportedTrack]);

  // Focus is lost under a cover, so take it back whenever one lifts: on arrival, and after a launch that failed
  useEffect(() => {
    if (!covered && list.current) return focusWhenLive(list.current);
  }, [covered]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      preview.stop();
      forgetImportError();
    };
  }, [preview]);

  useEffect(() => {
    remembered = { cursor: selected ?? cursor, layer, played: useGameStore.getState().selectedSong };
  });

  const hovering = useTabDrop(
    (files) => void loadIn(files),
    () => covered || importing.current || useGameStore.getState().settingsOpen,
  );

  // --- Keys ---

  useKeyScope(KEY_PRIORITY.screen, (e) => {
    if (e.key === 'Tab') return false;
    const focus = document.activeElement;
    const inGenres = genreTabs.current?.contains(focus) ?? false;
    const inRack = rack.current?.contains(focus) ?? false;
    const onSpeed = inRack && focus?.getAttribute('role') === 'slider';

    switch (e.key) {
      case 'ArrowDown': return step(1, true);
      case 'ArrowUp': return step(-1, true);
      case 'PageDown': return step(PAGE, false);
      case 'PageUp': return step(-PAGE, false);
      case 'Home': return step(-Infinity, false);
      case 'End': return step(Infinity, false);
      case 'Delete': return e.repeat ? undefined : remove();
      case 'Backspace':
        if (query) search(query.slice(0, -1));
        return;
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (onSpeed) return void fader.current?.key(e);
        if (e.repeat) return;
        const by = e.key === 'ArrowRight' ? 1 : -1;
        return inGenres ? stepGenre(by) : stepPart(by);
      }
      case 'Escape':
        if (e.repeat) return;
        if (removing) return setRemoving(null);
        return query ? search('') : leaveFor(() => setScreen('title'));
      case 'Enter':
        if (e.repeat) return;
        if (inRack && !onSpeed) metronomeSwitch.current?.key(e);
        else goOn();
        return;
    }

    if (query) {
      if (e.key.length === 1 && !e.repeat) search(query + e.key.toLowerCase());
      return;
    }
    switch (e.key) {
      case '[': return nudgeSpeed(-SPEED.step);
      case ']': return nudgeSpeed(SPEED.step);
    }
    if (e.repeat) return;
    switch (e.key) {
      case ' ':
        if (focus === go.current) goOn();
        else if (inRack && !onSpeed) metronomeSwitch.current?.key(e);
        return;
      case '1':
      case '2':
      case '3': return pickLayer(Number(e.key) - 1);
      case '-': return flipMetronome();
      case ',': return stepGenre(-1);
      case '.': return stepGenre(1);
      case '\\': return goToImportRow();
      case '0': return leaveFor(() => setScreen('profile'));
      case '=': return leaveFor(() => setSettingsOpen(true));
    }
    if (/^\p{L}$/u.test(e.key)) search(e.key.toLowerCase());
  });

  const stepGenre = (by: number) => browse(genres[(genres.indexOf(genre) + by + genres.length) % genres.length]);

  // --- What the case holds ---

  const dock: DockState = loading
    ? { phase: 'loading', ...loading }
    : importError
      ? { phase: 'error', message: importError }
      : { phase: 'waiting' };

  const sure = removing !== null && removing === selected;
  const shortcuts = shortcutsFor(nothing ? 'nothing' : query ? 'searching' : !song ? 'import' : entry ? 'band' : 'solo', {
    importTab: () => goToImportRow(),
    pass: () => leaveFor(() => setScreen('profile')),
    soundCheck: () => leaveFor(() => setSettingsOpen(true)),
    back: () => leaveFor(() => setScreen('title')),
    clear: () => search(''),
    remove,
  }, sure);

  return (
    <>
      <section
        className="screen ss"
        // Clicks leave the keyboard where it was, so Enter always goes on
        onMouseDown={(e) => e.preventDefault()}
      >
        <h1 className="sr">Song select</h1>
        <SetList
          rows={rows}
          withImport={!query}
          selected={selected}
          fresh={fresh}
          genres={genres}
          genre={genre}
          query={query}
          cleared={cleared}
          total={set.length}
          onPick={(key) => (key === selected ? goOn() : pick(key))}
          onGenre={browse}
          onScroll={(direction) => step(direction, false)}
          listRef={list}
          genresRef={genreTabs}
        />
        <div className="ss-case">
          <div className="ss-lid">
            <SongTitle>{song?.title ?? (nothing ? 'Not in the set' : 'Import a tab')}</SongTitle>
            {song && (
              <p>
                {song.artist}, <b>{song.bpm} BPM</b>
                {song.keyName && <>, <b>{song.keyName}</b></>}
                {entry && <>, <b>{clockTime(entry.summary.durationSec)}</b></>}
              </p>
            )}
            {!song && nothing && <p>Nothing here is called <b>{query}</b>. If you have the tab, load it in.</p>}
            {!song && !nothing && <p>Bring your own song. You take one part, the band plays the rest.</p>}
            {song && (
              <div className="ss-best">
                {record ? <><b>{record.grade} {Math.round(record.accuracy)}%</b>personal best</> : 'Not played yet'}
              </div>
            )}
          </div>

          {!song && <LoadingDock state={dock} />}
          {song && entry && plan && (
            <StagePlot
              tracks={entry.summary.tracks}
              labels={labels}
              plan={plan}
              selected={track ?? entry.trackIndex}
              switching={switching}
              notes={notes}
              durationSec={entry.summary.durationSec}
              preview={preview}
              onSelect={pickPart}
              onLocked={() => cues.deny()}
            />
          )}
          {song && !entry && <HandsMap notes={notes} preview={preview} />}

          <div className="ss-controls">
            {song ? (
              <>
                <Wristbands song={song} selected={layer} onPick={pickLayer} groupRef={bands} />
                <div ref={rack}>
                  <b className="lbl">Speed</b>
                  <Fader
                    ref={fader}
                    label="Speed"
                    value={speed}
                    {...SPEED}
                    onChange={setSpeed}
                    format={(v) => `${v.toFixed(2)}×`}
                  />
                  <Switch ref={metronomeSwitch} label="Metronome" on={metronome} onChange={flipMetronome} silent />
                </div>
              </>
            ) : (
              <ol className="ss-steps">
                <li><b>Drop a tab</b>Guitar Pro 3 to 8, from anywhere on your computer</li>
                <li><b>Choose where you stand</b>Every track is a player on the stage plot</li>
                <li><b>The band plays the rest</b>It lands at the top of tonight's set</li>
              </ol>
            )}
            <button
              ref={go}
              type="button"
              className={`ss-go${pressed || loadingSong ? ' press' : ''}`}
              aria-busy={loadingSong || loading !== null}
              onClick={goOn}
            >
              <b>{song ? 'Go on' : nothing ? 'Load in' : 'Browse'}</b>
              <span>{song ? `${plural(song.layers[layer].notes.length, 'note')} as ${partName}` : 'or drop the file anywhere'}</span>
            </button>
          </div>
        </div>
        <ShortcutBar items={shortcuts} />
        <input
          ref={fileInput}
          type="file"
          accept={TAB_EXTENSIONS}
          multiple
          hidden
          data-testid="tab-file-input"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void loadIn(files);
          }}
        />
      </section>
      {hovering && (
        <div className="ss-drop">
          <b>Drop it on the dock</b>
          <span>.gp3 .gp4 .gp5 .gpx .gp</span>
        </div>
      )}
    </>
  );
}

function forgetImportError(): void {
  if (useGameStore.getState().importError) useGameStore.setState({ importError: null });
}

// A card for what came in, and one for what did not when only part of a batch could be read
function announce(loaded: ImportedEntry[]): void {
  if (loaded.length === 0) return;
  const { importError, pushToast } = useGameStore.getState();
  const [{ summary }] = loaded;
  pushToast({
    icon: '✓',
    title: 'On the truck',
    desc:
      loaded.length === 1
        ? `${summary.title}, ${plural(summary.tracks.length, 'part')}. It tops tonight's set.`
        : `${loaded.length} tabs. They top tonight's set.`,
  });
  if (!importError) return;
  const { what, hint } = splitImportError(importError);
  pushToast({ icon: '⚠️', title: 'Left on the dock', desc: `${what} ${hint}` });
  forgetImportError();
}

type Situation = 'band' | 'solo' | 'import' | 'searching' | 'nothing';
type Actions = Record<'importTab' | 'pass' | 'soundCheck' | 'back' | 'clear' | 'remove', () => void>;

function shortcutsFor(situation: Situation, act: Actions, sure: boolean): Shortcut[] {
  const song = { keys: '↑ ↓', label: 'song' };
  const genre = { keys: ', .', label: 'genre' };
  const soundCheck = { keys: '=', label: 'sound check', onClick: act.soundCheck };
  const back = { keys: 'Esc', label: 'back', onClick: act.back };
  if (sure) {
    return [
      { keys: 'Del', label: 'press again to take this song off the set', onClick: act.remove },
      { label: 'Your scores are kept' },
      { keys: 'Esc', label: 'keep it' },
    ];
  }
  if (situation === 'searching' || situation === 'nothing') {
    return [
      song,
      { keys: 'Backspace', label: 'edit' },
      { keys: 'Esc', label: 'clear search', onClick: act.clear },
      { keys: 'Enter', label: situation === 'nothing' ? 'load a tab in' : 'go on' },
      { label: 'Everything you type goes in the search, digits and dashes too' },
    ];
  }
  if (situation === 'import') return [song, { keys: 'Enter', label: 'browse' }, genre, soundCheck, back];
  return [
    song,
    ...(situation === 'band' ? [{ keys: '← →', label: 'part' }] : []),
    { keys: '1 2 3', label: 'wristband' },
    { keys: '[ ]', label: 'speed' },
    { keys: '-', label: 'click' },
    genre,
    { keys: 'A–Z', label: 'find' },
    { keys: '\\', label: 'import', onClick: act.importTab },
    ...(situation === 'band' ? [{ keys: 'Del', label: 'remove', onClick: act.remove }] : []),
    { keys: '0', label: 'pass', onClick: act.pass },
    soundCheck,
    { keys: 'Enter', label: 'go on' },
    back,
  ];
}
