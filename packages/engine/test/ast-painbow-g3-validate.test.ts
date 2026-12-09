// validateCard for the Painbow deck (issue 166), group G3 (SYNTHETIC cards defined here): a division of counters inside a mode of a spell (Abzan Charm, CR 601.2d), the "as long as"
// of a replacement that makes a group enter tapped or untapped (Archelos, Lagoon Mystic, CR 611.3a, 614.12) and "untap that land" in the trigger of the permanent that entered
// (Tiller Engine, CR 603.2).
import { describe, expect, test } from 'vitest';
import type { Ability, SpellMode, SpellText } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (card: ReturnType<typeof singleFace>) =>
  validateCard(card).map((i) => `${i.path}: ${i.message}`);

const CREATURE = { types: ['creature' as const] };
const divided: SpellMode = {
  text: 'Distribute two +1/+1 counters among one or two target creatures.',
  targets: [
    {
      id: 't1',
      what: { kind: 'object', filter: CREATURE },
      min: 1,
      max: 2,
      divide: { total: 2 },
    },
  ],
  effect: { kind: 'distributeCounters', to: { kind: 'target', id: 't1' }, counter: '+1/+1' },
};
const draw: SpellMode = {
  text: 'You draw two cards.',
  effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
};

const instant = (spell: SpellText) =>
  singleFace({
    name: 'SYNTHETIC Test Modal Distribute',
    manaCost: ['W'],
    types: ['instant'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'test',
    spell,
  });

describe('a division inside a mode of a spell (CR 601.2d)', () => {
  test('is valid when the mode itself gives the counters out', () => {
    expect(issues(instant({ modes: [draw, divided], chooseModes: { min: 1, max: 1 } }))).toEqual(
      [],
    );
  });

  test('a slot that divides something needs the effect that gives it out', () => {
    const noEffect: SpellMode = { ...divided, effect: draw.effect };
    expect(
      issues(instant({ modes: [draw, noEffect], chooseModes: { min: 1, max: 1 } })).length,
    ).toBeGreaterThan(0);
  });

  test('the mode of an ability does not divide (the ability announces its own division)', () => {
    const ability: Ability = {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'sequence', effects: [] },
      modes: [draw, divided],
      chooseModes: { min: 1, max: 1 },
    };
    const card = singleFace({
      name: 'SYNTHETIC Test Modal Trigger Distribute',
      manaCost: ['1'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      abilities: [ability],
    });
    expect(issues(card).length).toBeGreaterThan(0);
  });
});

describe('the "as long as" of a replacement that makes a group enter tapped or untapped (CR 611.3a, 614.12)', () => {
  const permanent = (ability: Ability) =>
    singleFace({
      name: 'SYNTHETIC Test Entering Group',
      manaCost: ['2'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      abilities: [ability],
    });
  const tapped = { kind: 'thisMatches' as const, filter: { tapped: true } };

  test.each(['groupEntersTapped', 'groupEntersUntapped'] as const)(
    '%s takes the condition',
    (kind) => {
      expect(
        issues(
          permanent({
            kind: 'replacement',
            replacement: { kind, what: { other: true } },
            condition: tapped,
          }),
        ),
      ).toEqual([]);
    },
  );

  test('another replacement takes none', () => {
    expect(
      issues(
        permanent({
          kind: 'replacement',
          replacement: { kind: 'entersTapped' },
          condition: tapped,
        }),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('a condition no static ability reads is refused', () => {
    expect(
      issues(
        permanent({
          kind: 'replacement',
          replacement: { kind: 'groupEntersTapped', what: { other: true } },
          condition: { kind: 'cardInGraveyard' } as never,
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('"untap that land" in the trigger of the permanent that entered (CR 603.2)', () => {
  const trigger = (effect: Ability & { kind: 'triggered' }) =>
    singleFace({
      name: 'SYNTHETIC Test Untap Entered',
      manaCost: ['2'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      abilities: [effect],
    });
  const untap = (objects: unknown): Ability & { kind: 'triggered' } =>
    ({
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['land'], controller: 'you' },
        tapped: true,
      },
      effect: { kind: 'untap', objects },
    }) as never;

  test('the trigger subject is valid', () => {
    expect(issues(trigger(untap({ kind: 'triggerSubject' })))).toEqual([]);
  });

  test('without a trigger that has a subject it is refused', () => {
    const card = singleFace({
      name: 'SYNTHETIC Test Untap No Subject',
      manaCost: ['2'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'upkeep', whose: 'you' },
          effect: { kind: 'untap', objects: { kind: 'triggerSubject' } },
        } as never,
      ],
    });
    expect(issues(card).length).toBeGreaterThan(0);
  });
});
