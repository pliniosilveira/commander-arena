// Fae Dominion (issue 138): "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (CR 118.12a, 608.2c): the fixed generic mana and
// the counted amount are one payment, the amount read as the counter resolves. Cards are SYNTHETIC (src/cards/fixtures/synthetic-fae-dominion.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { getView, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const STUTTER = 'SYNTHETIC Faerie Stutter';
const PIXIE = 'SYNTHETIC Faerie Pixie';
const DIVINATION = 'Divination'; // {2}{U}
const FILLER = Array.from({ length: 14 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([STUTTER, PIXIE])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('Faerie Stutter', () => {
  const duel = (opts: { faeries: number; theirLands: number }) => {
    const base = [STUTTER, PIXIE]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(STUTTER)
      .battlefield('Island');
    const g = (opts.faeries > 0 ? base.battlefield(PIXIE, { count: opts.faeries }) : base)
      .seat(1)
      .library(...FILLER)
      .hand(DIVINATION)
      .battlefield('Island', { count: opts.theirLands })
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(DIVINATION, { pay: true });
    g.act(1).pass();
    g.act(0).cast(STUTTER, { targets: [{ name: DIVINATION, seat: 1 }], pay: true });
    return g;
  };

  test('with no Faerie the cost is {2}: the caster of the spell is asked and pays exactly that', () => {
    const g = duel({ faeries: 0, theirLands: 6 });
    g.pass(0);
    g.pass(1);
    g.expect.pending('confirmOptional', 1);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('expected a question');
    expect(d.purpose).toBe('counterUnlessPays');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['2'] }]);
  });

  test('each Faerie adds {1}: two Faeries make it {4}, paid in one payment', () => {
    const g = duel({ faeries: 2, theirLands: 7 });
    g.pass(0);
    g.pass(1);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('expected a question');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['4'] }]);
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.handSize(1, 2);
  });

  test('a spell whose controller cannot pay the whole sum is countered without being asked', () => {
    // seat 1 spends 3 of 6 lands on Divination: three are left, and {2} plus two Faeries is {4}
    const g = duel({ faeries: 2, theirLands: 6 });
    g.passAll();
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.noEvent({ kind: 'cardDrawn', seat: 1 });
    g.expect.invariants();
  });

  test('declining to pay counters the spell', () => {
    const g = duel({ faeries: 1, theirLands: 7 });
    g.pass(0);
    g.pass(1);
    g.act(1).decline();
    g.expect.noEvent({ kind: 'cardDrawn', seat: 1 });
    g.expect.eventLog([{ kind: 'countered' }]);
  });
});

describe('validation', () => {
  test('a fixed cost that is not generic mana is refused next to a counted amount', () => {
    const def = syntheticCard(STUTTER);
    const face = def.faces[0];
    const effect = face?.spell?.effect;
    if (effect?.kind !== 'counterUnlessPays') throw new Error('unexpected shape');
    const bad = {
      ...def,
      faces: [
        {
          ...face,
          spell: {
            ...face?.spell,
            effect: { ...effect, cost: [{ kind: 'mana', symbols: ['U'] }] },
          },
        },
      ],
    };
    expect(validateCard(bad as typeof def).length).toBeGreaterThan(0);
  });
});

// "When ~ enters, sacrifice it unless you return another creature you control to its owner's hand." (CR 118.12a, 608.2d, 109.1)
const SPRINGER = 'SYNTHETIC Faerie Springer';
const BEARS = 'Grizzly Bears';

