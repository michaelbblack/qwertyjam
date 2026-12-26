// Canvas text is drawn once and baked, so its faces have to be loaded first.
const FACES = [
  '500 20px "Barlow Semi Condensed"',
  '600 20px "Barlow Semi Condensed"',
  '700 20px "Barlow Semi Condensed"',
  '800 20px "Barlow Semi Condensed"',
  '900 40px "Big Shoulders Display"',
  '900 40px "Big Shoulders Stencil Display"',
  '400 20px "Permanent Marker"',
];
const CAP_MS = 2000;

let loaded: Promise<void> | null = null;
let ready: Promise<void> | null = null;

// Resolves when every face is really there, however long it takes. Use it to bake again after a slow load.
export function fontsLoaded(): Promise<void> {
  loaded ??= Promise.all(FACES.map((f) => document.fonts.load(f))).then(
    () => undefined,
    (e) => console.warn('Some fonts did not load:', e),
  );
  return loaded;
}

// Resolves when the faces are loaded, or after two seconds. Await it before the first canvas bake.
export function fontsReady(): Promise<void> {
  ready ??= Promise.race([fontsLoaded(), new Promise<void>((resolve) => setTimeout(resolve, CAP_MS))]);
  return ready;
}
