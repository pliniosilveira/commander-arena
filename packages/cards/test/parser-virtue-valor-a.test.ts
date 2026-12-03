// The Virtue and Valor deck (issue 139), group A: the Role tokens. The Virtuous Role and the Monster Role are predefined Aura tokens like the Wicked Role (the texts of the tokens are those of
// the reminder text of Ellivere of the Wild Court and Syr Armont, the Redeemer); "enchanted creatures you control" is a group of permanents that have an Aura attached (CR 303.4).
// The Royal Role and the Sorcerer Role (Gylwain, Casting Director) are not read: no real text of either is in the repository.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('the Role tokens of group A are read', () => {
  test('a Virtuous Role attached to another target creature you control, when it enters or attacks', () => {
    const face = readAll(
      'Whenever ~ enters or attacks, create a Virtuous Role token attached to another target creature you control.',
      'creature',
    );
    expect(face.abilities).toHaveLength(2);
    for (const ability of face.abilities) {
      expect(ability).toMatchObject({
        kind: 'triggered',
        targets: [{ id: 't1', what: { filter: { other: true, controller: 'you' } } }],
        effect: {
          kind: 'createToken',
          token: { kind: 'preset', preset: 'Virtuous Role' },
          attachTo: { kind: 'target', id: 't1' },
        },
      });
    }
  });

  test('a Monster Role attached to another target creature you control', () => {
    const face = readAll(
      'When ~ enters, create a Monster Role token attached to another target creature you control.',
      'creature',
    );
    expect(face.abilities[0]).toMatchObject({
      effect: { token: { preset: 'Monster Role' }, attachTo: { kind: 'target', id: 't1' } },
    });
  });

  test('a Monster Role attached to up to one target attacking creature, in an ability the Aura grants', () => {
    readAll(
      'Enchant creature\nEnchanted creature gets +5/+5 and has "Whenever ~ attacks, create a Monster Role token attached to up to one target attacking creature."',
      'enchantment',
      ['Aura'],
    );
  });
});

describe('the enchanted creatures of group A are read', () => {
  test('a static group: enchanted creatures you control get +1/+1', () => {
    const face = readAll('Enchanted creatures you control get +1/+1.', 'creature');
    expect(face.abilities[0]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you', enchanted: true },
        },
        power: 1,
        toughness: 1,
      },
    });
  });

  test('a trigger of an enchanted creature you control that deals combat damage to a player', () => {
    const face = readAll(
      'Whenever an enchanted creature you control deals combat damage to a player, draw a card.',
      'creature',
    );
    expect(face.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'dealsCombatDamage',
        what: { types: ['creature'], controller: 'you', enchanted: true },
        to: 'player',
      },
    });
  });

  test('the Aura that enchants a creature still says "enchanted creature" of its host', () => {
    const face = readAll('Enchant creature\nEnchanted creature gets +1/+1.', 'enchantment', [
      'Aura',
    ]);
    expect(face.abilities[1]).toMatchObject({
      static: { kind: 'modifyPt', subject: { kind: 'attached' } },
    });
  });
});

describe('the near misses of group A are refused', () => {
  test('a Role with no creature to be attached to, or to a group', () => {
    dropped('When ~ enters, create a Virtuous Role token.', 'creature');
    dropped(
      'When ~ enters, create a Monster Role token attached to target creatures you control.',
      'creature',
    );
  });

  test('a Role whose text is not known is not read', () => {
    dropped(
      'When ~ enters, create a Royal Role token attached to another target creature you control.',
      'creature',
    );
    dropped(
      'When ~ enters, create a Sorcerer Role token attached to another target creature you control.',
      'creature',
    );
  });

  test('"enchanted" as a word of a spell or a card is not a modifier of one', () => {
    dropped('Destroy target enchanted instant spell.', 'sorcery');
  });
});
