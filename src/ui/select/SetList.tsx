import { useLayoutEffect, useRef, type JSX, type RefObject } from 'react';
import { getBestGradeForSong } from '../../game/records';
import { IMPORT_ROW, type SongRow } from './chart';
import { useFocusFollows } from './useFocusFollows';

interface SetListProps {
  rows: SongRow[]; // what is showing
  withImport: boolean; // the import row closes the list, except while searching
  selected: string | null; // row key
  fresh: string | null; // key of a song that has just been loaded in
  genres: string[];
  genre: string;
  query: string;
  cleared: number;
  total: number;
  onPick(key: string): void; // choosing the selected row again goes on
  onGenre(genre: string): void;
  onScroll(direction: number): void;
  listRef: RefObject<HTMLUListElement | null>;
  genresRef: RefObject<HTMLDivElement | null>;
}

const WHEEL_STEP_MS = 60;
const rowId = (key: string) => `set-${key.replace(/[^\w-]/g, '-')}`;

// The night's running order, taped to the case
export function SetList(props: SetListProps): JSX.Element {
  const { rows, withImport, selected, fresh, genres, genre, query, cleared, total, listRef, genresRef, onPick } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const lastWheel = useRef(0);
  useFocusFollows(genresRef, genre);

  const count = rows.length + (withImport ? 1 : 0);
  const at = selected === IMPORT_ROW ? rows.length : rows.findIndex((r) => r.key === selected);

  // Keep the selected row in the middle, without scrolling past either end
  useLayoutEffect(() => {
    const window = wrap.current;
    const list = strip.current;
    if (!window || !list) return;
    const centre = () => {
      const row = list.querySelector('li')?.offsetHeight ?? 0;
      const most = Math.max(0, count * row - window.clientHeight);
      const wanted = at * row - window.clientHeight / 2 + row / 2;
      list.style.transform = `translateY(${-Math.max(0, Math.min(most, wanted))}px)`;
    };
    centre();
    const sizes = new ResizeObserver(centre);
    sizes.observe(window);
    return () => sizes.disconnect();
  }, [at, count]);

  return (
    <div className="ss-sheet">
      <i className="tp a" />
      <i className="tp b" />
      <header>
        <h2>Tonight's set</h2>
        <div className="ss-find" aria-live="polite">
          {query ? (
            <>
              <b><span>{query}</span><i /></b>
              {rows.length ? `${rows.length} found` : 'none found'}
            </>
          ) : (
            `${cleared} of ${total} cleared`
          )}
        </div>
      </header>
      <div
        className="ss-listwrap"
        ref={wrap}
        onWheel={(e) => {
          if (e.timeStamp - lastWheel.current < WHEEL_STEP_MS || !e.deltaY) return;
          lastWheel.current = e.timeStamp;
          props.onScroll(Math.sign(e.deltaY));
        }}
      >
        <div className="ss-roll" ref={strip}>
          <ul
            role="listbox"
            aria-label="Songs"
            tabIndex={0}
            ref={listRef}
            aria-activedescendant={selected && count ? rowId(selected) : undefined}
          >
            {rows.map((row) => (
              <SongLine
                key={row.key}
                row={row}
                selected={row.key === selected}
                fresh={row.key === fresh}
                onPick={onPick}
              />
            ))}
            {withImport && (
              <li
                id={rowId(IMPORT_ROW)}
                role="option"
                aria-selected={selected === IMPORT_ROW}
                className={`ss-song import${selected === IMPORT_ROW ? ' sel' : ''}`}
                onClick={() => onPick(IMPORT_ROW)}
              >
                <span className="n">+</span>
                <span className="t">Import a tab<small>Guitar Pro file. Press \ from anywhere here</small></span>
              </li>
            )}
          </ul>
        </div>
        {count === 0 && (
          <p className="ss-nothing">
            Not on the list.
            <small>Backspace to edit, Esc to clear, or press Enter to bring in a tab of it.</small>
          </p>
        )}
      </div>
      <div className="ss-genres" role="tablist" aria-label="Genres" ref={genresRef}>
        {genres.map((g) => {
          const on = g === (query ? 'All' : genre);
          return (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              className={on ? 'sel' : ''}
              onClick={() => props.onGenre(g)}
            >
              {g === 'Alternative' ? 'Alt' : g}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface SongLineProps {
  row: SongRow;
  selected: boolean;
  fresh: boolean;
  onPick(key: string): void;
}

function SongLine({ row, selected, fresh, onPick }: SongLineProps): JSX.Element {
  const { song, number, key } = row;
  const grade = getBestGradeForSong(song.id, song.layers.length);
  return (
    <li
      id={rowId(key)}
      role="option"
      aria-selected={selected}
      className={`ss-song${selected ? ' sel' : ''}${fresh ? ' fresh' : ''}`}
      onClick={() => onPick(key)}
    >
      <span className="n">{number}</span>
      <span className="t">{song.title}<small>{song.artist}</small></span>
      <Tally n={song.difficulty} />
      <span className={grade ? 'g ring' : 'g'} aria-label={grade ? `Best grade ${grade}` : undefined}>{grade}</span>
    </li>
  );
}

// Difficulty as a prisoner counts days: four strokes, and a fifth across them
function Tally({ n }: { n: number }): JSX.Element {
  return (
    <svg viewBox="0 0 44 20" role="img" aria-label={`Difficulty ${n} of 5`}>
      {Array.from({ length: Math.min(n, 4) }, (_, k) => (
        <path key={k} className="stroke" d={`M${5 + k * 8} 2 ${3 + k * 8 + (k % 2) * 2} 18`} />
      ))}
      {n >= 5 && <path className="gate" d="M0 15 36 4" />}
    </svg>
  );
}
