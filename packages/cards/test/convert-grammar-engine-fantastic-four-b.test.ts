// The Fantastic Four deck, group B: "the number of colors among permanents you control and spells you've cast this turn" (CR 105.2 colors, 601.2i spells cast).
// The REAL Oracle text of First Family (golden corpus) goes through the grammar with no override and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, syntheticCard, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('First Family: draw X and gain X, X the colors among your permanents and the spells you cast this turn', () => {
  const family = real('First Family');
  const board = () =>
    scenario()
      .define(family)
      .seat(0)
      .library(...LIBRARY)
      .hand(family.name, 'Lightning Bolt')
      .battlefield('Grizzly Bears')
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(family)).toEqual([]);
  });

  test("the spell's own colors count, and a green permanent adds nothing new: two colors", () => {
    const g = board();
    g.act(0).cast(family.name).pay();
    g.passAll();
    g.expect.life(0, 42);
    g.expect.zone('Island', 'hand', { count: 2 });
    g.expect.invariants();
  });

  test('a red spell cast earlier this turn is a third color (CR 601.2i), though it has resolved', () => {
    const g = board();
    g.act(0)
      .cast('Lightning Bolt', { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.act(0).cast(family.name).pay();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone('Island', 'hand', { count: 3 });
    g.expect.invariants();
  });
});

describe('the wording is read only as the Oracle text has it', () => {
  test.each([
    'You draw X cards, where X is the number of colors among permanents you control and spells you cast this turn.',
    'You draw X cards, where X is the number of colors among permanents you control and spells your opponents have cast this turn.',
    "You draw X cards, where X is the number of colors among permanents you control and spells you've cast this game.",
  ])('"%s" is not read', (text) => {
    expect(dropped(text).text).toBe(text);
  });
});

describe('Silver Surfer: a creature attacks the damaged player each combat until the end of your next turn (3 seats)', () => {
  const surfer = real("Silver Surfer, Galactus's Herald");
  const board = () =>
    scenario({ seats: 3 })
      .define(surfer)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(surfer.name, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(surfer)).toEqual([]);
  });

  test('the creature of another player must attack the damaged player, not the controller (CR 508.1d)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: surfer.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers')
      throw new Error(`expected declareAttackers, got ${d?.kind}`);
    expect(d.mustAttack).toEqual([g.id('Grizzly Bears')]);
    expect(g.act(2).try.declareAttackers([]).ok).toBe(false);
    expect(
      g.act(2).try.declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 0 } }]).ok,
    ).toBe(false);
    expect(
      g.act(2).try.declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 1 } }]).ok,
    ).toBe(true);
  });
});

describe('Galactus: attacks the opponent with the most life each combat unless you control Silver Surfer (3 seats)', () => {
  const galactus = real('Galactus, Devourer of Worlds');
  const surfer = real("Silver Surfer, Galactus's Herald");
  const board = (withSurfer: boolean) => {
    const b = scenario({ seats: 3 })
      .define(galactus)
      .define(surfer)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(galactus.name, ...(withSurfer ? [surfer.name] : []))
      .seat(1)
      .library(...LIBRARY)
      .life(30)
      .seat(2)
      .library(...LIBRARY)
      .life(35)
      .seat(0)
      .at('precombatMain', { active: 0 });
    return b.build();
  };

  test('the card is valid', () => {
    expect(validateCard(galactus)).toEqual([]);
  });

  test('it must attack the opponent with the most life, and nobody else (CR 508.1d)', () => {
    const g = board(false);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(0).try.declareAttackers([]).ok).toBe(false);
    expect(
      g.act(0).try.declareAttackers([{ attacker: galactus.name, target: { player: 1 } }]).ok,
    ).toBe(false);
    expect(
      g.act(0).try.declareAttackers([{ attacker: galactus.name, target: { player: 2 } }]).ok,
    ).toBe(true);
  });

  test('with the named creature it is not forced to attack', () => {
    const g = board(true);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(0).try.declareAttackers([]).ok).toBe(true);
  });
});

