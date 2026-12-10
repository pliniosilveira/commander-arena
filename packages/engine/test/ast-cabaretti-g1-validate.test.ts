// Validation of what the Cabaretti Cacophony group G1 added (issue 172): `attackedPlayers` of the `attackBatch` trigger with `triggerAttackedPlayers` ("those players", Zurzoth, Chaos Rider),
// `at: 'opponentOrPlaneswalkers'` of the `attacks` trigger (Gahiji, Honored One) and the base power and toughness in the filter of `entersBatch` (Bess, Soul Nourisher).
// CR 508.1b, 508.6, 603.2c (attacking players), CR 208.4b (base power and toughness).
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

function creature(ability: Ability): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Validation Probe',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Devil'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    power: 1,
    toughness: 1,
    abilities: [ability],
  });
}

const messages = (c: CardDefinition) => validateCard(c).map((i) => `${i.path}: ${i.message}`);
const drawThose = {
  kind: 'draw',
  count: 1,
  player: { kind: 'all', of: [{ kind: 'you' }, { kind: 'triggerAttackedPlayers' }] },
} as const;
const batch = (extra: Record<string, unknown>, effect: unknown = drawThose): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'attackBatch', who: 'you', atLeast: 1, attackedPlayers: true, ...extra },
    effect,
  }) as unknown as Ability;

describe('attackedPlayers and triggerAttackedPlayers', () => {
  test('are valid together', () => {
    expect(messages(creature(batch({})))).toEqual([]);
  });

  test('"those players" is refused without attackedPlayers', () => {
    expect(messages(creature(batch({ attackedPlayers: undefined }))).join('\n')).toContain(
      'triggerAttackedPlayers',
    );
    const plain = {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: drawThose,
    } as unknown as Ability;
    expect(messages(creature(plain)).join('\n')).toContain('triggerAttackedPlayers');
  });

  test('is refused with another who, with another attacked-player condition and with a value other than true', () => {
    expect(messages(creature(batch({ who: 'opponent' }))).join('\n')).toContain('attackedPlayers');
    expect(messages(creature(batch({ eachAttackedPlayer: true }))).join('\n')).toContain(
      'attackedPlayers',
    );
    expect(messages(creature(batch({ attackedYou: true }))).join('\n')).toContain(
      'attackedPlayers',
    );
    expect(messages(creature(batch({ attackedPlayers: false }))).join('\n')).toContain(
      'attackedPlayers is true when present',
    );
  });

  test('"those players" is a group selector the effects of other players accept', () => {
    const lose = { kind: 'loseLife', amount: 1, player: { kind: 'triggerAttackedPlayers' } };
    expect(messages(creature(batch({}, lose)))).toEqual([]);
  });
});

describe('at opponentOrPlaneswalkers', () => {
  const attacks = (at: unknown): Ability =>
    ({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { types: ['creature'] }, at },
      effect: { kind: 'draw', count: 1, player: { kind: 'you' } },
    }) as unknown as Ability;

  test('is valid, and an unknown value is refused', () => {
    expect(messages(creature(attacks('opponentOrPlaneswalkers')))).toEqual([]);
    expect(messages(creature(attacks('somebody'))).join('\n')).toContain('unknown attack target');
  });
});

describe('the base power and toughness of entersBatch', () => {
  const enters = (what: Record<string, unknown>): Ability =>
    ({
      kind: 'triggered',
      trigger: { kind: 'entersBatch', what },
      effect: { kind: 'draw', count: 1, player: { kind: 'you' } },
    }) as unknown as Ability;

  test('may be read (CR 208.4b), other combat or source tests may not', () => {
    expect(
      messages(
        creature(
          enters({
            types: ['creature'],
            controller: 'you',
            basePowerIs: 1,
            baseToughnessIs: 1,
          }),
        ),
      ),
    ).toEqual([]);
    expect(
      messages(creature(enters({ types: ['creature'], attacking: true }))).join('\n'),
    ).toContain('the permanents that enter are on the battlefield');
  });
});
