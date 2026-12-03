// The Virtue and Valor deck (issue 139), group C: the REAL Oracle text of Careful Cultivation, Timber Paladin, Daybreak Coronet, Indomitable Might, Umbra Mystic and Siona, Captain
// of the Pyleas (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes
// the parser writes for the real text are what the engine runs. Pins: CR 303.4 and 303.4b (an Aura enchants a permanent; "enchanted" is having an Aura attached), CR 611.3a and 613.8
// (a static ability follows the board and reads the host through layers 1, 4 and 5), CR 613.4b (base power and toughness) and CR 613.1f (abilities and keywords).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2 green
const MIGHT = 'SYNTHETIC Might Aura'; // {1}{G} Aura +2/+2
const WINGS = 'SYNTHETIC Wings Aura'; // {1}{U} Aura: flying
const SOL_RING = 'Sol Ring';
const VANILLA = 'SYNTHETIC Vanilla 3/3'; // 3/3 colorless
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Careful Cultivation: "As long as enchanted permanent is a creature, it gets +1/+3 and has reach and "{T}: Add {G}{G}.""', () => {
  const cultivation = real('Careful Cultivation');
  const CULTIVATION = cultivation.name;

  test('the card is valid', () => {
    expect(validateCard(cultivation)).toEqual([]);
  });

  test('a creature gets +1/+3 and reach; a permanent that is not a creature gets nothing', () => {
    const g = scenario()
      .define(cultivation)
      .seat(0)
      .battlefield(BEARS, SOL_RING)
      .battlefield(CULTIVATION, { attachedTo: BEARS })
      .seat(1)
      .build();
    g.expect.pt(BEARS, 3, 5);
    g.expect.derived(BEARS, { keywords: ['reach'] });
    g.expect.invariants();
    const none = scenario()
      .define(cultivation)
      .seat(0)
      .battlefield(SOL_RING)
      .battlefield(CULTIVATION, { attachedTo: SOL_RING })
      .seat(1)
      .build();
    none.expect.derived(SOL_RING, { keywords: [] });
  });

  test('the enchanted creature taps for {G}{G}', () => {
    const g = scenario()
      .define(cultivation)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(CULTIVATION, { attachedTo: BEARS })
      .seat(1)
      .build();
    g.act(0).tapForMana(BEARS);
    g.expect.pool(0, { G: 2 });
  });
});

describe('Timber Paladin: "As long as ~ is enchanted by exactly one Aura, it has base power and toughness 3/3." and its two siblings', () => {
  const paladin = real('Timber Paladin');
  const PALADIN = paladin.name;

  test('the card is valid', () => {
    expect(validateCard(paladin)).toEqual([]);
  });

  test('1/1 alone, 3/3 with one Aura (and the Aura gives its own bonus after the base), 5/5 and vigilance with two, 10/10 vigilance and trample with three', () => {
    const none = scenario().define(paladin).seat(0).battlefield(PALADIN).seat(1).build();
    none.expect.pt(PALADIN, 1, 1);
    none.expect.derived(PALADIN, { keywords: [] });

    const one = scenario()
      .define(paladin)
      .seat(0)
      .battlefield(PALADIN)
      .battlefield(MIGHT, { attachedTo: PALADIN })
      .seat(1)
      .build();
    one.expect.pt(PALADIN, 5, 5); // base 3/3, then Might +2/+2 (CR 613.4)
    one.expect.derived(PALADIN, { keywords: [] });

    const two = scenario()
      .define(paladin)
      .seat(0)
      .battlefield(PALADIN)
      .battlefield(MIGHT, { attachedTo: PALADIN })
      .battlefield(WINGS, { attachedTo: PALADIN })
      .seat(1)
      .build();
    two.expect.pt(PALADIN, 7, 7); // base 5/5 and Might
    two.expect.derived(PALADIN, { keywords: ['vigilance', 'flying'] });

    const three = scenario()
      .define(paladin)
      .seat(0)
      .battlefield(PALADIN)
      .battlefield(MIGHT, { attachedTo: PALADIN })
      .battlefield(WINGS, { attachedTo: PALADIN })
      .battlefield(MIGHT, { attachedTo: PALADIN })
      .seat(1)
      .build();
    three.expect.pt(PALADIN, 14, 14); // base 10/10 and two Mights
    three.expect.derived(PALADIN, { keywords: ['vigilance', 'trample', 'flying'] });
    three.expect.invariants();
  });

  test('an Aura an opponent controls counts, an Aura on another creature does not', () => {
    const g = scenario()
      .define(paladin)
      .seat(0)
      .battlefield(PALADIN, BEARS)
      .battlefield(WINGS, { attachedTo: BEARS })
      .seat(1)
      .battlefield(MIGHT, { attachedTo: PALADIN })
      .build();
    g.expect.pt(PALADIN, 5, 5);
    g.expect.pt(BEARS, 2, 2);
  });
});