describe('Willie Lumpkin: the damaged player may draw, and if they do they can not attack you or your permanents on their next turn (3 seats)', () => {
  const willie = real('Willie Lumpkin, Postman');
  const walker = parsed('SYNTHETIC Test Walker', 'Planeswalker — Test', '', {
    manaCost: '{2}',
    loyalty: '4',
  });
  const board = () =>
    scenario({ seats: 3 })
      .define(willie)
      .define(walker)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(willie.name, { label: 'willie' })
      .battlefield(walker.name, { label: 'walker' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'b1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'b2' })
      .at('precombatMain', { active: 0 })
      .build();

  /** Willie hits seat 1; the trigger resolves up to the question asked of seat 1. */
  const hit = (g: ScenarioGame) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'willie', target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('the card is valid', () => {
    expect(validateCard(willie)).toEqual([]);
  });

  test('a player who accepted draws, and cannot attack the controller or their planeswalker, but can attack others', () => {
    const g = board();
    hit(g);
    g.act(1).accept();
    const inHand = (seat: number) =>
      Object.values(g.state.objects).filter((o) => o.zone === 'hand' && o.owner === seat).length;
    expect([inHand(0), inHand(1), inHand(2)]).toEqual([1, 1, 0]);
    // CR 611.2a: it lasts until the end of the next turn of the player who drew, not until the controller's next turn.
    const bar = g.state.continuousEffects.find(
      (e) => e.change.kind === 'creaturesCantAttackPlayer',
    );
    expect(bar?.until).toMatchObject({ kind: 'turnEnd', seat: 1 });
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 1 });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'b1', target: 'walker' }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 2 } }] });
    g.expect.invariants();
  });

  test('a player who declined is not barred', () => {
    const g = board();
    hit(g);
    g.act(1).decline();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: 'walker' }] });
  });

  test('the bar ends with their turn: the turn after it, they may attack the controller again', () => {
    const g = board();
    hit(g);
    g.act(1).accept();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(1).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(2).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(0).declareAttackers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 1 });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'b1', target: { player: 0 } }] });
  });
});

