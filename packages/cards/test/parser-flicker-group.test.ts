// The flicker family: an exile of a group of targets and the return of "those cards" (Ghostly Flicker, Eerie Interlude, Brago, King Eternal). The rules' own examples and rejects are run by
// the registry meta tests (`parser-registry.test.ts`); these are what the lowering writes and what it refuses. The cards are SYNTHETIC probes with the Oracle wording of the real ones.
import { describe, expect, test } from 'vitest';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

function parse(typeLine: string, text: string, extra: { power?: string; toughness?: string } = {}) {
  const name = 'SYNTHETIC Probe';
  const card = parseOnly(
    syntheticCard({ name, typeLine, oracleText: text.replaceAll('~', name), ...extra }),
  );
  return { status: card.support.status, face: card.definition.faces[0] };
}

const MOVED_BACK = (controller: 'you' | 'owner') => ({
  kind: 'moveToZone',
  objects: { kind: 'moved' },
  to: 'battlefield',
  controller,
});

describe('exile a group, then return those cards at once (CR 400.7j, 110.2a)', () => {
  test('two targets of mixed types come back under your control', () => {
    const probe = parse(
      'Instant',
      'Exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control.',
    );
    expect(probe.status).toBe('supported');
    expect(probe.face?.spell?.targets).toMatchObject([
      {
        id: 't1',
        min: 2,
        max: 2,
        what: {
          filter: {
            controller: 'you',
            anyOf: [{ types: ['artifact'] }, { types: ['creature'] }, { types: ['land'] }],
          },
        },
      },
    ]);
    expect(probe.face?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [{ kind: 'exile', objects: { kind: 'target', id: 't1' } }, MOVED_BACK('you')],
    });
  });

  test('any number of nonland permanents come back under their owner, in an enters-or-damage trigger', () => {
    const probe = parse(
      'Legendary Creature — Spirit',
      "Whenever ~ deals combat damage to a player, exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control.",
      { power: '2', toughness: '4' },
    );
    expect(probe.status).toBe('supported');
    expect(probe.face?.abilities[0]).toMatchObject({
      kind: 'triggered',
      targets: [{ id: 't1', anyNumber: true }],
      effect: {
        kind: 'sequence',
        effects: [{ kind: 'exile', objects: { kind: 'target', id: 't1' } }, MOVED_BACK('owner')],
      },
    });
  });

  test('the plural "their owners’" wording and "tapped" are read too', () => {
    const probe = parse(
      'Instant',
      "Exile two target creatures you control, then return those cards to the battlefield tapped under their owners' control.",
    );
    expect(probe.status).toBe('supported');
    expect(probe.face?.spell?.effect).toMatchObject({
      effects: [{ kind: 'exile' }, { ...MOVED_BACK('owner'), tapped: true }],
    });
  });

  test('"if you do" after the flicker of a group is refused, never guessed', () => {
    expect(
      parse(
        'Instant',
        "Exile two target creatures you control, then return those cards to the battlefield under their owner's control. If you do, draw a card.",
      ).status,
    ).toBe('unsupported');
  });

  test('the pronoun must agree with the slot: "it" for a group and "those cards" for one target are refused', () => {
    expect(
      parse(
        'Instant',
        "Exile two target creatures you control, then return it to the battlefield under its owner's control.",
      ).status,
    ).toBe('unsupported');
    expect(
      parse(
        'Instant',
        "Exile target creature you control, then return those cards to the battlefield under their owner's control.",
      ).status,
    ).toBe('unsupported');
  });
});

describe('exile a group now, return those cards at the beginning of the next end step (CR 603.7, 603.7c)', () => {
  test('any number of creatures you control, back under their owner', () => {
    const probe = parse(
      'Instant',
      "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of the next end step.",
    );
    expect(probe.status).toBe('supported');
    expect(probe.face?.spell?.targets).toMatchObject([
      {
        id: 't1',
        anyNumber: true,
        what: { filter: { types: ['creature'], controller: 'you' } },
      },
    ]);
    expect(probe.face?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'exile', objects: { kind: 'target', id: 't1' } },
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: MOVED_BACK('owner'),
        },
      ],
    });
  });

  test('two targets, the same way', () => {
    expect(
      parse(
        'Instant',
        "Exile two target permanents you control. Return those cards to the battlefield under their owner's control at the beginning of the next end step.",
      ).status,
    ).toBe('supported');
  });

  test('another time, or another controller word, is refused', () => {
    for (const text of [
      "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of your next end step.",
      "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control at the beginning of the next upkeep.",
      "Exile any number of target creatures you control. Return those cards to the battlefield under its owner's control at the beginning of the next end step.",
      "Exile any number of target creatures you control. Return those cards to the battlefield under their owner's control.",
    ]) {
      expect(parse('Instant', text).status, text).toBe('unsupported');
    }
  });
});