describe('Daybreak Coronet: "Enchant creature with another Aura attached to it"', () => {
  const coronet = real('Daybreak Coronet');
  const CORONET = coronet.name;

  test('the card is valid and gives +3/+3, first strike, vigilance and lifelink', () => {
    expect(validateCard(coronet)).toEqual([]);
    const g = scenario()
      .define(coronet)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(MIGHT, { attachedTo: BEARS })
      .battlefield(CORONET, { attachedTo: BEARS })
      .seat(1)
      .build();
    g.expect.pt(BEARS, 7, 7); // Might +2/+2 and the Coronet +3/+3
    g.expect.derived(BEARS, { keywords: ['firstStrike', 'vigilance', 'lifelink'] });
  });

  test('the spell can aim only at a creature that already has an Aura on it (an Aura of an opponent counts)', () => {
    const g = scenario()
      .define(coronet)
      .seat(0)
      .hand(CORONET)
      .battlefield('Plains', 'Plains', BEARS, 'Wall of Stone')
      .battlefield(MIGHT, { attachedTo: BEARS })
      .seat(1)
      .battlefield('Serra Angel')
      .battlefield(WINGS, { attachedTo: 'Serra Angel' })
      .build();
    g.act(0).cast(CORONET, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(CORONET, BEARS);
  });

  test('a creature with no Aura on it is not a legal target', () => {
    const g = scenario()
      .define(coronet)
      .seat(0)
      .hand(CORONET)
      .battlefield('Plains', 'Plains', BEARS, 'Wall of Stone')
      .battlefield(MIGHT, { attachedTo: BEARS })
      .seat(1)
      .build();
    expect(() => g.act(0).cast(CORONET, { targets: ['Wall of Stone'], pay: true })).toThrow();
  });

  test('an Aura of an opponent on the creature is enough', () => {
    const g = scenario()
      .define(coronet)
      .seat(0)
      .hand(CORONET)
      .battlefield('Plains', 'Plains')
      .seat(1)
      .battlefield('Serra Angel')
      .battlefield(WINGS, { attachedTo: 'Serra Angel' })
      .build();
    g.act(0).cast(CORONET, { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.attached(CORONET, 'Serra Angel');
  });

  test('the Coronet does not count itself: with no other Aura it falls off (CR 704.5m)', () => {
    const g = scenario()
      .define(coronet)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(CORONET, { attachedTo: BEARS })
      .seat(1)
      .build();
    g.act(0).pass(); // state-based actions are checked as the game goes on
    g.expect.zone(CORONET, 'graveyard', { seat: 0 });
  });

  test('with another Aura on the creature it stays', () => {
    const g = scenario()
      .define(coronet)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(WINGS, { attachedTo: BEARS })
      .battlefield(CORONET, { attachedTo: BEARS })
      .seat(1)
      .build();
    g.expect.zone(CORONET, 'battlefield', { seat: 0 });
    g.expect.attached(CORONET, BEARS);
  });
});

describe('Indomitable Might: "Enchanted creature\'s controller may have it assign its combat damage as though it weren\'t blocked."', () => {
  const might = real('Indomitable Might');
  const INDOMITABLE = might.name;

  const board = () =>
    scenario({ seats: 3 })
      .define(might)
      .seat(0)
      .battlefield(BEARS)
      .library(...LIBRARY)
      // The Aura is controlled by an opponent: the controller of the enchanted creature chooses, not the Aura's.
      .seat(1)
      .battlefield(INDOMITABLE, { attachedTo: BEARS })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(VANILLA)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid and gives +3/+3', () => {
    expect(validateCard(might)).toEqual([]);
    board().expect.pt(BEARS, 5, 5);
  });

  test('a blocked enchanted creature asks its controller: all of its damage may go to the player it attacks (3 seats)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([{ blocker: VANILLA, attacker: BEARS }]);
    g.passAll();
    g.expect.pending('assignDamage', 0);
    g.act(0).assignDamage([{ from: BEARS, to: { player: 2 }, amount: 5 }]);
    g.expect.life(2, 35);
    g.expect.life(1, 40);
    g.expect.zone(VANILLA, 'battlefield', { seat: 2 });
  });

  test('the controller may instead let the blocker take it, and a split is refused', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([{ blocker: VANILLA, attacker: BEARS }]);
    g.passAll();
    g.expect.illegal(0, {
      assignDamage: [
        { from: BEARS, to: VANILLA, amount: 3 },
        { from: BEARS, to: { player: 2 }, amount: 2 },
      ],
    });
    g.act(0).assignDamage([{ from: BEARS, to: VANILLA, amount: 5 }]);
    g.expect.life(2, 40);
    g.expect.zone(VANILLA, 'graveyard', { seat: 2 });
  });

  test('a creature that is not enchanted by it has no such choice', () => {
    const g = scenario({ seats: 3 })
      .define(might)
      .seat(0)
      .battlefield(BEARS)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .battlefield(VANILLA)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([{ blocker: VANILLA, attacker: BEARS }]);
    g.passAll();
    g.expect.life(2, 40);
  });
});

