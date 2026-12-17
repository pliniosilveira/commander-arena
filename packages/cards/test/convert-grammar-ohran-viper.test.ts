// "Whenever this creature deals combat damage to a creature, destroy that creature at end of combat." (Ohran Viper) and its siblings without the delay (Phage the Untouchable,
// Kaldra Compleat's granted ability): "that creature" of a trigger about combat damage dealt to a creature is the creature that was dealt the damage (the engine's
// `triggerDamagedObject`, CR 510.2, 603.2), never the source the binding pass finds before it. The delayed destroy binds that creature as it is created (CR 603.7c, checked with
// `pnpm rule`): a creature that left the battlefield since is a new object (CR 400.7) and is not destroyed. The real cards come from the golden corpus, read through the grammar only;
// the other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};
const VIPER = real('Ohran Viper');
const PHAGE = real('Phage the Untouchable');
const DAMAGED = { kind: 'triggerDamagedObject' } as const;
const HITS_A_CREATURE = { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'creature' };

describe('the cards read', () => {
  test('Ohran Viper: supported, validateCard is clean, the delayed destroy names the creature dealt damage', () => {
    expect(VIPER.support.unparsed).toEqual([]);
    expect(VIPER.support.status).toBe('supported');
    expect(validateCard(VIPER.definition)).toEqual([]);
    expect(VIPER.definition.faces[0]?.abilities[0]).toEqual({
      kind: 'triggered',
      trigger: HITS_A_CREATURE,
      effect: {
        kind: 'delayedTrigger',
        at: { step: 'combatEnd', whose: 'each' },
        effect: { kind: 'destroy', objects: DAMAGED },
      },
    });
  });

  test('Phage the Untouchable: "destroy that creature" is the creature dealt damage, not Phage', () => {
    expect(PHAGE.support.status).toBe('supported');
    expect(validateCard(PHAGE.definition)).toEqual([]);
    expect(PHAGE.definition.faces[0]?.abilities).toContainEqual({
      kind: 'triggered',
      trigger: HITS_A_CREATURE,
      effect: { kind: 'destroy', objects: DAMAGED, cantBeRegenerated: true },
    });
  });

  test('"exile that creature" reads the same object', () => {
    const face = readAll(
      'Whenever ~ deals combat damage to a creature, exile that creature.',
      'creature',
    );
    expect(face.abilities[0]).toMatchObject({ effect: { kind: 'exile', objects: DAMAGED } });
  });

  test('"that creature" where the effect cannot name the object of the trigger stays unread, never the source', () => {
    dropped(
      "Whenever ~ deals combat damage to a creature, you gain life equal to that creature's power.",
      'creature',
    );
  });
});

const WALL = parsed('SYNTHETIC Viper Wall', 'Creature — Wall', '', {
  manaCost: '{1}{U}',
  power: '0',
  toughness: '5',
  colors: ['U'],
});
const BLINK = parsed(
  'SYNTHETIC Viper Blink',
  'Instant',
  "Exile target creature you control, then return that card to the battlefield under its owner's control.",
  { manaCost: '{U}', colors: ['U'] },
);
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

function table(defenderHand: readonly CardDefinition[] = []) {
  const b = scenario({ seats: 3 }).define(VIPER.definition);
  for (const card of [WALL, BLINK]) b.define(card);
  b.seat(0)
    .battlefield(VIPER.definition.name)
    .library(...FILLER);
  const defender = b
    .seat(1)
    .battlefield(WALL.name, 'Island')
    .library(...FILLER);
  for (const card of defenderHand) defender.hand(card.name);
  b.seat(2).library(...FILLER);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker: VIPER.definition.name, target: { player: 1 } }]);
  g.advanceTo('declareBlockers');
  g.act(1).declareBlockers([{ blocker: WALL.name, attacker: VIPER.definition.name }]);
  g.passAll();
  g.advanceTo('combatDamage');
  return g;
}

describe('Ohran Viper in a game of three seats (CR 510.2, 603.7c, 511.1)', () => {
  test('the blocker it dealt damage to survives the damage and is destroyed at end of combat; the Viper stays', () => {
    const g = table();
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard', { seat: 1 });
    g.expect.zone(VIPER.definition.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a blocker that left the battlefield and came back before end of combat is a new object and survives (CR 400.7)', () => {
    const g = table([BLINK]);
    g.passAll();
    const before = g.id(WALL.name);
    g.act(0).pass();
    g.act(1).cast(BLINK.name, { targets: [{ name: WALL.name }], pay: true });
    g.passAll();
    expect(g.id(WALL.name)).not.toBe(before);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    expect(g.state.delayedTriggers).toEqual([]);
  });
});
