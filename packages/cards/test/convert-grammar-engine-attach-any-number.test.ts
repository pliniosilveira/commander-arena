// Heavenly Blademaster, Bruna, Light of Alabaster and Estrid, the Masked (deck support, issue 206): "attach any number of Auras and Equipment you control to it", "attach to it any number of
// Auras on the battlefield" with "put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand", and "create a white Aura
// enchantment token named Mask attached to another target permanent. The token has enchant permanent and umbra armor." with "do the same for Aura cards". Imported through the grammar
// (never a fixture), defined in an engine scenario and played through applyAction. Names start with "SYNTHETIC"; the wording is that of the real cards, from the golden corpus.
// Rules pinned: CR 701.3 and 701.3b (attaching; what cannot be attached is not), CR 608.2d (the controller chooses as the effect resolves), CR 303.4f and 303.4g (an Aura put onto the
// battlefield attached to a permanent it could not enchant stays where it is), CR 702.89a (umbra armor), CR 303.4a (enchant permanent).
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BLADEMASTER = parsed(
  'SYNTHETIC Parsed Blademaster',
  'Creature — Angel',
  'Flying, double strike\nWhen ~ enters, you may attach any number of Auras and Equipment you control to it.\nOther creatures you control get +1/+1 for each Aura and Equipment attached to ~.',
  { manaCost: '{5}{W}', colors: ['W'], power: '3', toughness: '6' },
);
const BRUNA = parsed(
  'SYNTHETIC Parsed Bruna',
  'Legendary Creature — Angel',
  'Flying, vigilance\nWhenever ~ attacks or blocks, you may attach to it any number of Auras on the battlefield and you may put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand.',
  { manaCost: '{3}{W}{W}{U}', colors: ['W', 'U'], power: '5', toughness: '5' },
);
const ESTRID = parsed(
  'SYNTHETIC Parsed Estrid',
  'Legendary Planeswalker — Estrid',
  '+2: Untap each enchanted permanent you control.\n−1: Create a white Aura enchantment token named Mask attached to another target permanent. The token has enchant permanent and umbra armor.\n−7: Mill seven cards. Return all non-Aura enchantment cards from your graveyard to the battlefield, then do the same for Aura cards.\n~ can be your commander.',
  { manaCost: '{1}{G}{W}{U}', colors: ['G', 'W', 'U'], loyalty: '3' },
);
const GLOW = parsed(
  'SYNTHETIC Parsed Glow',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +1/+1.',
  { manaCost: '{W}', colors: ['W'] },
);
const WARD = parsed(
  'SYNTHETIC Parsed Ward',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +0/+1.',
  { manaCost: '{W}', colors: ['W'] },
);
const BLIGHT = parsed(
  'SYNTHETIC Parsed Blight',
  'Enchantment — Aura',
  'Enchant land\nEnchanted land has "{T}: Add {C}."',
  { manaCost: '{G}', colors: ['G'] },
);
const BLADE = parsed(
  'SYNTHETIC Parsed Blade',
  'Artifact — Equipment',
  'Equipped creature gets +1/+0.\nEquip {1}',
  { manaCost: '{1}' },
);
const SPIRIT = parsed('SYNTHETIC Parsed Spirit', 'Enchantment Creature — Spirit', 'Vigilance', {
  manaCost: '{1}{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});
const SHRINE = parsed(
  'SYNTHETIC Parsed Shrine',
  'Enchantment',
  'Creatures you control get +0/+1.',
  {
    manaCost: '{2}{W}',
    colors: ['W'],
  },
);

const abilitiesOf = (card: CardDefinition, kind: string) =>
  (card.faces[0]?.abilities ?? []).filter((a) => a.kind === kind);

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const defineAll = (b: ReturnType<typeof scenario>, ...defs: CardDefinition[]) =>
  defs.reduce((acc, def) => acc.define(def), b);

describe('the real cards are supported through the grammar alone (their Oracle text from the golden corpus)', () => {
  test.each([
    [
      'Heavenly Blademaster',
      'Creature — Angel',
      'Flying, double strike\nWhen this creature enters, you may attach any number of Auras and Equipment you control to it.\nOther creatures you control get +1/+1 for each Aura and Equipment attached to this creature.',
      { manaCost: '{5}{W}', colors: ['W'], power: '3', toughness: '6' },
    ],
    [
      'Bruna, Light of Alabaster',
      'Legendary Creature — Angel',
      'Flying, vigilance\nWhenever Bruna attacks or blocks, you may attach to it any number of Auras on the battlefield and you may put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand.',
      { manaCost: '{3}{W}{W}{U}', colors: ['W', 'U'], power: '5', toughness: '5' },
    ],
    [
      'Estrid, the Masked',
      'Legendary Planeswalker — Estrid',
      '+2: Untap each enchanted permanent you control.\n−1: Create a white Aura enchantment token named Mask attached to another target permanent. The token has enchant permanent and umbra armor.\n−7: Mill seven cards. Return all non-Aura enchantment cards from your graveyard to the battlefield, then do the same for Aura cards.\nEstrid, the Masked can be your commander.',
      { manaCost: '{1}{G}{W}{U}', colors: ['G', 'W', 'U'], loyalty: '3' },
    ],
  ] as const)('%s', (name, typeLine, text, extra) => {
    const card = parsed(name, typeLine, text, extra);
    expect(card.name).toBe(name);
  });

  test('Estrid can be your commander, as the line says', () => {
    expect(
      ESTRID.faces[0]?.abilities.some(
        (a) => a.kind === 'keyword' && a.keyword.kind === 'canBeCommander',
      ),
    ).toBe(true);
  });
});

describe('the grammar reads the lines', () => {
  test('Heavenly Blademaster: the attach is a choice of none to all, on the permanent with the ability', () => {
    expect(abilitiesOf(BLADEMASTER, 'triggered')[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'attachChosen',
        filter: { controller: 'you', anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }] },
        to: { kind: 'this' },
      },
    });
  });

  test('Bruna: two offers, the attach of Auras on the battlefield and the put from hand and graveyard', () => {
    expect(abilitiesOf(BRUNA, 'triggered')[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'attachChosen', filter: { subtypes: ['Aura'] }, to: { kind: 'this' } },
          {
            kind: 'moveToZone',
            objects: { kind: 'choose', alsoGraveyard: true, anyNumber: true },
            attachTo: { kind: 'this' },
          },
        ],
      },
    });
  });

  test('Estrid: the do-the-same return is the same move for the Aura cards', () => {
    expect(abilitiesOf(ESTRID, 'activated')[2]).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill' },
          {
            kind: 'moveToZone',
            objects: { kind: 'each', filter: { zone: 'graveyard', notSubtypes: ['Aura'] } },
            to: 'battlefield',
          },
          {
            kind: 'moveToZone',
            objects: { kind: 'each', filter: { zone: 'graveyard', subtypes: ['Aura'] } },
            to: 'battlefield',
          },
        ],
      },
    });
  });
});

