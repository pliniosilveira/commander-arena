import { describe, expect, test } from 'vitest';
import { JOKE_FILES, JOKES, jokeProblem, MAX_JOKES, pickJoke } from '../src/jokes';

describe('the jokes of the start screen', () => {
  test(`there are at most ${MAX_JOKES}, and every file is one short line with no link`, () => {
    expect(Object.keys(JOKE_FILES).length).toBeLessThanOrEqual(MAX_JOKES);
    const problems = Object.entries(JOKE_FILES)
      .map(([file, text]) => jokeProblem(file, text))
      .filter((p) => p !== null);
    expect(problems).toEqual([]);
    expect(JOKES.length).toBe(Object.keys(JOKE_FILES).length);
  });

  test('a file is refused for a bad name, several lines, length or a link', () => {
    expect(jokeProblem('./jokes/ok-joke.txt', 'A joke.\n')).toBeNull();
    expect(jokeProblem('./jokes/Bad Name.txt', 'A joke.')).toMatch(/name/);
    expect(jokeProblem('./jokes/a.txt', '  ')).toMatch(/empty/);
    expect(jokeProblem('./jokes/a.txt', 'One.\nTwo.')).toMatch(/one line/);
    expect(jokeProblem('./jokes/a.txt', 'x'.repeat(281))).toMatch(/longer/);
    expect(jokeProblem('./jokes/a.txt', 'See https://example.com')).toMatch(/link/);
  });

  test('the roll picks every joke, and none when there is none', () => {
    const jokes = ['a', 'b', 'c'];
    expect(pickJoke(jokes, 0)).toBe('a');
    expect(pickJoke(jokes, 0.5)).toBe('b');
    expect(pickJoke(jokes, 0.9999)).toBe('c');
    expect(pickJoke([], 0.3)).toBeNull();
  });
});