describe('Dragon Man: power from the greatest mana value among noncreature permanents and graveyard cards, castable from the graveyard by discarding a card', () => {
  const dragon = real('Dragon Man, Reformed Robot');
  const board = (build: (b: ReturnType<typeof scenario>) => void = () => {}) => {
    const b = scenario()
      .define(dragon)
      .seat(0)
      .library(...LIBRARY)
      .pool('WUWU');
    build(b);
    return b
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const powerOf = (g: ScenarioGame) =>
    getView(g.state, 0).battlefield.find((v) => v.name === dragon.name)?.power;

  test('the card is valid', () => {
    expect(validateCard(dragon)).toEqual([]);
  });

  test('on the battlefield it reads noncreature permanents you control and noncreature cards in your graveyard, and nothing of creatures or of other players', () => {
    const g = board((b) =>
      b
        .battlefield(dragon.name, { label: 'dragon' })
        .battlefield('Sol Ring')
        .battlefield('Grizzly Bears')
        .graveyard('Grizzly Bears')
        .graveyard('Divination'),
    );
    // Sol Ring 1, Divination 3 in the graveyard; the creatures (mana value 2) are not read.
    expect(powerOf(g)).toBe(3);
    const lower = board((b) =>
      b
        .battlefield(dragon.name, { label: 'dragon' })
        .battlefield('Sol Ring')
        .battlefield('Grizzly Bears')
        .graveyard('Grizzly Bears'),
    );
    expect(powerOf(lower)).toBe(1);
    // A noncreature card in another player's graveyard is not read.
    const theirs = board((b) =>
      b.battlefield(dragon.name, { label: 'dragon' }).seat(1).graveyard('Divination').seat(0),
    );
    expect(powerOf(theirs)).toBe(0);
  });

  test('it may be cast from the graveyard by discarding a card, and by no other way', () => {
    const g = board((b) => b.graveyard(dragon.name).hand('Grizzly Bears', 'Island'));
    g.act(0).cast(dragon.name, { pay: true });
    expect(g.state.pending).toMatchObject({
      kind: 'chooseCards',
      purpose: 'discard',
      zone: 'hand',
      min: 1,
      max: 1,
      forCost: true,
    });
    g.act(0).chooseCards({ name: 'Grizzly Bears', zone: 'hand', seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.zone(dragon.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with no card in hand to discard it cannot be cast from the graveyard (CR 118.3)', () => {
    const g = board((b) => b.graveyard(dragon.name));
    g.expect.illegal(0, { cast: { name: dragon.name, zone: 'graveyard' } });
  });
});

describe('Annie Joins Up: a triggered ability of a legendary creature you control triggers an additional time (CR 603.2d)', () => {
  const annie = real('Annie Joins Up');
  const thing = real('The Thing');
  const board = (withAnnie: boolean) =>
    scenario()
      .define(annie)
      .define(thing)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield(thing.name)
      .battlefield(...(withAnnie ? [annie.name] : []))
      .battlefield('Mountain', { count: 3 })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const counters = (withAnnie: boolean) => {
    const g = board(withAnnie);
    g.act(0)
      .cast('Lightning Bolt', { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(annie)).toEqual([]);
  });

  test('without it The Thing gets four counters, with it eight', () => {
    counters(false).expect.counters(thing.name, { '+1/+1': 4 });
    const g = counters(true);
    g.expect.counters(thing.name, { '+1/+1': 8 });
    g.expect.invariants();
  });

  test('a triggered ability of a creature that is not legendary does not trigger again', () => {
    expect(
      dropped(
        'If a triggered ability of a nonlegendary creature you control triggers, that ability triggers an additional time.',
        'enchantment',
      ).text,
    ).toMatch(/nonlegendary/);
  });
});

describe('Negative Zone Portal: exile cards, then at four creature cards flip a coin at your upkeep (CR 607.2a, 705, 701.13)', () => {
  const portal = real('Negative Zone Portal');
  const BEAR = 'Grizzly Bears';
  const board = (seed: number) =>
    scenario()
      .seed(seed)
      .define(portal)
      .seat(0)
      .library(...Array.from({ length: 30 }, () => 'Island'))
      .battlefield(portal.name)
      .battlefield('Mountain', { count: 2 })
      .seat(1)
      .library(...Array.from({ length: 30 }, () => 'Island'))
      .graveyard(BEAR, BEAR, BEAR, BEAR)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(portal)).toEqual([]);
  });

  test('with four exiled creature cards the upkeep flip keeps it or sacrifices it and returns one card at random', () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 10; seed += 1) {
      const g = board(seed);
      const portalId = g.id(portal.name);
      for (let n = 0; n < 4; n += 1) {
        g.act(0)
          .activate(portal.name, {
            ability: 0,
            targets: [{ name: BEAR, seat: 1, zone: 'graveyard', nth: 0 }],
          })
          .pay();
        g.passAll();
        if (n < 3) {
          g.advanceTo('precombatMain', { turn: 'next' });
          g.advanceTo('precombatMain', { turn: 'next' });
        }
      }
      g.expect.zone(BEAR, 'exile', { count: 4 });
      g.advanceTo('upkeep', { turn: 'next' });
      g.advanceTo('upkeep', { turn: 'next' });
      // The upkeep trigger asks for the call, then the flip decides.
      g.passAll();
      const d = g.state.pending;
      if (d?.kind === 'chooseOption') g.act(0).chooseOption('Heads');
      g.passAll();
      const alive = g.state.objects[portalId]?.zone === 'battlefield';
      const exiled = Object.values(g.state.objects).filter((o) => o.zone === 'exile').length;
      if (!alive) {
        // The card returned went to its owner's hand (CR 400.3), not to a graveyard.
        g.expect.zone(BEAR, 'hand', { count: 1 });
      }
      outcomes.add(alive ? 'kept' : `sacrificed:${exiled}`);
      g.expect.invariants();
    }
    expect([...outcomes].sort()).toEqual(['kept', 'sacrificed:3']);
  }, 30_000);
});

describe('Power Pack: exile an instant or sorcery card of your graveyard at random, cast it free next upkeep, exile it afterwards (3 seats)', () => {
  const pack = real('Power Pack');
  const BOLT = 'Lightning Bolt';
  const board = (seed: number, graveyard: readonly string[] = [BOLT, 'Grizzly Bears']) =>
    scenario({ seats: 3 })
      .seed(seed)
      .define(pack)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(pack.name)
      .graveyard(...graveyard)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(BOLT)
      .seat(2)
      .library(...LIBRARY)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  const hit = (g: ScenarioGame) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: pack.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('the card is valid', () => {
    expect(validateCard(pack)).toEqual([]);
  });

  test('only an instant or sorcery card of your own graveyard is exiled', () => {
    const g = board(1);
    hit(g);
    g.expect.zone(BOLT, 'exile', { count: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { count: 1 });
    expect(g.state.seats[1]?.graveyard.length).toBe(1);
    g.expect.invariants();
  });

  test('one of two eligible cards is picked by the seeded generator, both are reachable', () => {
    const picked = new Set<string>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = board(seed, [BOLT, 'Counterspell']);
      hit(g);
      expect(g.state.seats[0]?.graveyard.length).toBe(1);
      for (const name of [BOLT, 'Counterspell']) {
        if (g.find({ name, zone: 'exile' }).length === 1) picked.add(name);
      }
    }
    expect(picked.has(BOLT)).toBe(true);
    expect(picked.has('Counterspell')).toBe(true);
  });

  test('at your next upkeep you may cast it free, and it is exiled afterwards, not put into the graveyard', () => {
    const g = board(1);
    hit(g);
    for (let turns = 0; turns < 3; turns += 1) g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.zone(BOLT, 'exile', { count: 1 });
    expect(g.state.seats[0]?.graveyard.length).toBe(1);
    g.expect.invariants();
  });

  test('declining the offer casts nothing', () => {
    const g = board(1);
    hit(g);
    for (let turns = 0; turns < 3; turns += 1) g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.life(2, 40);
    g.expect.zone(BOLT, 'exile', { count: 1 });
    g.expect.invariants();
  });
});

