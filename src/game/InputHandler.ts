import { codeToKey, SHIFT_PREFIX } from '../data/keymap';

export interface KeyEvent {
  key: string;    // key id: unshifted character, prefixed with 'shift+' when Shift is held
  time: number;   // performance.now() / 1000 based timestamp
  type: 'down' | 'up';
}

export type InputCallback = (event: KeyEvent) => void;

export class InputHandler {
  private callback: InputCallback | null = null;
  // Physical key code -> the key id it was pressed as. Releasing Shift before the
  // letter must still release the same id, or the note would hang.
  private pressed: Map<string, string> = new Map();
  private handleKeyDown: (e: KeyboardEvent) => void;
  private handleKeyUp: (e: KeyboardEvent) => void;
  private active = false;

  constructor() {
    this.handleKeyDown = (e: KeyboardEvent) => {
      if (!this.active) return;
      // Ignore repeat events (key held down)
      if (e.repeat) return;
      // Ignore modifier-only keys, and leave browser shortcuts alone
      if (['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock', 'Escape'].includes(e.key)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      e.preventDefault();

      const base = this.baseKeyOf(e);
      if (this.pressed.has(e.code)) return;
      const key = e.shiftKey ? SHIFT_PREFIX + base : base;
      this.pressed.set(e.code, key);

      this.callback?.({
        key,
        time: performance.now() / 1000,
        type: 'down',
      });
    };

    this.handleKeyUp = (e: KeyboardEvent) => {
      if (!this.active) return;
      const key = this.pressed.get(e.code);
      if (key === undefined) return;
      this.pressed.delete(e.code);

      this.callback?.({
        key,
        time: performance.now() / 1000,
        type: 'up',
      });
    };
  }

  // Identify the key by its physical position so Shift doesn't turn ';' into ':'
  private baseKeyOf(e: KeyboardEvent): string {
    return codeToKey(e.code) ?? (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  }

  start(callback: InputCallback): void {
    this.callback = callback;
    this.active = true;
    this.pressed.clear();
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  stop(): void {
    this.active = false;
    this.callback = null;
    this.pressed.clear();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }

  isPressed(key: string): boolean {
    for (const id of this.pressed.values()) {
      if (id === key) return true;
    }
    return false;
  }

  getPressedKeys(): Set<string> {
    return new Set(this.pressed.values());
  }
}
