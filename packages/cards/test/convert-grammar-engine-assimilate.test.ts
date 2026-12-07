// The keyword action assimilate (We Are The Borg deck, issue 80): Assimilate the Wounded, Gift of Perfection and The Borg Queen. The reminder text of the cards is the rule ("To assimilate a card, put it
// onto the battlefield under your control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types."): no Comprehensive Rules text this repository holds names it.
// Imported through the grammar (never a fixture), defined in an engine scenario with three seats and played through applyAction. Names start with "SYNTHETIC"; the wording is the real cards'.
// Rules pinned: CR 110.2a (put onto the battlefield under your control), 122.6 (enters with a counter), 613.1d and 205.1b, 205.3d (the type change: artifact in addition, the creature types replaced
// by Borg, the other subtypes stay), 611.2a (no duration), 115.1 and 601.2c (one target for each opponent), 700.4 (put there from the battlefield this turn), 701.20a and 608.2d (reveal; the controller
// chooses among the cards revealed), 701.13 (exile until), 401.4 and 401.5 (the rest on the bottom in a random order), 101.4 (turn order).
import type { CardDefinition, GameState, ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const REMINDER =
  "(Put it onto the battlefield under your control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types.)";
const TO_ASSIMILATE =
  "(To assimilate a card, put it onto the battlefield under your control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types.)";

const WOUNDED = parsed(
  'SYNTHETIC Parsed Assimilate the Wounded',
  'Instant',
  `For each opponent, assimilate up to one target creature card from that player's graveyard that was put there from the battlefield this turn. ${REMINDER}`,
  { manaCost: '{2}{B}', colors: ['B'] },
);
const GIFT = parsed(
  'SYNTHETIC Parsed Gift of Perfection',
  'Sorcery',
  `Each opponent reveals cards from the top of their library until they reveal a creature card. Assimilate one of the creature cards revealed this way. Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order. ${TO_ASSIMILATE}`,
  { manaCost: '{4}{U}', colors: ['U'] },
);
const QUEEN = parsed(
  'SYNTHETIC Parsed Borg Queen',
  'Legendary Artifact Creature — Borg Noble',
  `Artifact creatures you control get +2/+2.\nWhenever ~ enters or attacks, target opponent exiles cards from the top of their library until they exile a creature card. Assimilate that card. They put the rest on the bottom in a random order. ${TO_ASSIMILATE}`,
  { manaCost: '{4}{W}{U}{B}', colors: ['W', 'U', 'B'], power: '4', toughness: '4' },
);

const BEARS = 'Grizzly Bears'; // Creature — Bear 2/2
const ELVES = 'Llanowar Elves'; // Creature — Elf Druid 1/1
const SPIDER = 'Giant Spider'; // Creature — Spider 2/4
const ANGEL = 'Serra Angel'; // Creature — Angel 4/4
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const only = (def: CardDefinition) => def;
const nameOf = (state: GameState, id: ObjectId): string => {
  const card = state.objects[id]?.card;
  const instance = card === null || card === undefined ? undefined : state.cards[card];
  return instance === undefined ? '?' : (state.definitions[instance.definition]?.name ?? '?');
};
const libraryOf = (state: GameState, seat: 0 | 1 | 2): string[] =>
  (state.seats[seat]?.library ?? []).map((id) => nameOf(state, id));
const assimilated = (state: GameState) =>
  Object.values(state.objects).filter(
    (o) => o.zone === 'battlefield' && o.assimilatedBy !== undefined,
  );

describe('the grammar reads the three cards', () => {
  test('Assimilate the Wounded: one slot with at most one target for each opponent, in the graveyard', () => {
    const spell = only(WOUNDED).faces[0]?.spell;
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: {
            zone: 'graveyard',
            types: ['creature'],
            controller: 'opponent',
            putFromBattlefieldThisTurn: true,
          },
        },
        onePerOpponent: true,
      },
    ]);
    expect(spell?.effect).toEqual({ kind: 'assimilate', what: { kind: 'target', id: 't1' } });
  });

  test('Gift of Perfection: reveal for each opponent, the controller chooses one, assimilate, the rest to the bottom', () => {
    expect(only(GIFT).faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'revealUntil',
          from: { kind: 'eachOpponent' },
          perPlayer: true,
          filter: { types: ['creature'] },
          put: 'none',
          rest: 'stay',
        },
        {
          kind: 'opponentChoosesCard',
          objects: { kind: 'moved' },
          filter: { types: ['creature'] },
          byController: true,
          keepChosen: true,
          zone: 'library',
        },
        { kind: 'assimilate', what: { kind: 'moved' } },
        { kind: 'bottomRevealed' },
      ],
    });
  });

  test('The Borg Queen: one triggered ability for entering or attacking that exiles, assimilates and keeps the static ability', () => {
    const abilities = only(QUEEN).faces[0]?.abilities ?? [];
    // "enters or attacks" is two triggered abilities, one for each event.
    expect(abilities).toHaveLength(3);
    expect(abilities[0]).toMatchObject({ kind: 'static' });
    for (const trigger of abilities.slice(1)) {
      expect(trigger).toMatchObject({
        kind: 'triggered',
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exileUntilFound', filter: { types: ['creature'] }, restToBottom: true },
            { kind: 'assimilate', what: { kind: 'moved' } },
          ],
        },
      });
    }
  });
});

