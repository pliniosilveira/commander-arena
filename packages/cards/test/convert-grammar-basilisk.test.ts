// "Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat." (Gorgon Recluse, Thicket Basilisk and the cards like them; CR 509.3b, 509.3d,
// 603.2c, 603.7, 603.7c, 701.8, 511.1): the or-trigger (one engine ability for each event), "~ becomes blocked by a creature", and the delayed `destroy` of "that creature" at end of combat.
// The real card of the golden corpus is read through the grammar only (no override) and played in an engine scenario on three seats; the other lines are SYNTHETIC cards.
// The CR text file was not in the worktree, so no rule was looked up.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, read, withoutFeature } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Gorgon Recluse');
if (golden === undefined) throw new Error('Gorgon Recluse is not in the golden corpus');
const GORGON = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);

const NONBLACK = { types: ['creature'], notColors: ['B'] };
const DESTROY_LATER = {
  kind: 'delayedTrigger',
  at: { step: 'combatEnd', whose: 'each' },
  effect: { kind: 'destroy', objects: { kind: 'triggerSources' } },
};

describe('the card reads', () => {
  test('Gorgon Recluse: supported, nothing left unparsed, validateCard is clean', () => {
    expect(GORGON.support.status).toBe('supported');
    expect(GORGON.support.unparsed).toEqual([]);
    expect(validateCard(GORGON.definition)).toEqual([]);
  });

  test('one ability for each event: blocked by a nonblack creature, and blocks a nonblack creature', () => {
    const triggered = (GORGON.definition.faces[0]?.abilities ?? []).filter(
      (a) => a.kind === 'triggered',
    );
    expect(triggered).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'becomesBlockedBy', what: { kind: 'this' }, by: NONBLACK },
        effect: DESTROY_LATER,
      },
      {
        kind: 'triggered',
        trigger: {
          kind: 'blocks',
          what: { kind: 'this' },
          blocksCreature: true,
          blockedFilter: NONBLACK,
        },
        effect: DESTROY_LATER,
      },
    ]);
  });

  test('other wordings of the same family', () => {
    const one = (text: string) =>
      (
        parsed('SYNTHETIC Basilisk Reader', 'Creature — Basilisk', text, {
          manaCost: '{2}{G}',
          power: '2',
          toughness: '3',
          colors: ['G'],
        }).faces[0]?.abilities ?? []
      ).filter((a) => a.kind === 'triggered');
    // "becomes blocked by" alone is the blocker's event only
    expect(
      one('Whenever ~ becomes blocked by a creature, destroy that creature at end of combat.'),
    ).toMatchObject([{ trigger: { kind: 'becomesBlockedBy', by: { types: ['creature'] } } }]);
    expect(one('Whenever ~ becomes blocked by a creature with flying, draw a card.')).toMatchObject(
      [
        {
          trigger: { kind: 'becomesBlockedBy', by: { types: ['creature'], keywords: ['flying'] } },
        },
      ],
    );
    // a blocker of a plain kind, whichever the filter ("a green creature")
    expect(
      one(
        'Whenever ~ blocks or becomes blocked by a green creature, destroy that creature at the end of combat.',
      ),
    ).toHaveLength(2);
    // the creature a creature that blocks ~ is ("a creature blocks ~"), the engine's own ability of Extraction Integrant, with the delayed destroy
    expect(
      one('Whenever a creature blocks ~, destroy that creature at end of combat.'),
    ).toMatchObject([
      { trigger: { kind: 'becomesBlockedBy', what: { kind: 'this' } }, effect: DESTROY_LATER },
    ]);
    // Issue 1126 (CR 509.3b): "that creature" of "~ blocks a creature" is the creature blocked (`triggerSources`), never `~` that the binding pass finds first
    expect(
      one('Whenever ~ blocks a creature, destroy that creature at end of combat.'),
    ).toMatchObject([{ trigger: { kind: 'blocks', blocksCreature: true }, effect: DESTROY_LATER }]);
    expect(one('Whenever ~ blocks a creature, destroy that creature.')).toMatchObject([
      {
        trigger: { kind: 'blocks', blocksCreature: true },
        effect: { kind: 'destroy', objects: { kind: 'triggerSources' } },
      },
    ]);
    // the object the event is about
    expect(
      one('Whenever a creature an opponent controls attacks, destroy it at end of combat.'),
    ).toMatchObject([
      {
        trigger: { kind: 'attacks' },
        effect: {
          kind: 'delayedTrigger',
          effect: { kind: 'destroy', objects: { kind: 'triggerSubject' } },
        },
      },
    ]);
  });

  test.each([
    // not an object the trigger names
    'Whenever ~ becomes blocked by a creature, destroy target creature at end of combat.',
    'Whenever ~ attacks, destroy ~ at end of combat.',
    // a different time or a second instruction
    'Whenever ~ becomes blocked by a creature, destroy that creature at the beginning of the next end step.',
    'Whenever ~ becomes blocked by a creature, destroy that creature at end of combat and draw a card.',
    // the other wordings of the trigger
    'Whenever ~ blocks or becomes blocked by another creature, destroy that creature at end of combat.',
    'Whenever ~ blocks or becomes blocked, destroy that creature at end of combat.',
  ])('%s stays unread', (text) => {
    dropped(text, 'creature');
  });

  test('a delayed destroy the engine does not list is dropped, not half read', () => {
    withoutFeature(
      'ability:delayedDestroy',
      'Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat.',
    );
    // the plain trigger still reads without it
    expect(
      read('Whenever ~ blocks or becomes blocked by a nonblack creature, draw a card.', 'creature')
        .unparsed,
    ).toEqual([]);
  });
});

