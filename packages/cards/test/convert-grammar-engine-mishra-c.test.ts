// Mishra deck, group C: copies with exceptions (CR 707.9 copiable values with exceptions, CR 111.4 tokens).
//   Mirrorworks: "Whenever another nontoken artifact you control enters, you may pay {2}. If you do, create a token that's a copy of that artifact."
//   Mishra, Eminent One: "..., create a token that's a copy of target noncreature artifact you control, except its name is ~'s Warform and it's a 4/4 Construct artifact creature in addition to
//   its other types. It gains haste until end of turn. Sacrifice it at the beginning of the next end step."
//   Machine God's Effigy: "You may have ~ enter as a copy of any creature on the battlefield, except it's an artifact and it has \"{T}: Add {U}.\""
// The card names are real; the mana costs, type lines of the Effigy and numbers of the cards here are SYNTHETIC (the three cards are not in the golden corpus yet), only the Oracle text is the
// card's. The text is read by the grammar alone and played through the engine.
// Pins: CR 707.9a (the name the exception gives is a copiable value), CR 707.9b (the types and abilities the exception gives are part of the copiable values), CR 707.9d (the power and toughness
// the exception gives replace a defined one), CR 111.4 (a token), CR 614.12 (enters as a copy).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const MIRRORWORKS = parsed(
  'Mirrorworks',
  'Artifact',
  'Whenever another nontoken artifact you control enters, you may pay {2}. If you do, create a token that’s a copy of that artifact.',
  { manaCost: '{3}' },
);
const MISHRA = parsed(
  'Mishra, Eminent One',
  'Legendary Artifact Creature — Human Artificer',
  'At the beginning of combat on your turn, create a token that’s a copy of target noncreature artifact you control, except its name is ~’s Warform and it’s a 4/4 Construct artifact creature in addition to its other types. It gains haste until end of turn. Sacrifice it at the beginning of the next end step.',
  { manaCost: '{2}{U}{B}', power: '2', toughness: '2' },
);
const EFFIGY = parsed(
  "Machine God's Effigy",
  'Creature — Shapeshifter',
  'You may have ~ enter as a copy of any creature on the battlefield, except it’s an artifact and it has "{T}: Add {U}."',
  { manaCost: '{3}', power: '0', toughness: '0' },
);
// A noncreature artifact with an ability of its own, and a vanilla creature to copy.
const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const BEARS = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 14 }, () => 'Island');

function table(seats: 2 | 3 | 4): ReturnType<typeof scenario> {
  const b = scenario({ seats })
    .define(MIRRORWORKS)
    .define(MISHRA)
    .define(EFFIGY)
    .define(TRINKET)
    .define(BEARS);
  for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
  return b;
}

describe('Mishra, Eminent One', () => {
  function game(seats: 2 | 3 | 4): ScenarioGame {
    const b = table(seats);
    b.seat(0).battlefield(MISHRA.name, TRINKET.name);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering sets the name and adds Construct and the types in the copiable values', () => {
    const trigger = MISHRA.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    const text = JSON.stringify(trigger);
    expect(text).toContain('"setName":"Mishra\'s Warform"');
    expect(text).toContain('"addTypes":["artifact","creature"]');
    expect(text).toContain('"addSubtypes":["Construct"]');
    expect(text).toContain('"setPt":{"power":4,"toughness":4}');
  });

  test.each([2, 3, 4] as const)(
    'at the beginning of combat the copy is a 4/4 Mishra’s Warform with haste, sacrificed at the end step (%i seats)',
    (seats) => {
      const g = game(seats);
      g.advanceTo('beginningOfCombat');
      // The one noncreature artifact is the only legal target, so the trigger needs no choice.
      g.passAll();
      const token = g.id({ name: "Mishra's Warform", zone: 'battlefield' });
      expect(g.state.objects[token]?.token).not.toBeNull();
      g.expect.derived(token, {
        types: ['artifact', 'creature'],
        subtypes: ['Construct'],
        supertypes: [],
        keywords: ['haste'],
      });
      g.expect.pt(token, 4, 4);
      // The copy keeps the ability of the artifact it copies (CR 707.2): it makes mana, and haste lets it do so at once.
      g.act(0).tapForMana(token);
      g.expect.pool(0, { C: 1 });
      g.advanceTo('end');
      g.passAll();
      expect(g.find({ name: "Mishra's Warform", zone: 'battlefield' })).toHaveLength(0);
      // The artifact that was copied is still there.
      expect(g.find({ name: TRINKET.name, zone: 'battlefield' })).toHaveLength(1);
    },
  );

  test('a creature artifact is not a target: Mishra himself cannot be copied', () => {
    const b = table(2);
    b.seat(0).battlefield(MISHRA.name);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    expect(g.find({ name: "Mishra's Warform", zone: 'battlefield' })).toHaveLength(0);
  });
});

