// Builds a small Guitar Pro file from a made-up tune. Real tabs are transcriptions of copyrighted songs and must
// never be committed, so the tests make their own.
import * as alphaTab from '@coderline/alphatab';

const BARS = 8;
const bars = (...pattern: string[]) => Array.from({ length: BARS }, (_, i) => pattern[i % pattern.length]).join(' | ');

const TEX = `
\\title "Test Tune"
\\artist "Nobody"
\\tempo 120
.
\\track "Lead Vocals"
\\staff {score}
\\instrument 52
${bars('c5.4 e5.4 g5.4 e5.4', 'f5.8 g5.8 a5.4 g5.2', 'e5.4 d5.4 c#5.4 d5.4', 'c5.2 r.2')}
\\track "Bass"
\\staff {score}
\\instrument 33
${bars('c3.8 c3.8 c3.8 c3.8 g2.8 g2.8 g2.8 g2.8', 'f2.8 f2.8 f2.8 f2.8 g2.8 g2.8 g2.8 g2.8')}
`;

// What the vocal line sounds, one pass through its four bars
export const VOCAL_BARS = ['C5', 'E5', 'G5', 'E5', 'F5', 'G5', 'A5', 'G5', 'E5', 'D5', 'C#5', 'D5', 'C5'];
export const VOCAL_NOTES = (BARS / 4) * VOCAL_BARS.length;
export const BASS_NOTES = BARS * 8;
export const TAB_NAME = 'test tune.gp';

export function makeTab(): Uint8Array<ArrayBuffer> {
  const settings = new alphaTab.Settings();
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(TEX, settings);
  return new Uint8Array(new alphaTab.exporter.Gp7Exporter().export(score, settings));
}