describe('Assimilate the Wounded: played in a three-seat game', () => {
  const board = (extra: (b: ReturnType<typeof scenario>) => void = () => undefined) => {
    const b = scenario({ seats: 3 })
      .define(WOUNDED)
      .seat(0)
      .library(...LIBRARY)
      .hand(WOUNDED.name, 'Lightning Bolt', 'Murder')
      .battlefield('Mountain', 'Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .graveyard(SPIDER)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES);
    extra(b);
    return b.at('precombatMain', { active: 0 }).build();
  };

  const killBoth = (g: ReturnType<typeof board>) => {
    g.act(0).cast('Lightning Bolt').targets([BEARS]).pay();
    g.passAll();
    g.act(0).cast('Murder').targets([ELVES]).pay();
    g.passAll();
  };

  test('only the creature cards that died this turn are offered, grouped by the opponent whose graveyard they are in', () => {
    const g = board();
    killBoth(g);
    g.act(0).cast(WOUNDED.name);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const spec = d.specs[0];
    expect(spec?.onePerGroup).toBe(true);
    expect(spec?.min).toBe(0);
    expect(spec?.max).toBe(2);
    const legal = (spec?.legal ?? []).map((t) =>
      t.kind === 'object' ? [nameOf(g.state, t.id), t.group] : null,
    );
    // The Spider has been in the graveyard of seat 1 since the game began: not put there this turn.
    expect(legal).toHaveLength(2);
    expect(legal).toContainEqual([BEARS, 1]);
    expect(legal).toContainEqual([ELVES, 2]);
  });

  test('both are assimilated: under my control, with a +1/+1 counter, a Borg artifact creature, and no other creature type', () => {
    const g = board();
    killBoth(g);
    g.act(0).cast(WOUNDED.name).targets([BEARS, ELVES]).pay();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.pt(BEARS, 3, 3);
    g.expect.pt(ELVES, 2, 2);
    g.expect.derived(BEARS, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    g.expect.derived(ELVES, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('one opponent has nothing to take: the other is assimilated alone, and the spell may be cast with no target', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt').targets([BEARS]).pay();
    g.passAll();
    g.act(0).cast(WOUNDED.name).targets([BEARS]).pay();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 2 });
    g.expect.derived(ELVES, { subtypes: ['Elf', 'Druid'] });
  });

  test('the assimilation is for good: the type change and the control stay until the end of the turn and after', () => {
    const g = board();
    killBoth(g);
    g.act(0).cast(WOUNDED.name).targets([BEARS]).pay();
    g.passAll();
    g.expect.derived(BEARS, { types: ['creature', 'artifact'], subtypes: ['Borg'] });
    expect(g.state.continuousEffects.filter((e) => e.until === 'permanent')).toHaveLength(2);
  });
});

describe('Gift of Perfection: played in a three-seat game', () => {
  const board = (library1: readonly string[], library2: readonly string[], seed = 7) =>
    scenario({ seats: 3 })
      .define(GIFT)
      .seed(seed)
      .seat(0)
      .library(...LIBRARY)
      .hand(GIFT.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library(...library1)
      .seat(2)
      .library(...library2)
      .at('precombatMain', { active: 0 })
      .build();

  test('each opponent reveals to a creature card; I choose one of the two and assimilate it; the rest go to the bottom', () => {
    const g = board(['Island', BEARS, 'Swamp'], ['Forest', 'Forest', ANGEL, 'Mountain']);
    g.act(0).cast(GIFT.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d).toMatchObject({ seat: 0, zone: 'library', min: 1, max: 1, reveal: true });
    expect(d.legal.map((id) => nameOf(g.state, id)).sort()).toEqual([BEARS, ANGEL]);
    g.act(0).chooseCards({ name: ANGEL, zone: 'library', seat: 2 });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.counters(ANGEL, { '+1/+1': 1 });
    g.expect.pt(ANGEL, 5, 5);
    g.expect.derived(ANGEL, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    // The Bears were not chosen: they stay in the library of seat 1, on the bottom with the card revealed before them, and the card below them stays on top.
    g.expect.zone(BEARS, 'library', { seat: 1 });
    const library1 = libraryOf(g.state, 1);
    expect(library1).toHaveLength(3);
    expect(library1[0]).toBe('Swamp');
    expect([...library1.slice(1)].sort()).toEqual(['Grizzly Bears', 'Island']);
    const library2 = libraryOf(g.state, 2);
    expect(library2).toHaveLength(3);
    expect(library2[0]).toBe('Mountain');
    expect([...library2.slice(1)].sort()).toEqual(['Forest', 'Forest']);
    g.expect.invariants();
  });

  test('the cards revealed are public: one event for each opponent, by name', () => {
    const g = board(['Island', BEARS, 'Swamp'], ['Forest', ANGEL]);
    g.act(0).cast(GIFT.name, { pay: true });
    g.passAll();
    const reveals = g.eventsSince(0).flatMap((e) => (e.kind === 'cardsRevealed' ? [e] : []));
    expect(reveals.map((e) => [e.seat, e.names])).toEqual([
      [1, ['Island', BEARS]],
      [2, ['Forest', ANGEL]],
    ]);
  });

  test('only one opponent has a creature card: nothing is asked, it is assimilated; the other library is revealed to its end and keeps its cards', () => {
    const g = board(['Island', 'Swamp'], ['Forest', SPIDER, 'Mountain']);
    g.act(0).cast(GIFT.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.derived(SPIDER, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(2);
  });

  test('no creature card in either library: nothing is assimilated and the libraries keep all their cards', () => {
    const g = board(['Island', 'Swamp'], ['Forest']);
    g.act(0).cast(GIFT.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(assimilated(g.state)).toHaveLength(0);
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(1);
  });

  test('the order of the bottom is random but fixed by the seed (CR 401.4)', () => {
    const order = (seed: number) => {
      const g = board(
        ['Island', 'Swamp', 'Forest', 'Mountain', BEARS, 'Plains'],
        ['Forest', ANGEL],
        seed,
      );
      g.act(0).cast(GIFT.name, { pay: true });
      g.passAll();
      g.act(0).chooseCards({ name: ANGEL, zone: 'library', seat: 2 });
      g.passAll();
      return libraryOf(g.state, 1).join(',');
    };
    expect(order(3)).toBe(order(3));
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(order)).size).toBeGreaterThan(1);
  });
});

describe('The Borg Queen: played in a three-seat game', () => {
  const board = (library2: readonly string[]) =>
    scenario({ seats: 3 })
      .define(QUEEN)
      .seed(5)
      .seat(0)
      .library(...LIBRARY)
      .hand(QUEEN.name)
      .battlefield('Plains', 'Island', 'Swamp', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Island', BEARS)
      .seat(2)
      .library(...library2)
      .at('precombatMain', { active: 0 })
      .build();

  test('entering: the target opponent exiles until a creature card, I assimilate it, the others go to the bottom', () => {
    const g = board(['Forest', 'Mountain', SPIDER, 'Swamp']);
    g.act(0).cast(QUEEN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.counters(SPIDER, { '+1/+1': 1 });
    // 2/4 and a +1/+1 counter, and +2/+2 from the Queen as an artifact creature.
    g.expect.pt(SPIDER, 5, 7);
    g.expect.derived(SPIDER, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    const library2 = libraryOf(g.state, 2);
    expect(library2).toHaveLength(3);
    expect(library2[0]).toBe('Swamp');
    expect([...library2.slice(1)].sort()).toEqual(['Forest', 'Mountain']);
    // Nothing of seat 1 was touched.
    g.expect.librarySize(1, 2);
    g.expect.invariants();
  });

  test('no creature card in the library: all of it is exiled and goes back, nothing is assimilated', () => {
    const g = board(['Forest', 'Mountain']);
    g.act(0).cast(QUEEN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.librarySize(2, 2);
    expect(assimilated(g.state)).toHaveLength(0);
  });

  test('the Queen is an artifact creature herself: she is a Borg and gets the bonus only for artifact creatures', () => {
    const g = board(['Forest', SPIDER]);
    g.act(0).cast(QUEEN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    // Seat 1's top card is Island, then Bears: the Bears are assimilated, and are 2/2 +1 counter +2/+2.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.pt(BEARS, 5, 5);
    g.expect.pt(QUEEN.name, 6, 6);
  });
});
