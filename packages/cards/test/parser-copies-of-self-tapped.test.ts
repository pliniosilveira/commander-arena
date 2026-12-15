// "Create two tapped tokens that are copies of this artifact" (Skyclave Relic; CR 707.2, 111.4, 110.5b).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('tapped tokens that are copies of the permanent itself', () => {
  test('the engine createToken of a copy of this, tapped, with the count', () => {
    const { abilities } = readAll(
      'When this artifact enters, if it was kicked, create two tapped tokens that are copies of this artifact.',
      'artifact',
    );
    expect(JSON.stringify(abilities)).toContain(
      '"effect":{"kind":"createToken","token":{"kind":"copyOf","object":{"kind":"this"}},"count":2,"tapped":true}',
    );
  });

  test.each([
    'When this artifact enters, create two tapped tokens that are copies of this artifact, except they have haste.',
    'When this artifact enters, create two tapped tokens that are copies of target artifact.',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'artifact')).toMatchObject({ reason: 'unrecognised' });
  });
});