describe('Siona, Captain of the Pyleas: "Whenever an Aura you control becomes attached to a creature you control, create a 1/1 white Human Soldier creature token."', () => {
  const siona = real('Siona, Captain of the Pyleas');
  const SIONA = siona.name;
  const FILL = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;

  const humans = (g: ReturnType<ReturnType<typeof scenario>['build']>, seat: 0 | 1 | 2 = 0) =>
    g.find({ name: 'Human Soldier', zone: 'battlefield', seat }).length;

  test('the card is valid', () => {
    expect(validateCard(siona)).toEqual([]);
  });

  test('an Aura cast onto a creature you control makes a Human Soldier token (it enters attached)', () => {
    const g = scenario()
      .define(siona)
      .seat(0)
      .hand(MIGHT)
      .battlefield(SIONA, BEARS, 'Forest', 'Forest')
      .library(...FILL)
      .seat(1)
      .library(...FILL)
      .build();
    g.act(0).cast(MIGHT, { targets: [BEARS], pay: true });
    g.passAll(); // the Aura resolves and enters attached: the trigger goes on the stack
    g.passAll();
    expect(humans(g)).toBe(1);
    g.expect.attached(MIGHT, BEARS);
  });

  test('an Aura on the battlefield that moves to another creature you control triggers (CR 701.3)', () => {
    const WANDERER = 'SYNTHETIC Loyal Wanderer'; // Aura: whenever a creature enters, you may attach this Aura to that creature
    const g = scenario()
      .define(siona)
      .seat(0)
      .hand('Serra Angel')
      .battlefield(SIONA, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(WANDERER, { attachedTo: SIONA })
      .library(...FILL)
      .seat(1)
      .library(...FILL)
      .build();
    expect(humans(g)).toBe(0);
    g.act(0).cast('Serra Angel', { pay: true });
    g.passAll(); // the Angel resolves; the Wanderer's trigger goes on the stack
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.attached(WANDERER, 'Serra Angel');
    g.passAll();
    expect(humans(g)).toBe(1);
  });

  test('an Aura on a creature an opponent controls does not trigger (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(siona)
      .seat(0)
      .hand(MIGHT)
      .battlefield(SIONA, 'Forest', 'Forest')
      .library(...FILL)
      .seat(1)
      .battlefield('Serra Angel')
      .library(...FILL)
      .seat(2)
      .library(...FILL)
      .build();
    g.act(0).cast(MIGHT, { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.attached(MIGHT, 'Serra Angel');
    expect(humans(g, 0)).toBe(0);
  });

  test('an Aura an opponent controls that becomes attached to your creature does not trigger (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(siona)
      .seat(0)
      .battlefield(SIONA, BEARS)
      .library(...FILL)
      .seat(1)
      .library(...FILL)
      .hand(MIGHT)
      .battlefield('Forest', 'Forest')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(MIGHT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(MIGHT, BEARS);
    expect(humans(g, 0)).toBe(0);
  });
});

describe('Umbra Mystic: "Auras attached to permanents you control have umbra armor."', () => {
  const mystic = real('Umbra Mystic');
  const MYSTIC = mystic.name;
  const MURDER = 'Murder';
  const FILLER = ['Island', 'Island', 'Island'] as const;

  const board = (options: { readonly mysticSeat: 0 | 1 } = { mysticSeat: 0 }) => {
    const s = scenario().define(mystic).seat(0);
    if (options.mysticSeat === 0) s.battlefield(MYSTIC);
    s.battlefield(BEARS)
      .battlefield(MIGHT, { attachedTo: BEARS })
      .library(...FILLER)
      .seat(1);
    if (options.mysticSeat === 1) s.battlefield(MYSTIC);
    return s
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand(MURDER)
      .library(...FILLER)
      .build();
  };

  test('the card is valid', () => {
    expect(validateCard(mystic)).toEqual([]);
  });

  test('destroying the enchanted permanent removes the Aura instead (CR 702.89a)', () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast(MURDER, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(MIGHT, 'graveyard', { seat: 0 });
  });

  test('without the Mystic the same Aura protects nothing: the creature dies', () => {
    const g = scenario()
      .define(mystic)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(MIGHT, { attachedTo: BEARS })
      .library(...FILLER)
      .seat(1)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand(MURDER)
      .library(...FILLER)
      .build();
    g.act(0).pass();
    g.act(1).cast(MURDER, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('only Auras on permanents its controller controls: the Mystic of the opponent protects nothing here', () => {
    const g = board({ mysticSeat: 1 });
    g.act(0).pass();
    g.act(1).cast(MURDER, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('an Aura of an opponent on a permanent you control gets umbra armor too (3 seats: the host decides)', () => {
    const g = scenario({ seats: 3 })
      .define(mystic)
      .seat(0)
      .battlefield(MYSTIC, BEARS)
      .library(...FILLER)
      .seat(1)
      .battlefield(MIGHT, { attachedTo: BEARS })
      .library(...FILLER)
      .seat(2)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand(MURDER)
      .library(...FILLER)
      .build();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(MURDER, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(MIGHT, 'graveyard', { seat: 1 });
  });

  test('an Aura on a permanent of someone else gets none (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(mystic)
      .seat(0)
      .battlefield(MYSTIC)
      .battlefield(MIGHT, { attachedTo: 'Serra Angel' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Serra Angel')
      .library(...FILLER)
      .seat(2)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand(MURDER)
      .library(...FILLER)
      .build();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(MURDER, { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
  });
});