describe('Mirrorworks', () => {
  function game(seats: 2 | 3 | 4): ScenarioGame {
    const b = table(seats);
    b.seat(0)
      .battlefield(MIRRORWORKS.name)
      .battlefield('Island', { count: 3 })
      .battlefield('Forest', { count: 2 })
      .hand(TRINKET.name, BEARS.name);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test.each([2, 3, 4] as const)(
    'another nontoken artifact entering: paying {2} makes a token copy of it (%i seats)',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(TRINKET.name, { pay: true });
      g.passAll();
      g.act(0).accept();
      g.act(0).payAuto();
      g.passAll();
      const copies = g.find({ name: TRINKET.name, zone: 'battlefield' });
      expect(copies).toHaveLength(2);
      expect(copies.filter((o) => o.token !== null)).toHaveLength(1);
      // The token is no nontoken artifact: nothing else was asked (CR 111.4).
      expect(g.state.pending?.kind).toBe('priority');
    },
  );

  test('a token artifact does not trigger it again, and a creature that is no artifact does not trigger it', () => {
    const g = game(2);
    g.act(0).cast(BEARS.name, { pay: true });
    g.passAll();
    expect(g.find({ name: BEARS.name, zone: 'battlefield' })).toHaveLength(1);
    expect(g.state.pending?.kind).toBe('priority');
  });
});

describe("Machine God's Effigy", () => {
  function game(seats: 2 | 3 | 4): ScenarioGame {
    const b = table(seats);
    b.seat(0).hand(EFFIGY.name).battlefield('Island', { count: 3 });
    b.seat(1).battlefield(BEARS.name, { label: 'bear' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering is an entersAsCopy of any creature with the artifact type and a mana ability', () => {
    const replacement = EFFIGY.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'] },
        optional: true,
        duration: 'permanent',
        addTypes: ['artifact'],
        addActivated: [{ kind: 'mana' }],
      },
    });
  });

  test.each([2, 3, 4] as const)(
    'it enters as an artifact copy of the creature, with the mana ability (%i seats)',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(EFFIGY.name, { pay: true });
      g.passAll();
      g.act(0).choosePermanents('bear');
      const copy = g.id({ name: BEARS.name, zone: 'battlefield', seat: 0 });
      g.expect.derived(copy, { types: ['artifact', 'creature'], subtypes: ['Bear'] });
      g.expect.pt(copy, 2, 2);
    },
  );

  test('declining the copy leaves a 0/0 that dies', () => {
    const g = game(2);
    g.act(0).cast(EFFIGY.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    expect(g.find({ name: EFFIGY.name, zone: 'battlefield' })).toHaveLength(0);
  });

  test('the mana ability is part of the copiable values: it taps for {U} once it is no longer summoning sick', () => {
    const g = game(2);
    g.act(0).cast(EFFIGY.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('bear');
    const copy = g.id({ name: BEARS.name, zone: 'battlefield', seat: 0 });
    // A creature cannot use a {T} ability the turn it came under its controller's control (CR 302.6).
    expect(g.act(0).try.tapForMana(copy).ok).toBe(false);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).tapForMana(copy);
    g.expect.pool(0, { U: 1 });
  });
});
