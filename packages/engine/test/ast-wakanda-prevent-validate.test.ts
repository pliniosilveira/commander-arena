// Wakanda Forever deck, group C: the validation of what the engine gained for it. A static prevention of a fixed amount of the damage dealt to you by sources of one kind
// (`preventDamageAround` with `prevent`, `sources`, `dealtToYouOnly`; CR 615.1, 615.5), the counters of a prevention of the damage to the permanent itself
// (`preventDamageToThis.countersPrevented`, CR 122.1a) and the condition "this is monstrous" (`thisMonstrous`, CR 701.37). Cards are defined here, with no name of a real card.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  type CardDefinition,
  isFeatureSupported,
  isKnownFeature,
  validateCard,
} from '../src/index';

function artifact(name: string, abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name,
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities,
  });
}

const issues = (card: CardDefinition) => validateCard(card).map((i) => `${i.path}: ${i.message}`);

const around = (extra: Record<string, unknown>): Ability =>
  ({
    kind: 'static',
    static: { kind: 'preventDamageAround', scope: 'all', events: 'dealtToYouOnly', ...extra },
  }) as unknown as Ability;

describe('preventDamageAround: prevent, sources and dealtToYouOnly', () => {
  test('a prevention of 1 from sources of opponents is valid', () => {
    expect(
      issues(artifact('Ward A', [around({ prevent: 1, sources: { controller: 'opponent' } })])),
    ).toEqual([]);
  });

  test('prevent is a whole number of at least 1', () => {
    expect(issues(artifact('Ward B', [around({ prevent: 0 })])).join('\n')).toMatch(/prevent/);
    expect(issues(artifact('Ward C', [around({ prevent: 1.5 })])).join('\n')).toMatch(/prevent/);
  });

  test('prevent is not together with keep or half', () => {
    expect(issues(artifact('Ward D', [around({ prevent: 1, keep: 1 })])).join('\n')).toMatch(
      /prevent/,
    );
    expect(issues(artifact('Ward E', [around({ prevent: 1, half: true })])).join('\n')).toMatch(
      /prevent/,
    );
  });

  test('the sources name no zone, owner or stackKind, and a controller of you or an opponent', () => {
    expect(
      issues(artifact('Ward F', [around({ sources: { zone: 'graveyard' } })])).join('\n'),
    ).toMatch(/sources/);
    expect(
      issues(artifact('Ward G', [around({ sources: { controller: 'each' } })])).join('\n'),
    ).toMatch(/sources/);
  });
});

describe('preventDamageToThis: countersPrevented', () => {
  const to = (extra: Record<string, unknown>): Ability =>
    ({
      kind: 'static',
      static: {
        kind: 'preventDamageToThis',
        subject: { kind: 'this' },
        scope: 'all',
        ...extra,
      },
    }) as unknown as Ability;

  test('+1/+1 is valid and an unknown counter is not', () => {
    expect(issues(artifact('Habit A', [to({ countersPrevented: '+1/+1' })]))).toEqual([]);
    expect(issues(artifact('Habit B', [to({ countersPrevented: 'charge' })])).join('\n')).toMatch(
      /countersPrevented/,
    );
  });
});

describe('the condition thisMonstrous', () => {
  test.each(['condition:thisMonstrous'])('%s is known and supported', (ref) => {
    expect(isKnownFeature(ref as never), ref).toBe(true);
    expect(isFeatureSupported(ref as never), ref).toBe(true);
  });
});