describe('Faerie Springer: sacrifice it unless you return another creature you control', () => {
  const board = (withBears: boolean) => {
    const base = [SPRINGER]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(SPRINGER)
      .battlefield('Island', { count: 4 });
    return (withBears ? base.battlefield(BEARS) : base)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(SPRINGER))).toEqual([]);
  });

  test('with no other creature, nothing can be returned: the Springer is sacrificed, not offered itself', () => {
    const g = board(false);
    g.act(0).cast(SPRINGER, { pay: true });
    g.passAll();
    g.expect.zone(SPRINGER, 'graveyard', { seat: 0 });
  });

  test('returning the other creature keeps the Springer', () => {
    const g = board(true);
    g.act(0).cast(SPRINGER, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(SPRINGER, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the return sacrifices the Springer and keeps the other creature', () => {
    const g = board(true);
    g.act(0).cast(SPRINGER, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(SPRINGER, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});

// "Choose one — • Exile each creature with power greater than the number of cards in your hand. • Exile each creature with power less than the number of cards in your hand." (CR 208.1, 402.1, 608.2c)
const SWEEP = 'SYNTHETIC Hand Sweep';
const ANGEL = 'Serra Angel'; // 4/4
const SPIDER = 'Giant Spider'; // 2/4

describe('Hand Sweep: exile each creature with power compared to the cards in your hand', () => {
  // seat 0 casts the sweep with `extraCards` more cards in hand (so the hand after casting is `extraCards`), over Bears (2), Spider (2), Angel (4) on seat 1's side.
  const game = (extraCards: number, mode: 0 | 1) => {
    const g = [SWEEP]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(SWEEP, ...Array.from({ length: extraCards }, () => 'Plains'))
      .battlefield('Swamp', { count: 5 })
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL)
      .battlefield(SPIDER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SWEEP, { modes: [mode], pay: true });
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(SWEEP))).toEqual([]);
  });

  test('greater: with 3 cards left in hand, only the 4/4 is exiled (the hand is counted as it resolves, the sweep already left it)', () => {
    const g = game(3, 0);
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('less: with 3 cards left in hand, the 2-power creatures of both players are exiled and the 4/4 stays', () => {
    const g = game(3, 1);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(SPIDER, 'exile', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
  });

  test('a power equal to the hand size is neither greater nor less', () => {
    const g = game(2, 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    const h = game(2, 1);
    h.expect.zone(BEARS, 'battlefield', { seat: 0 });
    h.expect.zone(ANGEL, 'battlefield', { seat: 1 });
  });

  test('the filter is refused outside the each selector of an effect', () => {
    const def = syntheticCard(SWEEP);
    const bad = {
      ...def,
      faces: [
        {
          ...def.faces[0],
          spell: {
            targets: [
              {
                id: 't1',
                what: {
                  kind: 'object',
                  filter: {
                    zone: 'battlefield',
                    types: ['creature'],
                    powerComparedToHandSize: 'greater',
                  },
                },
              },
            ],
            effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
          },
        },
      ],
    };
    expect(validateCard(bad as unknown as typeof def).length).toBeGreaterThan(0);
  });
});

// "Choose two target creatures controlled by different players. Return those creatures to their owners' hands." (CR 115.1, 601.2c, 400.3)
const APART = 'SYNTHETIC Run Apart';

describe('Run Apart: two target creatures controlled by different players', () => {
  const game = (opts: { theirs: boolean }) => {
    const base = [APART]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(APART)
      .battlefield('Island', { count: 2 })
      .battlefield(BEARS)
      .battlefield(SPIDER);
    const seat1 = base.seat(1).library(...FILLER);
    return (opts.theirs ? seat1.battlefield(ANGEL) : seat1)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(APART))).toEqual([]);
  });

  test('one creature of each player returns to its owner’s hand', () => {
    const g = game({ theirs: true });
    g.act(0).cast(APART, {
      targets: [
        { name: BEARS, seat: 0 },
        { name: ANGEL, seat: 1 },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(ANGEL, 'hand', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('two creatures of the same player are not a legal choice', () => {
    const g = game({ theirs: true });
    g.act(0).cast(APART);
    const ids = (name: string) => g.find({ name, zone: 'battlefield', seat: 0 })[0]?.id;
    const bears = ids(BEARS);
    const spider = ids(SPIDER);
    if (bears === undefined || spider === undefined) throw new Error('missing creature');
    const r = g.act(0).try.action({
      kind: 'chooseTargets',
      targets: [
        { kind: 'object', id: bears, specId: 't1' },
        { kind: 'object', id: spider, specId: 't1' },
      ],
    });
    expect(r.ok).toBe(false);
  });

  test('with creatures of one player only, the spell cannot be cast', () => {
    const g = game({ theirs: false });
    expect(g.act(0).try.cast(APART).ok).toBe(false);
  });
});

// "Whenever a creature you control with flying attacks, you may have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn." (CR 611.2a, 613.1d, 613.1e, 613.4b, 105.3)
const CALLER = 'SYNTHETIC Dragon Caller';

describe('Dragon Caller: a creature with flying that attacks may become a red Dragon', () => {
  const attackWith = (name: string) => {
    const g = [CALLER, PIXIE]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .battlefield(CALLER)
      .battlefield(PIXIE)
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(name);
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(CALLER))).toEqual([]);
  });

  test('accepting: red is added to blue, Dragon to Faerie, and the base power and toughness are 4/4', () => {
    const g = attackWith(PIXIE);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.pt(PIXIE, 4, 4);
    g.expect.derived(PIXIE, { colors: ['U', 'R'], subtypes: ['Faerie', 'Dragon'] });
    g.expect.invariants();
  });

  test('declining leaves the creature as it was', () => {
    const g = attackWith(PIXIE);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.pt(PIXIE, 1, 1);
    g.expect.derived(PIXIE, { colors: ['U'], subtypes: ['Faerie'] });
  });

  test('a creature without flying that attacks does not trigger it', () => {
    const g = attackWith(BEARS);
    g.passAll();
    g.expect.pt(BEARS, 2, 2);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});

// "Whenever you cast a Faerie or Wizard permanent spell, copy it." (CR 110.4b, 601.2i, 707.10, 111.12: the copy of a permanent spell becomes a token)
const HALL = 'SYNTHETIC Echo Hall';

describe('Echo Hall: copy a Faerie or Wizard permanent spell you cast', () => {
  const game = () =>
    [HALL, PIXIE]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(PIXIE, BEARS)
      .battlefield(HALL)
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(HALL))).toEqual([]);
  });

  test('a Faerie creature spell is copied, and the copy enters as a token', () => {
    const g = game();
    g.act(0).cast(PIXIE, { pay: true });
    g.passAll();
    const pixies = g.find({ name: PIXIE, zone: 'battlefield', seat: 0 });
    expect(pixies).toHaveLength(2);
    expect(pixies.filter((p) => p.token !== null)).toHaveLength(1);
    g.expect.invariants();
  });

  test('a spell that is no Faerie or Wizard is not copied', () => {
    const g = game();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});

// "Put onto the battlefield under your control all creature cards in all graveyards that were put there from the battlefield this turn." (CR 404.1, 700.4, 110.2a)
const ENCORE = 'SYNTHETIC Grave Encore';
const MURDER = 'Murder'; // {1}{B}{B}

describe('Grave Encore: the creatures that died this turn come back under your control', () => {
  const game = () =>
    [ENCORE]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(ENCORE, MURDER)
      .battlefield('Swamp', { count: 8 })
      .battlefield(BEARS)
      .graveyard(SPIDER)
      .seat(1)
      .library(...FILLER)
      .battlefield(ANGEL)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(ENCORE))).toEqual([]);
  });

  test('a creature that died this turn returns under the caster’s control; one that was in the graveyard before does not', () => {
    const g = game();
    g.act(0).cast(MURDER, { targets: [{ name: ANGEL, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.act(0).cast(ENCORE, { pay: true });
    g.passAll();
    // The Angel is back, under the control of seat 0, though seat 1 owns it.
    const angel = g.find({ name: ANGEL, zone: 'battlefield' })[0];
    expect(angel?.controller).toBe(0);
    expect(angel?.owner).toBe(1);
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

// "... that player creates a 4/2 red Pirate creature token with "This token can't block." The token is goaded for the rest of the game." (CR 701.15a, 111.2, 611.2b)
const NUISANCE = 'SYNTHETIC Pirate Faerie';

describe('Pirate Faerie: the damaged player gets a goaded Pirate that can’t block', () => {
  const game = () => {
    const g = [NUISANCE]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .battlefield(NUISANCE)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NUISANCE);
    g.advanceTo('postcombatMain');
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(NUISANCE))).toEqual([]);
  });

  test('the token is the damaged player’s, goaded by the controller of the Faerie with no end', () => {
    const g = game();
    const pirates = g.find({ name: 'Pirate', zone: 'battlefield' });
    expect(pirates).toHaveLength(1);
    expect(pirates[0]?.controller).toBe(1);
    expect(getView(g.state, 1).battlefield.find((o) => o.name === 'Pirate')?.goadedBy).toEqual([0]);
    g.expect.derived(pirates[0]?.id ?? '', { types: ['creature'], subtypes: ['Pirate'] });
    g.expect.invariants();
  });
});

// "When this creature enters, you may pay {X}. When you do, you may cast target instant or sorcery card with mana value X from a graveyard without paying its mana cost. If that spell would
// be put into a graveyard, exile it instead." (CR 107.3f, 202.3, 603.12, 118.9, 614.1a)
const FORAGER = 'SYNTHETIC Echo Forager';
const BOLT = 'Lightning Bolt'; // mana value 1
const DIVINATION_CARD = 'Divination'; // mana value 3

describe('Echo Forager: pay X, then cast an instant or sorcery with mana value X from a graveyard', () => {
  const game = () =>
    [FORAGER]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(FORAGER)
      .graveyard(BOLT)
      .battlefield('Island', { count: 3 })
      .battlefield('Swamp', { count: 3 })
      .seat(1)
      .library(...FILLER)
      .graveyard(DIVINATION_CARD)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(FORAGER))).toEqual([]);
  });

  test('paying 1 targets the only card with mana value 1, cast for free and exiled afterwards', () => {
    const g = game();
    g.act(0).cast(FORAGER, { pay: true });
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    g.passAll();
    // the only legal target is chosen for me; the reflexive ability resolves and asks whether to cast it
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    // the Bolt was cast for free and, resolving, went to exile, not to the graveyard
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('paying 3 targets the only card with mana value 3, from the other player’s graveyard', () => {
    const g = game();
    g.act(0).cast(FORAGER, { pay: true });
    g.passAll();
    g.act(0).chooseX(3);
    g.act(0).payAuto();
    // the only legal target is chosen for me; the reflexive ability resolves and asks whether to cast it
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(DIVINATION_CARD, 'exile', { seat: 1 });
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('paying 2 finds no card with mana value 2: there is nothing to target', () => {
    const g = game();
    g.act(0).cast(FORAGER, { pay: true });
    g.passAll();
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
  });
});

// "{X}{U/B}: Choose a color. Target opponent exiles the top X cards of their library. For each card of the chosen color exiled this way, create a 1/1 blue and black Faerie Rogue creature
// token with flying." (CR 105.1, 107.3a, 107.4e, 608.2c, 608.2d, 701.13)
const COLOR_QUEEN = 'SYNTHETIC Color Queen';

describe('Color Queen: choose a color, then exile the top X cards and make a token for each of that color', () => {
  // Seat 1's library, top first: Grizzly Bears (green), Serra Angel (white), Giant Spider (green), Divination (blue).
  const game = () =>
    [COLOR_QUEEN]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .battlefield(COLOR_QUEEN)
      .battlefield('Island', { count: 5 })
      .seat(1)
      .library(BEARS, ANGEL, SPIDER, DIVINATION_CARD, ...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  const tokens = (g: ReturnType<typeof game>) =>
    g.find({ name: 'Faerie Rogue', zone: 'battlefield', seat: 0 });

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(COLOR_QUEEN))).toEqual([]);
  });

  test('the controller is asked for a color when the ability resolves, not when it is activated', () => {
    const g = game();
    g.act(0).activate(COLOR_QUEEN, { x: 3, targets: [{ player: 1 }], pay: true });
    g.expect.pending('priority', 0);
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected a color question');
    expect(d.purpose).toBe('resolvingColor');
    expect(d.options).toEqual(['W', 'U', 'B', 'R', 'G']);
  });

  test('green with X = 3 exiles Bears, Angel and Spider and makes two tokens', () => {
    const g = game();
    g.act(0).activate(COLOR_QUEEN, { x: 3, targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('G');
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(SPIDER, 'exile', { seat: 1 });
    expect(tokens(g)).toHaveLength(2);
    g.expect.invariants();
  });

  test('a color none of the exiled cards has makes no token; X = 4 reaches the blue card', () => {
    const none = game();
    none.act(0).activate(COLOR_QUEEN, { x: 3, targets: [{ player: 1 }], pay: true });
    none.passAll();
    none.act(0).chooseOption('R');
    none.passAll();
    expect(tokens(none)).toHaveLength(0);
    const blue = game();
    blue.act(0).activate(COLOR_QUEEN, { x: 4, targets: [{ player: 1 }], pay: true });
    blue.passAll();
    blue.act(0).chooseOption('U');
    blue.passAll();
    expect(tokens(blue)).toHaveLength(1);
  });

  test('the cards of the chosen color that were exiled are counted, not the ones already in exile', () => {
    const g = [COLOR_QUEEN]
      .reduce((b, n) => b.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .battlefield(COLOR_QUEEN)
      .battlefield('Island', { count: 5 })
      .seat(1)
      .library(ANGEL, ...FILLER)
      .exile(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(COLOR_QUEEN, { x: 1, targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('G');
    g.passAll();
    expect(g.find({ name: 'Faerie Rogue', zone: 'battlefield', seat: 0 })).toHaveLength(0);
  });
});

// "You may cast this spell as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs." (CR 601.3b, 601.2h, 118.8, 302.6, 307.1)
const SCOURING = 'SYNTHETIC Faerie Scouring';

describe('Faerie Scouring: flash by tapping three creatures with flying', () => {
  const game = (opts: { fliers: number; active: 0 | 1; theirCreature?: boolean }) => {
    let b = [SCOURING, PIXIE]
      .reduce((x, n) => x.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(SCOURING)
      .battlefield('Swamp', { count: 6 });
    if (opts.fliers > 0) b = b.battlefield(PIXIE, { count: opts.fliers });
    return b
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: opts.active })
      .build();
  };
  const pixies = (g: ReturnType<typeof game>) =>
    g.find({ name: PIXIE, zone: 'battlefield', seat: 0 });

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(SCOURING))).toEqual([]);
  });

  test('in my own main phase with an empty stack it is cast as a sorcery: nothing is tapped', () => {
    const g = game({ fliers: 3, active: 0 });
    g.act(0).cast(SCOURING, { pay: true });
    expect(pixies(g).every((p) => !p.tapped)).toBe(true);
    g.passAll();
    g.expect.zone(SCOURING, 'graveyard', { seat: 0 });
  });

  test('on the opponent’s turn it can be cast by tapping three untapped creatures with flying', () => {
    const g = game({ fliers: 3, active: 1 });
    g.act(1).pass();
    g.act(0).cast(SCOURING, { pay: true });
    expect(pixies(g).filter((p) => p.tapped)).toHaveLength(3);
  });

  test('with only two creatures with flying it cannot be cast at that time', () => {
    const g = game({ fliers: 2, active: 1 });
    g.act(1).pass();
    expect(g.act(0).try.cast(SCOURING).ok).toBe(false);
  });

  test('tapped creatures do not count: three fliers, one already tapped, cannot pay', () => {
    const g = [SCOURING, PIXIE]
      .reduce((x, n) => x.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(SCOURING)
      .battlefield('Swamp', { count: 6 })
      .battlefield(PIXIE, { count: 2 })
      .battlefield(PIXIE, { tapped: true })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    expect(g.act(0).try.cast(SCOURING).ok).toBe(false);
  });

  test('the spell then resolves as any spell does: all creatures, the tapped ones too, are destroyed', () => {
    const g = game({ fliers: 3, active: 1 });
    g.act(1).pass();
    g.act(0).cast(SCOURING, { pay: true });
    g.passAll();
    g.expect.zone(SCOURING, 'graveyard', { seat: 0 });
    expect(pixies(g)).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('Faerie Scouring with more creatures than it needs', () => {
  test('the caster chooses which of four creatures with flying are tapped', () => {
    const g = [SCOURING, PIXIE]
      .reduce((x, n) => x.define(syntheticCard(n)), scenario())
      .seat(0)
      .library(...FILLER)
      .hand(SCOURING)
      .battlefield('Swamp', { count: 6 })
      .battlefield(PIXIE, { count: 4 })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.act(0).cast(SCOURING);
    g.act(0).payAuto();
    // the question names the four as the ones that may be tapped, three of them to be chosen
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected the choice of permanents to tap');
    expect(d.purpose).toBe('tap');
    expect([d.min, d.max, d.legal.length]).toEqual([3, 3, 4]);
    const ids = g.find({ name: PIXIE, zone: 'battlefield', seat: 0 }).map((p) => p.id);
    g.act(0).choosePermanents(...ids.slice(0, 3));
    const after = g.find({ name: PIXIE, zone: 'battlefield', seat: 0 });
    expect(after.filter((p) => p.tapped).map((p) => p.id)).toEqual(ids.slice(0, 3));
    g.expect.invariants();
  });
});

describe('the cost of tapping in the spell’s own flash permission is validated', () => {
  const withStatic = (patch: Record<string, unknown>) => {
    const def = syntheticCard(SCOURING);
    const face = def.faces[0];
    if (face === undefined) throw new Error('no face');
    const [ability] = face.abilities;
    if (ability?.kind !== 'static') throw new Error('no static');
    return {
      ...def,
      faces: [{ ...face, abilities: [{ ...ability, static: { ...ability.static, ...patch } }] }],
    } as unknown as typeof def;
  };

  test('a number of creatures of at least 1 and a filter are required', () => {
    expect(validateCard(withStatic({}))).toEqual([]);
    expect(
      validateCard(withStatic({ instantSpeedTap: { filter: { types: ['creature'] }, count: 0 } }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withStatic({ instantSpeedTap: { filter: { types: ['creature'] }, count: 1.5 } }))
        .length,
    ).toBeGreaterThan(0);
  });

  test('it belongs to the permission of the spell itself, not to a permanent’s', () => {
    expect(
      validateCard(
        withStatic({
          spells: { types: ['artifact'] },
          instantSpeedTap: { filter: { types: ['creature'] }, count: 1 },
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
