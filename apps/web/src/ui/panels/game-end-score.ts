/**
 * The two pieces played when a game ends (`game-end-music.ts`), written for this game and made with
 * the Web Audio API, so there is no sound file. Win: a brass fanfare in C major that climbs to a held
 * chord over drum hits. Loss: a slow falling line in A minor over soft, dark chords.
 */

/** One note: `freq` in Hz, `start` and `length` in seconds. */
export interface Note {
  readonly freq: number;
  readonly start: number;
  readonly length: number;
  readonly volume: number;
  readonly wave: OscillatorType;
  /** Seconds to reach full volume: short for brass and drums, long for strings. */
  readonly attack: number;
}

const chord = (freqs: readonly number[], rest: Omit<Note, 'freq'>): Note[] =>
  freqs.map((freq) => ({ freq, ...rest }));

const brass = (start: number, length: number, volume = 0.05) =>
  ({ start, length, volume, wave: 'sawtooth', attack: 0.04 }) as const;
const drum = (start: number): Note => ({
  freq: 65.41, // C2
  start,
  length: 0.5,
  volume: 0.18,
  wave: 'sine',
  attack: 0.005,
});

export const VICTORY: readonly Note[] = [
  // The call: G G G, then up.
  ...chord([392, 196], brass(0, 0.16)),
  ...chord([392, 196], brass(0.18, 0.16)),
  ...chord([392, 196], brass(0.36, 0.16)),
  ...chord([523.25, 329.63, 130.81], brass(0.54, 0.75)),
  drum(0.54),
  // The climb: A flat and B flat chords under the melody.
  ...chord([622.25, 415.3, 207.65], brass(1.32, 0.6)),
  drum(1.32),
  ...chord([698.46, 466.16, 233.08], brass(1.94, 0.6)),
  drum(1.94),
  // The arrival: a long C major chord.
  ...chord([783.99, 659.25, 523.25, 329.63], brass(2.56, 2.8, 0.04)),
  ...chord([130.81, 65.41], brass(2.56, 2.8, 0.05)),
  drum(2.56),
  drum(2.86),
  drum(3.16),
  { freq: 1046.5, start: 3.3, length: 2, volume: 0.05, wave: 'triangle', attack: 0.3 },
];

const melody = (freq: number, start: number, length: number): Note => ({
  freq,
  start,
  length,
  volume: 0.09,
  wave: 'triangle',
  attack: 0.12,
});
const pad = (freqs: readonly number[], start: number, length: number) =>
  chord(freqs, { start, length, volume: 0.035, wave: 'sine', attack: 0.4 });

export const DEFEAT: readonly Note[] = [
  ...pad([220, 261.63, 329.63], 0, 1.8), // A minor
  melody(659.25, 0, 0.9),
  melody(587.33, 0.9, 0.9),
  ...pad([174.61, 220, 261.63], 1.8, 1.8), // F major
  melody(523.25, 1.8, 1.3),
  melody(493.88, 3.1, 0.5),
  ...pad([146.83, 174.61, 220], 3.6, 1.6), // D minor
  melody(440, 3.6, 0.8),
  melody(415.3, 4.4, 0.8),
  ...pad([110, 164.81, 220, 261.63], 5.2, 3), // A minor, low
  melody(440, 5.2, 2.8),
];
