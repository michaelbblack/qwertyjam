import type { JSX } from 'react';
import { splitImportError } from './chart';

export type DockState =
  | { phase: 'waiting' }
  | { phase: 'loading'; what: string; crate: number } // crates 0 to crate are in
  | { phase: 'error'; message: string };

export const CRATES = 8;
const CARGO = ['opening the case', 'drums', 'bass', 'guitars', 'keys', 'vocals', 'line check', 'done'];

// The back of the truck, where tabs come in. The door slams on a file that cannot be read.
export function LoadingDock({ state }: { state: DockState }): JSX.Element {
  const crate = state.phase === 'loading' ? state.crate : -1;
  return (
    <div className={`ss-dock ${state.phase}`}>
      <Truck crate={crate} />
      <p role={state.phase === 'error' ? 'alert' : 'status'}>
        {state.phase === 'waiting' && 'Drop a .gp3, .gp4, .gp5, .gpx or .gp file'}
        {state.phase === 'loading' && <><b>Loading in {state.what}</b> {CARGO[crate]}</>}
        {state.phase === 'error' && <ErrorText message={state.message} />}
      </p>
    </div>
  );
}

function ErrorText({ message }: { message: string }): JSX.Element {
  const { what, hint } = splitImportError(message);
  return <><b>{what}</b> Nothing was added. {hint}</>;
}

const crateX = (i: number) => (i < 4 ? 58 + i * 40 : 512 + (i - 4) * 40);

function Truck({ crate }: { crate: number }): JSX.Element {
  return (
    <svg viewBox="0 0 700 300" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <path fill="#0b0807" d="M0 262h700v38H0z" />
      <path d="M0 262h700" stroke="#a99b86" strokeWidth="3" />
      <path fill="#5a2a1c" d="M196 18h308v224H196z" />
      <path fill="#0f0b09" d="M214 36h272v194H214z" />

      <path fill="#ffb23e" opacity=".12" d="M214 36h272l40 230H174z" />
      <path d="M214 230h272" stroke="#a99b86" strokeWidth="5" />
      <path fill="#3a2e25" stroke="#a99b86" strokeWidth="4" d="M236 150h76v78h-76zM322 118h70v110h-70zM402 160h62v68h-62z" />
      <g fill="#efe3c6" textAnchor="middle">
        <text x="274" y="198" fontSize="24">GP5</text>
        <text x="357" y="182" fontSize="26">GPX</text>
        <text x="433" y="203" fontSize="22">GP</text>
      </g>

      <g className="door">
        <path fill="#a99b86" d="M214 36h272v194H214z" />
        <path
          stroke="#7d6d58"
          strokeWidth="4"
          d="M214 55h272M214 75h272M214 95h272M214 115h272M214 135h272M214 155h272M214 175h272M214 195h272M214 215h272"
        />
        <path fill="#17110d" d="M330 212h40v10h-40z" />
        <text x="350" y="140" fontSize="44" fill="#17110d" textAnchor="middle">LOADING DOCK</text>
      </g>

      <path fill="#ff6a45" d="M200 24h10v18h-10zM490 24h10v18h-10z" />
      <path fill="#1d1511" d="M196 242h308v14H196z" />
      <g fill="#0b0807" stroke="#6b5d4c" strokeWidth="5">
        <circle cx="232" cy="254" r="17" />
        <circle cx="468" cy="254" r="17" />
      </g>
      <path fill="#2b221c" d="M262 240h176l58 26H204z" />
      <path d="M262 240 204 266M438 240l58 26M320 240l-24 26M380 240l24 26" stroke="#a99b86" strokeWidth="3" />
      <path stroke="#ffb23e" strokeWidth="9" d="M36 262V172M664 262V172" />
      <path stroke="#17110d" strokeWidth="9" strokeDasharray="12 12" d="M36 262V172M664 262V172" />

      {Array.from({ length: CRATES }, (_, i) => (
        <g
          key={i}
          className={`crate${i <= crate ? ' in' : ''}`}
          style={i <= crate ? undefined : { transform: `translate(${(3.5 - i) * 30}px, -60px)` }}
        >
          <path fill="#3a2e25" stroke="#a99b86" strokeWidth="3" d={`M${crateX(i)} 230h32v30h-32z`} />
          <path stroke="#ffb23e" strokeWidth="4" d={`M${crateX(i) + 7} 245h18`} />
        </g>
      ))}
    </svg>
  );
}
