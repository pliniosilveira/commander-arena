// Combat damage triggers of the Yuriko, the Tiger's Shadow deck (issue 1120). The Oracle text is the real text of the cards
// (packages/cards/test/fixtures/corpus/golden.jsonl); the cards named SYNTHETIC are test helpers. Every game has three seats,
// so "that player" is the player the creature damaged, never "the opponent" (CR 510.2, 603.2c).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

describe('Prosperous Thief: one or more Ninja or Rogue creatures you control deal combat damage to a player', () => {
  const thief = parsed(
    'Prosperous Thief',
    'Creature — Human Ninja',
    'Ninjutsu {1}{U} ({1}{U}, Return an unblocked attacker you control to hand: Put this card onto the battlefield from your hand tapped and attacking.)\nWhenever one or more Ninja or Rogue creatures you control deal combat damage to a player, create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")',
    { manaCost: '{2}{U}', colors: ['U'], power: '3', toughness: '2' },
  );
  const rogue = parsed('SYNTHETIC Rogue', 'Creature — Human Rogue', 'Vigilance', {
    manaCost: '{1}{B}',
    colors: ['B'],
    power: '1',
    toughness: '1',
  });

  test('is valid and reads the types as a choice', () => {
    expect(validateCard(thief)).toEqual([]);
    expect(thief.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'combatDamageBatch',
        to: 'player',
        what: { controller: 'you', anyOf: [{ subtypes: ['Ninja'] }, { subtypes: ['Rogue'] }] },
      },
    });
  });

  test.each([
    ['and/or between singular types', 'one or more Ninja and/or Rogue creatures you control'],
    ['no controller', 'one or more Ninja or Rogue creatures'],
    ['a repeated type', 'one or more Ninja or Ninja creatures you control'],
  ])('%s is not read', (_what, group) => {
    expect(
      dropped(
        `Whenever ${group} deal combat damage to a player, create a Treasure token.`,
        'creature',
      ),
    ).toBeDefined();
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(thief)
      .define(rogue)
      .seat(0)
      .library(...FILLER)
      .battlefield(thief.name, { label: 'thief' })
      .battlefield(rogue.name, { label: 'rogue' })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const treasures = (g: ReturnType<typeof board>) =>
    g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 }).length;

  test('a Rogue alone that damages a player makes one Treasure', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'rogue', target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(treasures(g)).toBe(1);
    g.expect.invariants();
  });

  test('a Ninja and a Rogue damaging one player: one trigger; two players damaged: one each (CR 603.2c)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'thief', target: { player: 1 } },
      { attacker: 'rogue', target: { player: 1 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(treasures(g)).toBe(1);

    const h = board();
    h.advanceTo('declareAttackers');
    h.act(0).declareAttackers([
      { attacker: 'thief', target: { player: 1 } },
      { attacker: 'rogue', target: { player: 2 } },
    ]);
    h.advanceTo('combatDamage');
    const d = h.state.pending;
    if (d?.kind === 'orderTriggers') h.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    h.passAll();
    expect(treasures(h)).toBe(2);
  });

  test('a creature of another type does not trigger it', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
    expect(treasures(g)).toBe(0);
  });
});
