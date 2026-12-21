// validateCard for what group C of the Virtue and Valor deck (issue 139) adds to the AST: `ObjectFilter.enchantedByOther`, a static group that names the controller of the permanent
// an Aura is attached to, the static `grantAbility` of umbra armor and the trigger `becomesAttached`. Valid shapes are accepted, the ones the engine does not run are refused.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';

function aura(filter: ObjectFilter): CardDefinition {
  return singleFace({
    name: 'SYNTHETIC Test Aura',
    manaCost: ['1'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter } }],
  });
}

function creature(...abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name: 'SYNTHETIC Test Creature',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities,
  });
}

const messages = (def: CardDefinition) => validateCard(def).map((i) => i.message);

const UMBRA = { kind: 'replacement', replacement: { kind: 'umbraArmor' } } as const;
const giveUmbra = (subject: Extract<Ability, { kind: 'static' }>['static']): Ability => ({
  kind: 'static',
  static: subject,
});

describe('ObjectFilter.enchantedByOther: "Enchant creature with another Aura attached to it"', () => {
  test('is accepted in an enchant filter', () => {
    expect(validateCard(aura({ types: ['creature'], enchantedByOther: true }))).toEqual([]);
  });

  test('is true only, and is no contradiction of "not enchanted"', () => {
    expect(
      messages(aura({ types: ['creature'], enchantedByOther: false as unknown as true })),
    ).toContain('enchantedByOther must be true');
    expect(
      messages(aura({ types: ['creature'], enchantedByOther: true, enchanted: false })),
    ).toContain('a permanent with another Aura attached is enchanted: enchanted is not false');
  });

  test('a static ability cannot name its group by it (the view of another permanent is not read there)', () => {
    const def = creature({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'filter', filter: { types: ['creature'], enchantedByOther: true } },
        power: 1,
        toughness: 1,
      },
    });
    expect(messages(def).join('\n')).toContain('group cannot be named by');
  });
});

describe('a static group of Auras attached to permanents you control gives umbra armor', () => {
  const group: ObjectFilter = {
    subtypes: ['Aura'],
    attachedTo: { kind: 'matching', filter: { controller: 'you' } },
  };

  test('is accepted when the host is named only by its controller', () => {
    expect(
      validateCard(
        creature(
          giveUmbra({
            kind: 'grantAbility',
            subject: { kind: 'filter', filter: group },
            ability: UMBRA,
          }),
        ),
      ),
    ).toEqual([]);
  });

  test('a host named by its type still needs a view of the other permanent: refused', () => {
    const typed: ObjectFilter = {
      subtypes: ['Aura'],
      attachedTo: { kind: 'matching', filter: { controller: 'you', types: ['creature'] } },
    };
    expect(
      messages(
        creature(
          giveUmbra({
            kind: 'grantAbility',
            subject: { kind: 'filter', filter: typed },
            ability: UMBRA,
          }),
        ),
      ).join('\n'),
    ).toContain('the kind of permanent something is attached to');
  });

  test('umbra armor is given to Auras only', () => {
    expect(
      messages(
        creature(
          giveUmbra({
            kind: 'grantAbility',
            subject: { kind: 'filter', filter: { types: ['creature'] } },
            ability: UMBRA,
          }),
        ),
      ).join('\n'),
    ).toContain('a group of Auras (a filter subject that names the subtype Aura)');
  });

  // Dog Umbra (CR 702.89a): an Aura may give umbra armor to itself; a face that is no Aura may not.
  test('umbra armor given to the permanent itself needs a face that is an Aura', () => {
    expect(
      messages(
        creature(giveUmbra({ kind: 'grantAbility', subject: { kind: 'this' }, ability: UMBRA })),
      ).join('\n'),
    ).toContain('a face that gives it to itself must be an enchantment with the subtype Aura');
  });
});

describe('Trigger.becomesAttached', () => {
  const trigger = (what: ObjectFilter, to: ObjectFilter): Ability => ({
    kind: 'triggered',
    trigger: { kind: 'becomesAttached', what, to },
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
  });

  test('an Aura you control and a creature you control are accepted', () => {
    expect(
      validateCard(
        creature(
          trigger(
            { subtypes: ['Aura'], controller: 'you' },
            { types: ['creature'], controller: 'you' },
          ),
        ),
      ),
    ).toEqual([]);
  });

  test('both are permanents on the battlefield: no zone', () => {
    expect(
      messages(
        creature(trigger({ subtypes: ['Aura'], zone: 'graveyard' }, { types: ['creature'] })),
      ).join('\n'),
    ).toContain('the permanents are on the battlefield');
  });
});