describe('Heavenly Blademaster: attach any number of your Auras and Equipment to it', () => {
  const board = () =>
    defineAll(scenario({ seats: 3 }), BLADEMASTER, GLOW, BLIGHT, BLADE)
      .seat(0)
      .library(...LIBRARY)
      .hand(BLADEMASTER.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield(GLOW.name, { label: 'myglow', attachedTo: 'bears' })
      .battlefield(BLADE.name)
      .battlefield('Forest', { label: 'myforest' })
      .battlefield(BLIGHT.name, { label: 'myblight', attachedTo: 'myforest' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'theirbears' })
      .battlefield(GLOW.name, { label: 'theirglow', attachedTo: 'theirbears' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const enter = (g: ReturnType<typeof board>) => {
    g.act(0).cast(BLADEMASTER.name, { pay: true });
    g.passAll();
  };

  test('only what the controller controls and what could be attached is offered; the ones chosen move', () => {
    const g = board();
    enter(g);
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.purpose).toBe('attach');
    // The Aura of another player, and the Aura that enchants a land, are not offered (CR 701.3b, 303.4a).
    expect([...d.legal].sort()).toEqual([g.id('myglow'), g.id(BLADE.name)].sort());
    g.act(0).choosePermanents('myglow', BLADE.name);
    g.expect.attached('myglow', BLADEMASTER.name);
    g.expect.attached(BLADE.name, BLADEMASTER.name);
    // The other creatures get +1/+1 for each of the two attached to it: Grizzly Bears (2/2) now has no Aura and is 4/4.
    g.expect.pt('bears', 4, 4);
    g.expect.attached('theirglow', 'theirbears');
    g.expect.invariants();
  });

  test('none is a legal answer and leaves everything where it was', () => {
    const g = board();
    enter(g);
    g.act(0).choosePermanents();
    g.expect.attached('myglow', 'bears');
    g.expect.attached(BLADE.name, null);
    g.expect.invariants();
  });
});

describe('Bruna, Light of Alabaster: attach Auras and put Aura cards onto the battlefield attached to it', () => {
  const board = () =>
    defineAll(scenario({ seats: 3 }), BRUNA, GLOW, WARD, BLIGHT)
      .seat(0)
      .library(...LIBRARY)
      .hand(GLOW.name, BLIGHT.name)
      .graveyard(WARD.name)
      .battlefield(BRUNA.name)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield(GLOW.name, { label: 'myglow', attachedTo: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'theirbears' })
      .battlefield(GLOW.name, { label: 'theirglow', attachedTo: 'theirbears' })
      .seat(2)
      .library(...LIBRARY)
      .at('beginningOfCombat', { active: 0 })
      .build();

  test('attacking moves the Auras chosen, from any controller, then puts the Aura cards chosen from hand and graveyard', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BRUNA.name, { player: 1 });
    g.passAll();
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(0).choosePermanents('theirglow');
    g.expect.attached('theirglow', BRUNA.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    // The Aura that enchants a land could not enchant Bruna, so it is not offered (CR 303.4g); the one in the graveyard and the one in the hand are.
    expect([...d.legal].sort()).toEqual(
      [g.id({ name: GLOW.name, seat: 0, zone: 'hand' }), g.id(WARD.name)].sort(),
    );
    g.choose({ kind: 'chooseCards', objects: [...d.legal] });
    expect(
      Object.values(g.state.objects).filter(
        (o) => o.zone === 'battlefield' && o.attachedTo === g.id(BRUNA.name),
      ),
    ).toHaveLength(3);
    g.expect.zone(BLIGHT.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Estrid, the Masked: the Mask token and the −7', () => {
  const board = (loyalty = 3) =>
    defineAll(scenario({ seats: 3 }), ESTRID, GLOW, SPIRIT, SHRINE)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(SHRINE.name, GLOW.name, SPIRIT.name)
      .battlefield(ESTRID.name, { counters: { loyalty } })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Forest', { label: 'forest' })
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('−1: a white Aura token named Mask enters attached to another target permanent, with enchant permanent and umbra armor', () => {
    const g = board();
    g.act(0).activate(ESTRID.name, { ability: 1, targets: ['forest'] });
    g.passAll();
    const mask = Object.values(g.state.objects).find(
      (o) => o.token?.characteristics.name === 'Mask',
    );
    expect(mask).toBeDefined();
    if (mask === undefined) return;
    expect(mask.attachedTo).toBe(g.id('forest'));
    // A land is a permanent: it can be enchanted by an Aura that enchants a permanent (CR 303.4a).
    expect(mask.token?.characteristics.colors).toEqual(['W']);
    expect(mask.token?.characteristics.subtypes).toEqual(['Aura']);
  });

  test('−1: Estrid herself is not a target ("another")', () => {
    const g = board();
    const actions = g.legalActions(0).filter((a) => a.kind === 'activate');
    expect(actions.length).toBeGreaterThan(0);
    expect(() => g.act(0).activate(ESTRID.name, { ability: 1, targets: [ESTRID.name] })).toThrow();
  });

  test('umbra armor: lethal damage does not destroy the enchanted permanent, it destroys the Mask instead (CR 702.89a)', () => {
    const g = board();
    g.act(0).activate(ESTRID.name, { ability: 1, targets: ['bears'] });
    g.passAll();
    const mask = Object.values(g.state.objects).find(
      (o) => o.token?.characteristics.name === 'Mask',
    );
    expect(mask?.attachedTo).toBe(g.id('bears'));
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    expect(
      Object.values(g.state.objects).some(
        (o) => o.zone === 'battlefield' && o.token?.characteristics.name === 'Mask',
      ),
    ).toBe(false);
    g.expect.invariants();
  });

  test('−7: mills seven, returns the non-Aura enchantments, then the Auras, which may enchant what just came back', () => {
    const g = board(7);
    g.act(0).activate(ESTRID.name, { ability: 2 });
    g.passAll();
    // The non-Aura enchantment cards are back (the Spirit is an enchantment creature); then the Aura enters and its controller chooses what it enchants.
    g.expect.zone(SHRINE.name, 'battlefield', { seat: 0 });
    g.expect.zone(SPIRIT.name, 'battlefield', { seat: 0 });
    // The Aura card enters, and its controller chooses what it enchants: the enchantment creature that came back before it is one of the permanents it may enchant.
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.legal).toContain(g.id(SPIRIT.name));
    g.act(0).choosePermanents(SPIRIT.name);
    g.expect.attached(GLOW.name, SPIRIT.name);
    g.expect.zone(SHRINE.name, 'battlefield', { seat: 0 });
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'library' && o.owner === 0),
    ).toHaveLength(5);
    g.expect.invariants();
  });
});
