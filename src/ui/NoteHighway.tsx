import { useRef, useEffect, useCallback } from 'react';
import { useGameStore } from '../game/store';
import { getKeyRow, keyLabel, isShiftKey, ROW_COLORS, type KeyRow } from '../data/keymap';

// Hand-written songs use four lanes (sharps on the number row); key-relative
// songs only use the three letter rows, with Shift for out-of-key notes
const DEFAULT_LANES: KeyRow[] = ['number', 'top', 'home', 'bottom'];
const SCALE_LANES: KeyRow[] = ['top', 'home', 'bottom'];
const LANE_LABELS: Record<KeyRow, string> = { number: '# SHARPS', top: 'QWERTY', home: 'HOME', bottom: 'ZXCV' };

function rowOfKey(keyId: string | null | undefined): KeyRow {
  return (keyId ? getKeyRow(keyId) : null) ?? 'home';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // 1 -> 0
  size: number;
  color: string;
}

const GRADE_COLORS: Record<string, string> = {
  perfect: '#34d399',
  great: '#60a5fa',
  good: '#fbbf24',
  miss: '#ef4444',
};

export function NoteHighway() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const particlesRef = useRef<Particle[]>([]);
  const processedHitsRef = useRef<Set<number>>(new Set());
  const lastFrameRef = useRef<number>(0);
  const controller = useGameStore(s => s.controller);
  const gameState = useGameStore(s => s.gameState);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Frame delta for particle physics
    const frameNow = performance.now();
    const dt = lastFrameRef.current ? Math.min((frameNow - lastFrameRef.current) / 1000, 0.05) : 0.016;
    lastFrameRef.current = frameNow;

    // Read reactive state without re-creating the draw loop
    const { recentHits, scoreState, settings } = useGameStore.getState();
    const combo = scoreState?.combo ?? 0;
    const fever = combo >= 25;

    // Handle DPI scaling
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;

    // Background — subtle vertical gradient, warmer during fever
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    if (fever) {
      const pulse = 0.5 + 0.5 * Math.sin(frameNow / 200);
      bg.addColorStop(0, `rgba(40, 20, ${50 + pulse * 15}, 1)`);
      bg.addColorStop(1, '#0a0e1a');
    } else {
      bg.addColorStop(0, '#0d1322');
      bg.addColorStop(1, '#0a0e1a');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const strikeX = 160;
    const song = controller.getCurrentSong();
    const lanes = song?.keymap ? SCALE_LANES : DEFAULT_LANES;
    const laneCount = lanes.length;
    const laneH = H / laneCount;
    const laneOfKey = (keyId: string | null | undefined) => Math.max(0, lanes.indexOf(rowOfKey(keyId)));
    // Charted notes carry the key to show; otherwise use the first key that plays the note
    const keyOfNote = (n: { note: string; key?: string }) => n.key ?? controller.getKeyForNote(n.note);
    const lookAhead = 4 / settings.scrollSpeed; // seconds of highway shown ahead

    const currentTime = controller.timingEngine.getCurrentTime();
    const timeToX = (t: number) => strikeX + ((t - currentTime) / lookAhead) * (W - strikeX);

    // Scrolling beat grid — vertical lines at every beat, brighter on downbeats
    const speedMul = controller.timingEngine.speedMultiplier;
    const drawBeatLine = (x: number, isMeasure: boolean) => {
      ctx.strokeStyle = isMeasure ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.035)';
      ctx.lineWidth = isMeasure ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    };
    let beatPhase = 0; // 0 right on a beat, approaching 1 just before the next
    const grid = song?.beatGrid;
    if (grid && grid.length > 0) {
      // Imported songs: real beat times from the file (follows its tempo changes)
      const songNow = currentTime * speedMul;
      let lo = 0;
      let hi = grid.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (grid[mid].time < songNow) lo = mid + 1;
        else hi = mid;
      }
      const songEnd = (currentTime + lookAhead) * speedMul;
      for (let i = lo; i < grid.length && grid[i].time <= songEnd; i++) {
        drawBeatLine(timeToX(grid[i].time / speedMul), grid[i].bar);
      }
      const prev = grid[lo - 1];
      const next = grid[lo];
      if (prev && next && next.time > prev.time) beatPhase = (songNow - prev.time) / (next.time - prev.time);
      else if (!prev) beatPhase = 1;
    } else {
      const beatsPerMeasure = song?.timeSignature?.[0] ?? 4;
      const secPerBeat = 60 / (controller.timingEngine.bpm * speedMul);
      const firstBeat = Math.ceil(currentTime / secPerBeat);
      const lastBeat = Math.floor((currentTime + lookAhead) / secPerBeat);
      for (let b = firstBeat; b <= lastBeat; b++) {
        drawBeatLine(timeToX(b * secPerBeat), ((b % beatsPerMeasure) + beatsPerMeasure) % beatsPerMeasure === 0);
      }
      beatPhase = ((currentTime / secPerBeat) % 1 + 1) % 1;
    }

    // Lane separators
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 1; i < laneCount; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * laneH);
      ctx.lineTo(W, i * laneH);
      ctx.stroke();
    }

    // Lane labels
    ctx.font = '10px "JetBrains Mono", monospace';
    for (let i = 0; i < laneCount; i++) {
      ctx.fillStyle = ROW_COLORS[lanes[i]] + '40';
      ctx.fillText(LANE_LABELS[lanes[i]], 8, i * laneH + 16);
    }

    // Strike zone — pulses on the beat
    const beatPulse = Math.max(0, 1 - beatPhase * 3); // sharp flash at each beat
    ctx.strokeStyle = `rgba(255,255,255,${0.5 + beatPulse * 0.4})`;
    ctx.lineWidth = 2 + beatPulse * 1.5;
    ctx.beginPath();
    ctx.moveTo(strikeX, 0);
    ctx.lineTo(strikeX, H);
    ctx.stroke();

    const glowColor = fever ? '192,132,252' : '96,165,250';
    const gradient = ctx.createLinearGradient(strikeX - 30, 0, strikeX + 30, 0);
    gradient.addColorStop(0, `rgba(${glowColor},0)`);
    gradient.addColorStop(0.5, `rgba(${glowColor},${0.1 + beatPulse * 0.08})`);
    gradient.addColorStop(1, `rgba(${glowColor},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(strikeX - 30, 0, 60, H);

    // Draw notes
    const schedule = controller.timingEngine.noteSchedule;

    for (const note of schedule) {
      const timeUntil = note.time - currentTime;

      // Skip notes too far in the past or future
      if (timeUntil < -1 || timeUntil > lookAhead) continue;

      const x = timeToX(note.time);
      const keyId = keyOfNote(note);
      const lane = laneOfKey(keyId);
      const y = lane * laneH + laneH * 0.15;
      const noteH = laneH * 0.7;
      // Imported parts can be dense, so their blocks may shrink further before overlapping
      const minW = song?.keymap ? 26 : 44;
      const noteW = Math.max(minW, (note.duration / lookAhead) * (W - strikeX));

      const color = ROW_COLORS[rowOfKey(keyId)];

      if (note.hit && note.grade !== 'miss') {
        // Hit note — flash and fade
        const elapsed = (currentTime - (note.hitTime ?? currentTime)) * 4;
        const alpha = Math.max(0, 1 - elapsed);
        ctx.fillStyle = color + Math.floor(alpha * 255).toString(16).padStart(2, '0');
        ctx.beginPath();
        ctx.roundRect(x, y, noteW, noteH, 6);
        ctx.fill();
      } else if (note.grade === 'miss') {
        // Missed note — dark and dropping
        const elapsed = currentTime - note.time;
        const drop = elapsed * 40;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.roundRect(x, y + drop, noteW, noteH, 6);
        ctx.fill();
      } else {
        // Upcoming note — bright glow when close to strike zone
        const glowAlpha = timeUntil < 0.5 ? 0.25 : 0.08;
        ctx.fillStyle = color + Math.floor(glowAlpha * 255).toString(16).padStart(2, '0');
        ctx.beginPath();
        ctx.roundRect(x - 3, y - 3, noteW + 6, noteH + 6, 8);
        ctx.fill();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, noteW, noteH, 6);
        ctx.fill();

        // Shift notes get a white rim so they stand out before you read the label
        const shifted = !!keyId && isShiftKey(keyId);
        if (shifted) {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(x + 1, y + 1, noteW - 2, noteH - 2, 5);
          ctx.stroke();
        }

        // Key label on note — large and high contrast
        const key = keyId ? keyLabel(keyId) : '?';
        const fontSize = Math.min(22, noteH * 0.55, (noteW * 1.5) / key.length);
        ctx.fillStyle = '#0a0e1a';
        ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(key, x + noteW / 2, y + noteH / 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    }

    // Spawn particles for new hits
    const now = Date.now();
    for (const hit of recentHits) {
      if (processedHitsRef.current.has(hit.timestamp)) continue;
      processedHitsRef.current.add(hit.timestamp);
      if (hit.grade === 'miss') continue;

      const lane = laneOfKey(hit.key);
      const y = lane * laneH + laneH / 2;
      const color = ROW_COLORS[rowOfKey(hit.key)];
      const count = hit.grade === 'perfect' ? 14 : hit.grade === 'great' ? 10 : 6;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 60 + Math.random() * 180;
        particlesRef.current.push({
          x: strikeX,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          life: 1,
          size: 2 + Math.random() * 3,
          color: Math.random() < 0.4 ? GRADE_COLORS[hit.grade] : color,
        });
      }
    }
    // Prune old processed timestamps so the set doesn't grow forever
    if (processedHitsRef.current.size > 64) {
      for (const ts of processedHitsRef.current) {
        if (now - ts > 2000) processedHitsRef.current.delete(ts);
      }
    }

    // Update + draw particles
    const alive: Particle[] = [];
    for (const p of particlesRef.current) {
      p.life -= dt * 1.8;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt; // gravity
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
      alive.push(p);
    }
    ctx.globalAlpha = 1;
    particlesRef.current = alive;

    // Hit ring effects + early/late feedback at the strike zone
    for (const hit of recentHits) {
      const elapsed = (now - hit.timestamp) / 500;
      if (elapsed > 1) continue;
      const alpha = 1 - elapsed;
      const lane = laneOfKey(hit.key);
      const y = lane * laneH + laneH / 2;
      const size = 20 + elapsed * 30;

      const effectColor = GRADE_COLORS[hit.grade] ?? '#34d399';
      ctx.strokeStyle = effectColor + Math.floor(alpha * 200).toString(16).padStart(2, '0');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(strikeX, y, size, 0, Math.PI * 2);
      ctx.stroke();

      // Early/late text for any pressed note that wasn't perfect.
      // Off-time presses (grade 'miss' with a delta) get a louder orange label.
      if (hit.grade !== 'perfect' && Math.abs(hit.deltaMs) > 25) {
        const offTime = hit.grade === 'miss';
        const label = offTime
          ? (hit.deltaMs < 0 ? 'TOO EARLY' : 'TOO LATE')
          : (hit.deltaMs < 0 ? 'EARLY' : 'LATE');
        ctx.fillStyle = offTime
          ? `rgba(249,115,22,${alpha})`
          : `rgba(255,255,255,${alpha * 0.7})`;
        ctx.font = `bold ${offTime ? 11 : 9}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(label, strikeX, y - laneH * 0.42 - elapsed * 10);
        ctx.textAlign = 'left';
      }
    }

    // Fever border glow
    if (fever) {
      const pulse = 0.5 + 0.5 * Math.sin(frameNow / 150);
      ctx.strokeStyle = `rgba(192,132,252,${0.25 + pulse * 0.3})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
    }

    // Song progress bar along the bottom
    const duration = controller.timingEngine.getSongDuration();
    if (duration > 0) {
      const progress = Math.max(0, Math.min(1, currentTime / duration));
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, H - 4, W, 4);
      const progGrad = ctx.createLinearGradient(0, 0, W, 0);
      progGrad.addColorStop(0, '#60a5fa');
      progGrad.addColorStop(1, '#c084fc');
      ctx.fillStyle = progGrad;
      ctx.fillRect(0, H - 4, W * progress, 4);
    }

    if (useGameStore.getState().gameState === 'playing') {
      animFrameRef.current = requestAnimationFrame(draw);
    }
  }, [controller]);

  useEffect(() => {
    if (gameState === 'playing') {
      lastFrameRef.current = 0;
      animFrameRef.current = requestAnimationFrame(draw);
    }
    if (gameState === 'countdown') {
      // Reset effect state for a fresh run
      particlesRef.current = [];
      processedHitsRef.current.clear();
    }
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [gameState, draw]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        height: '300px',
        borderRadius: '12px',
        border: '1px solid rgba(255,255,255,0.1)',
      }}
    />
  );
}