const BEAR = parsed('SYNTHETIC Basilisk Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const IMP = parsed('SYNTHETIC Basilisk Imp', 'Creature — Imp', '', {
  manaCost: '{1}{B}',
  power: '2',
  toughness: '5',
  colors: ['B'],
});
const BRUTE = parsed('SYNTHETIC Basilisk Brute', 'Creature — Giant', 'First strike', {
  manaCost: '{3}{R}',
  power: '5',
  toughness: '5',
  colors: ['R'],
});
const GORGON_NAME = golden.name;
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

function table(
  setup: (b: ReturnType<typeof scenario>) => void,
  seats: 2 | 3 = 3,
  extra: readonly CardDefinition[] = [],
) {
  const b = scenario({ seats }).define(GORGON.definition);
  for (const card of [BEAR, IMP, BRUTE, ...extra]) b.define(card);
  setup(b);
  return b.at('precombatMain', { active: 0 }).build();
}
const gorgonOf = (seat: 1 | 2) => ({ name: GORGON_NAME, zone: 'battlefield' as const, seat });

describe('Gorgon Recluse in a game of three seats (CR 509.3b, 509.3d, 603.7, 511.1)', () => {
  test('when it blocks a nonblack creature that creature is destroyed at end of combat, and the other seats are left alone', () => {
    const g = table((b) => {
      b.seat(0)
        .battlefield(BEAR.name, BRUTE.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
      b.seat(2)
        .battlefield(BEAR.name)
        .library(...FILLER);
    });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: BEAR.name, seat: 0 }, target: { player: 1 } },
      { attacker: BRUTE.name, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: GORGON_NAME, attacker: { name: BEAR.name, seat: 0 } }]);
    g.act(2).declareBlockers([]);
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(BRUTE.name, 'battlefield', { seat: 0 });
    g.expect.zone(BEAR.name, 'battlefield', { seat: 2 });
    g.expect.zone(GORGON_NAME, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('when it is blocked by a nonblack creature the blocker is destroyed at end of combat; a black blocker is not', () => {
    const g = table((b) => {
      b.seat(0)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
      b.seat(1)
        .battlefield(BEAR.name)
        .library(...FILLER);
      b.seat(2)
        .battlefield(IMP.name)
        .library(...FILLER);
    });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: GORGON_NAME, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: BEAR.name, attacker: GORGON_NAME }]);
    g.passAll();
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1 });
    g.expect.zone(IMP.name, 'battlefield', { seat: 2 });

    const black = table((b) => {
      b.seat(0)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
      b.seat(1)
        .battlefield(IMP.name)
        .library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    black.advanceTo('declareAttackers');
    black.act(0).declareAttackers([{ attacker: GORGON_NAME, target: { player: 1 } }]);
    black.advanceTo('declareBlockers');
    black.act(1).declareBlockers([{ blocker: IMP.name, attacker: GORGON_NAME }]);
    black.passAll();
    expect(black.state.delayedTriggers).toEqual([]);
    black.advanceTo('endOfCombat');
    black.passAll();
    black.expect.zone(IMP.name, 'battlefield', { seat: 1 });
  });

  test('a black creature it blocks makes no delayed ability', () => {
    const g = table((b) => {
      b.seat(0)
        .battlefield(IMP.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: IMP.name, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: GORGON_NAME, attacker: IMP.name }]);
    g.passAll();
    expect(g.state.delayedTriggers).toEqual([]);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(IMP.name, 'battlefield', { seat: 0 });
  });

  test('the creature is destroyed even though the Gorgon died first (first strike, CR 603.7e)', () => {
    const g = table((b) => {
      b.seat(0)
        .battlefield(BRUTE.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BRUTE.name, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: GORGON_NAME, attacker: BRUTE.name }]);
    g.passAll();
    g.advanceTo('firstStrikeDamage');
    g.expect.zone(GORGON_NAME, 'graveyard', { seat: 1 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BRUTE.name, 'graveyard', { seat: 0 });
  });

  test('two Gorgons of two seats block two attackers: each destroys the one it blocked', () => {
    const g = table((b) => {
      b.seat(0)
        .battlefield(BEAR.name, BRUTE.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
      b.seat(2)
        .battlefield(GORGON_NAME)
        .library(...FILLER);
    });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: BEAR.name, target: { player: 1 } },
      { attacker: BRUTE.name, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: gorgonOf(1), attacker: BEAR.name }]);
    g.act(2).declareBlockers([{ blocker: gorgonOf(2), attacker: BRUTE.name }]);
    g.passAll();
    expect(g.state.delayedTriggers.map((d) => d.controller).sort()).toEqual([1, 2]);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(BRUTE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
