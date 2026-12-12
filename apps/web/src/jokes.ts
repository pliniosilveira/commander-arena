/**
 * The jokes of the start screen: one file each in `jokes/` (any pull request may add one, see its
 * README), so two pull requests that add a joke never touch the same file.
 */

/** The longest joke, in characters: one or two lines of the box. */
export const MAX_JOKE_LENGTH = 280;
/** The most jokes kept: one for every day of a leap year. */
export const MAX_JOKES = 366;

/** Every joke file, by its path, as written. */
export const JOKE_FILES: Readonly<Record<string, string>> = import.meta.glob<string>(
  './jokes/*.txt',
  {
    eager: true,
    query: '?raw',
    import: 'default',
  },
);

/** The jokes, trimmed, in the order of their file names. */
export const JOKES: readonly string[] = Object.keys(JOKE_FILES)
  .sort()
  .map((file) => (JOKE_FILES[file] ?? '').trim())
  .filter((joke) => joke !== '');

/** The joke `roll` (a number from 0 to 1, below 1) picks, or null when there is none. */
export function pickJoke(jokes: readonly string[], roll: number): string | null {
  if (jokes.length === 0) return null;
  return jokes[Math.min(jokes.length - 1, Math.floor(roll * jokes.length))] ?? null;
}

/** Why a joke file is refused, or null when it is fine. */
export function jokeProblem(file: string, text: string): string | null {
  const name = file.slice(file.lastIndexOf('/') + 1);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*\.txt$/.test(name)) {
    return `${name}: name it <lowercase-slug>.txt`;
  }
  const joke = text.trim();
  if (joke === '') return `${name}: empty`;
  if (/[\r\n]/.test(joke)) return `${name}: one line only`;
  if (joke.length > MAX_JOKE_LENGTH) return `${name}: longer than ${MAX_JOKE_LENGTH} characters`;
  if (/https?:|www\.|@/i.test(joke)) return `${name}: no links or addresses`;
  return null;
}
