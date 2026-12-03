// The Virtue and Valor deck (issue 139), group A: the Role tokens. The Virtuous Role and the Monster Role are predefined Aura tokens like the Wicked Role (the texts of the tokens are those of
// the reminder text of Ellivere of the Wild Court and Syr Armont, the Redeemer); "enchanted creatures you control" is a group of permanents that have an Aura attached (CR 303.4).
// The Royal and Sorcerer Roles (Gylwain, Casting Director) are attached to "that creature", the permanent whose entering triggered the ability.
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

describe('Gylwain, Casting Director is read', () => {
  test('a modal trigger of itself or another nontoken creature you control entering, with a Role in each mode', () => {
    const face = readAll(
      'Whenever ~ or another nontoken creature you control enters, choose one —\n• Create a Royal Role token attached to that creature.\n• Create a Sorcerer Role token attached to that creature.\n• Create a Monster Role token attached to that creature.',
      'creature',
    );
    expect(face.abilities).toHaveLength(2);
    expect(face.abilities[1]).toMatchObject({
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['creature'], token: false, other: true, controller: 'you' },
      },
      modes: [
        { effect: { token: { preset: 'Royal Role' }, attachTo: { kind: 'triggerSubject' } } },
        { effect: { token: { preset: 'Sorcerer Role' }, attachTo: { kind: 'triggerSubject' } } },
        { effect: { token: { preset: 'Monster Role' }, attachTo: { kind: 'triggerSubject' } } },
      ],
    });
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

  test('a Role is attached only to a target or to the creature that entered, not to anything else', () => {
    dropped('When ~ enters, create a Royal Role token attached to ~.', 'creature');
    dropped('When ~ enters, create a Sorcerer Role token attached to each creature.', 'creature');
  });

  test('"enchanted" as a word of a spell or a card is not a modifier of one', () => {
    dropped('Destroy target enchanted instant spell.', 'sorcery');
  });
});
