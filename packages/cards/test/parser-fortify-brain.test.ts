// "Whenever fortified land is tapped for mana, ... If that creature shares a color with the mana that land produced, ..." (C.A.M.P.) and "Pay {E}{E}: Choose target creature card in a
// graveyard. Exile it with a brain counter on it. ... ~ has all activated abilities of all cards in exile with brain counters on them." (Rex, Cyber-Hound) through the whole pipeline. The
// engine runs them in packages/engine/test/scenario-xx-fortification.test.ts and scenario-xx-brain-counters.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll } from './parser-p5-helpers';

describe('"Whenever fortified land is tapped for mana"', () => {
  const text =
    'Whenever fortified land is tapped for mana, put a +1/+1 counter on target creature you control. If that creature shares a color with the mana that land produced, create a Junk token.';

  test('a trigger of any player tapping the land the permanent is attached to, with the color test of the mana', () => {
    const parsed = readAll(text, 'artifact', ['Fortification']);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'tapsForMana',
          who: 'any',
          what: { types: ['land'], hostOfSource: true },
        },
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'addCounters',
              objects: { kind: 'target', id: 't1' },
              counter: '+1/+1',
              count: 1,
            },
            {
              kind: 'conditional',
              condition: {
                kind: 'objectMatches',
                of: { kind: 'target', id: 't1' },
                filter: { sharesColorWithTriggerMana: true },
              },
              effect: {
                kind: 'createToken',
                token: { kind: 'preset', preset: 'Junk' },
                count: 1,
              },
            },
          ],
        },
      },
    ]);
  });

  test.each([
    'Whenever fortified creature is tapped for mana, put a +1/+1 counter on target creature you control.',
    'Whenever fortified land is tapped, put a +1/+1 counter on target creature you control.',
    'Whenever fortified land is tapped for {G}, put a +1/+1 counter on target creature you control.',
    'Whenever a land is tapped for mana, put a +1/+1 counter on target creature you control.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (line) => {
    expect(read(line, 'artifact', ['Fortification']).unparsed.length).toBeGreaterThan(0);
  });

  test('the color test of other mana is not read', () => {
    expect(
      dropped(
        'Whenever fortified land is tapped for mana, put a +1/+1 counter on target creature you control. If that creature shares a color with the mana you spent, create a Junk token.',
        'artifact',
        ['Fortification'],
      ),
    ).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('"Choose target creature card in a graveyard. Exile it with a brain counter on it."', () => {
  const exile =
    'Pay {E}{E}: Choose target creature card in a graveyard. Exile it with a brain counter on it. Activate only as a sorcery.';
  const grant = '~ has all activated abilities of all cards in exile with brain counters on them.';

  test('the exile of a card of any graveyard with a counter on the card, at sorcery speed, for energy', () => {
    expect(readAll(exile, 'creature').abilities).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'energy', count: 2 }],
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'graveyard', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'target', id: 't1' } },
            { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'brain', count: 1 },
          ],
        },
        timing: 'sorcery',
      },
    ]);
  });

  test('the abilities of the cards in exile with counters of that kind, whoever owns them', () => {
    expect(readAll(grant, 'creature').abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantActivatedAbilitiesOfLinkedExile',
          subject: { kind: 'this' },
          from: {},
          withCounter: 'brain',
        },
      },
    ]);
  });

  test.each([
    '{T}: Choose target creature card in a graveyard. Exile them with a brain counter on each of them.',
    '{T}: Choose two target creature cards in a graveyard. Exile it with a brain counter on it.',
    '{T}: Choose target creature in a graveyard. Exile it with a brain counter on it.',
    '~ has all abilities of all cards in exile with brain counters on them.',
    '~ has all activated abilities of all cards in exile with two brain counters on them.',
    '~ has all activated abilities of all cards in your graveyard with brain counters on them.',
    'Creatures you control have all activated abilities of all cards in exile with brain counters on them.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (line) => {
    expect(read(line, 'creature').unparsed.length).toBeGreaterThan(0);
  });
});
