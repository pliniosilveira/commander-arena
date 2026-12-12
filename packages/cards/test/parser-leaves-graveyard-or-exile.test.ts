// Shard of the Void Dragon: "Whenever an artifact is put into a graveyard from the battlefield or is put into exile from the battlefield, put two +1/+1 counters on ~."
// The trigger is the engine's leavesBattlefield to the graveyard or exile (CR 700.4, 603.6c, 603.10a).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('is put into a graveyard from the battlefield or is put into exile from the battlefield', () => {
  test('Matter Absorption', () => {
    expect(
      readAll(
        'Matter Absorption — Whenever an artifact is put into a graveyard from the battlefield or is put into exile from the battlefield, put two +1/+1 counters on ~.',
        'artifact',
        [],
      ).abilities,
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'leavesBattlefield', to: ['graveyard', 'exile'] },
      },
    ]);
  });

  test('a graveyard alone, with other words, is dropped (SYNTHETIC)', () => {
    const text =
      'Whenever an artifact is put into a graveyard from the battlefield or is put into exile from a graveyard, put two +1/+1 counters on ~.';
    expect(dropped(text, 'artifact', []).text).toBe(text);
  });

  test('Psychomancer: this permanent or another nontoken artifact you control, two triggers with one body', () => {
    const abilities = readAll(
      'Harbinger of Despair — Whenever ~ or another nontoken artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield, target opponent loses 1 life and you gain 1 life.',
      'creature',
      ['Necron'],
    ).abilities;
    expect(abilities).toHaveLength(2);
    expect(abilities).toMatchObject([
      { kind: 'triggered', trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } } },
      {
        kind: 'triggered',
        trigger: {
          kind: 'leavesBattlefield',
          to: ['graveyard', 'exile'],
          what: { types: ['artifact'], token: false, controller: 'you', other: true },
        },
      },
    ]);
  });

  test('without "another" the second subject could be this permanent: dropped (SYNTHETIC)', () => {
    const text =
      'Whenever ~ or an artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield, you gain 1 life.';
    expect(dropped(text, 'creature', ['Necron']).text).toBe(text);
  });
});