describe('Human Torch: pay {R}{G}{W}{U} when it attacks, and its combat damage to an opponent is dealt to each other opponent too (3 seats)', () => {
  const torch = real('Human Torch');
  const board = () =>
    scenario({ seats: 3 })
      .define(torch)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(torch.name)
      .battlefield('Mountain', 'Forest', 'Plains', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  const attack = (g: ScenarioGame, pay: boolean) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: torch.name, target: { player: 1 } }]);
    g.passAll();
    if (pay) {
      g.act(0).accept();
      g.act(0).payAuto();
    } else g.act(0).decline();
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('the card is valid', () => {
    expect(validateCard(torch)).toEqual([]);
  });

  test('paid: the damaged opponent takes 3 and the other opponent takes 3 too, the controller nothing', () => {
    const g = board();
    attack(g, true);
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('not paid: only the damaged opponent takes damage', () => {
    const g = board();
    attack(g, false);
    g.expect.life(1, 37);
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});

describe('Mister Fantastic: copy a triggered ability you control twice, with new targets for each copy (3 seats)', () => {
  const fantastic = real('Mister Fantastic');
  const SCOUT = 'SYNTHETIC Needling Scout';
  const board = () =>
    scenario({ seats: 3 })
      .define(fantastic)
      .define(syntheticCard(SCOUT))
      .seat(0)
      .library(...LIBRARY)
      .hand(SCOUT)
      .battlefield(fantastic.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Forest', 'Plains', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(0)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(fantastic)).toEqual([]);
  });

  test('two copies of the trigger, each aimed at a player of its own choosing (CR 707.10, 707.10c)', () => {
    const g = board();
    g.act(0).cast(SCOUT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    const trigger = g.state.stack.at(-1) ?? '';
    g.act(0).activate(fantastic.name, { targets: [trigger], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 38);
    g.expect.life(0, 40);
    g.expect.invariants();
  });
});

describe('Genesis Ultimatum: look at the top five, any number of permanents onto the battlefield, the rest into the hand, then exile it (3 seats)', () => {
  const ultimatum = real('Genesis Ultimatum');
  const board = () =>
    scenario({ seats: 3 })
      .seed(5)
      .define(ultimatum)
      .seat(0)
      .library('Grizzly Bears', 'Sol Ring', 'Lightning Bolt', 'Island', 'Divination', 'Island')
      .hand(ultimatum.name)
      .battlefield('Forest', { count: 2 })
      .battlefield('Island', { count: 3 })
      .battlefield('Mountain', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(ultimatum)).toEqual([]);
  });

  test('the chosen permanents enter, the rest go to the hand, and the spell is exiled', () => {
    const g = board();
    g.act(0).cast(ultimatum.name, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards' });
    g.act(0).chooseCards(
      { name: 'Grizzly Bears', zone: 'library', seat: 0 },
      { name: 'Sol Ring', zone: 'library', seat: 0 },
    );
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.expect.zone('Divination', 'hand', { seat: 0 });
    g.expect.zone(ultimatum.name, 'exile', { seat: 0 });
    // The sixth card was not looked at.
    expect(g.find({ name: 'Island', zone: 'library' })).toBeDefined();
    g.expect.invariants();
  });

  test('choosing none puts all five cards into the hand', () => {
    const g = board();
    g.act(0).cast(ultimatum.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    g.expect.zone(ultimatum.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});
