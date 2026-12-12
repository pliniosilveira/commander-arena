// Science! (Fallout) deck, energy group A: Brotherhood Scribe, Synth Eradicator, Behemoth of Vault 0, The Motherlode, Excavator, Assaultron Dominator, T-45 Power Armor and
// Vault 112: Sadistic Simulation, read from their real Oracle text and played through applyAction (three seats or more wherever an opponent is chosen).
// - "Whenever you get one or more {E} during your turn, ..." (CR 107.14, 603.2): one trigger for each getting, only on the controller's turn.
// - "pay an amount of {E} equal to target nonland permanent's mana value. When you do, destroy that permanent." (CR 118.1, 603.12, 608.2b).
// - "You may get {E}{E}. If you don't, you may play that card this turn." (CR 608.2c, 305.1, 601.2).
// - "Put your choice of a +1/+1, first strike, or trample counter" (CR 122.6, 608.2d).
// - "Pay any amount of {E}. If you paid one or more {E} this way, shuffle ..., then exile that many cards ... You may play one of those cards without paying its mana cost."
//   (CR 107.14, 701.13, 608.2g, 118.9).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const SCRIBE = real('Brotherhood Scribe');
const SYNTH = real('Synth Eradicator');
const BEHEMOTH = real('Behemoth of Vault 0');
const MOTHERLODE = real('The Motherlode, Excavator');
const DOMINATOR = real('Assaultron Dominator');
const ARMOR = real('T-45 Power Armor');
const VAULT = real('Vault 112: Sadistic Simulation');

// SYNTHETIC: a way to get energy on demand, in either player's turn.
const BATTERY = parsed('SYNTHETIC Battery', 'Artifact', '{T}: You get {E}.', {
  manaCost: '',
  colors: [],
});

describe('the real cards import as supported, with these nodes', () => {
  test('Brotherhood Scribe: an energy-gained trigger of your own turn', () => {
    const ability = SCRIBE.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(ability).toMatchObject({
      trigger: { kind: 'energyGained', who: 'you', duringTurn: 'you' },
    });
  });
});

describe('Brotherhood Scribe, played (three seats)', () => {
  const table = (active: 0 | 1, priority: 0 | 1 = active) =>
    scenario({ seats: 3 })
      .define(SCRIBE)
      .define(BATTERY)
      .seat(0)
      .library('Island', { count: 6 })
      .battlefield(SCRIBE.name, BATTERY.name)
      .seat(1)
      .library('Island', { count: 6 })
      .battlefield(BATTERY.name)
      .seat(2)
      .library('Island', { count: 6 })
      .at('precombatMain', { active, priority })
      .build();

  test('getting energy on your own turn pumps your creatures until end of turn', () => {
    const g = table(0);
    g.act(0).activate(BATTERY.name);
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.pt(SCRIBE.name, 2, 4);
    g.advanceTo('end');
    g.passAll();
    g.expect.pt(SCRIBE.name, 1, 3);
  });

  test('getting energy on an opponent’s turn does nothing', () => {
    const g = table(1, 0);
    g.act(0).activate(BATTERY.name);
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.pt(SCRIBE.name, 1, 3);
  });

  test('an opponent getting energy on your turn does nothing', () => {
    const g = table(0, 1);
    g.act(1).activate(BATTERY.name);
    g.passAll();
    g.expect.energy(1, 1);
    g.expect.pt(SCRIBE.name, 1, 3);
  });
});

describe('near misses are not read', () => {
  test('other energy triggers', () => {
    const lines = [
      'Whenever you get one or more {E} during your opponent’s turn, creatures you control get +1/+1 until end of turn.',
      'Whenever you get two or more {E} during your turn, creatures you control get +1/+1 until end of turn.',
      'Whenever you get {E} during your turn, creatures you control get +1/+1 until end of turn.',
    ];
    for (const text of lines) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});

describe('Synth Eradicator, played (three seats)', () => {
  const attack = () => {
    const g = scenario({ seats: 3 })
      .define(SYNTH)
      .seat(0)
      .library('Forest', 'Island', 'Island', 'Island')
      .battlefield(SYNTH.name)
      .seat(1)
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(SYNTH.name, { player: 2 });
    return g;
  };

  test('taking the energy: two energy counters, and the exiled card cannot be played', () => {
    const g = attack();
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { playLand: 'Forest' });
    g.expect.invariants();
  });

  test('declining the energy: no energy, and the exiled card may be played this turn', () => {
    const g = attack();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.energy(0, 0);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.advanceTo('postcombatMain');
    g.expect.legal(0, { playLand: 'Forest' });
    g.act(0).playLand('Forest');
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the exiled card is not playable next turn', () => {
    const g = attack();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.expect.illegal(0, { playLand: 'Forest' });
  });
});

describe('Behemoth of Vault 0, played (three seats)', () => {
  const SPIDER = 'Giant Spider'; // mana value 4
  const BEARS = 'Grizzly Bears'; // mana value 2
  // SYNTHETIC: a way to make it die.
  const KILLER = parsed('SYNTHETIC Killer', 'Artifact', '{T}: Destroy target creature.', {
    manaCost: '',
    colors: [],
  });

  const dies = (energy: number) => {
    const g = scenario({ seats: 3 })
      .define(BEHEMOTH)
      .define(KILLER)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 4 })
      .battlefield(BEHEMOTH.name, KILLER.name)
      .seat(1)
      .library('Island', { count: 4 })
      .battlefield(BEARS)
      .seat(2)
      .library('Island', { count: 4 })
      .battlefield(SPIDER, 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(KILLER.name, { targets: [BEHEMOTH.name] });
    g.passAll();
    return g;
  };

  test('dies with the energy: pay the target\u2019s mana value, and it is destroyed', () => {
    const g = dies(4);
    g.act(0).chooseTargets({ name: SPIDER, seat: 2 });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 0);
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('a cheaper target costs less energy', () => {
    const g = dies(4);
    g.act(0).chooseTargets({ name: BEARS, seat: 1 });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('declining pays nothing and destroys nothing', () => {
    const g = dies(4);
    g.act(0).chooseTargets({ name: SPIDER, seat: 2 });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.energy(0, 4);
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
  });

  test('without enough energy the payment cannot be made', () => {
    const g = dies(1);
    g.act(0).chooseTargets({ name: SPIDER, seat: 2 });
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});

describe('The Motherlode, Excavator, played (four seats)', () => {
  // SYNTHETIC: a land that is not basic.
  const NONBASIC = parsed('SYNTHETIC Nonbasic Land', 'Land', '{T}: Add {C}.', {
    manaCost: '',
    colors: [],
  });
  const FLYER = 'Serra Angel';
  const GROUND = 'Grizzly Bears';

  test('entering: the energy is the nonbasic lands of the opponent chosen, not of the others', () => {
    const g = scenario({ seats: 4 })
      .define(MOTHERLODE)
      .define(NONBASIC)
      .seat(0)
      .library('Island', { count: 4 })
      .hand(MOTHERLODE.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library('Island', { count: 4 })
      .battlefield(NONBASIC.name, 'Forest')
      .seat(2)
      .library('Island', { count: 4 })
      .battlefield(NONBASIC.name, NONBASIC.name, NONBASIC.name)
      .seat(3)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MOTHERLODE.name).pay();
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.energy(0, 3);
    g.expect.invariants();
  });

  const attack = (energy: number) => {
    const g = scenario({ seats: 4 })
      .define(MOTHERLODE)
      .define(NONBASIC)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 4 })
      .battlefield(MOTHERLODE.name)
      .seat(1)
      .library('Island', { count: 4 })
      .battlefield(NONBASIC.name, GROUND, FLYER)
      .seat(2)
      .library('Island', { count: 4 })
      .battlefield(NONBASIC.name, GROUND)
      .seat(3)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(MOTHERLODE.name, { player: 1 });
    return g;
  };

  test('paying four: the nonbasic land of the defending player is destroyed and its ground creatures cannot block', () => {
    const g = attack(4);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.energy(0, 0);
    g.expect.zone(NONBASIC.name, 'graveyard', { seat: 1 });
    g.expect.zone(NONBASIC.name, 'battlefield', { seat: 2 });
    g.advanceTo('declareBlockers');
    g.expect.legal(1, {
      declareBlockers: [{ blocker: { name: FLYER, seat: 1 }, attacker: MOTHERLODE.name }],
    });
    g.expect.illegal(1, {
      declareBlockers: [{ blocker: { name: GROUND, seat: 1 }, attacker: MOTHERLODE.name }],
    });
    g.expect.invariants();
  });

  test('declining keeps the land and lets everything block', () => {
    const g = attack(4);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.energy(0, 4);
    g.expect.zone(NONBASIC.name, 'battlefield', { seat: 1 });
    g.advanceTo('declareBlockers');
    g.expect.legal(1, {
      declareBlockers: [{ blocker: { name: GROUND, seat: 1 }, attacker: MOTHERLODE.name }],
    });
  });

  test('with fewer than four energy there is nothing to pay', () => {
    const g = attack(3);
    g.passAll();
    g.expect.energy(0, 3);
    g.expect.zone(NONBASIC.name, 'battlefield', { seat: 1 });
  });
});

describe('Assaultron Dominator, played (three seats)', () => {
  const attack = (energy: number) => {
    const g = scenario({ seats: 3 })
      .define(DOMINATOR)
      .seat(0)
      .energy(energy)
      .library('Island', { count: 4 })
      .battlefield(DOMINATOR.name)
      .seat(1)
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(DOMINATOR.name, { player: 2 });
    return g;
  };

  // The three kinds are offered in the order the card lists them, each as the words of its counter.
  test.each(['+1/+1', 'first strike', 'trample'])(
    'the %s counter may be chosen and goes on the attacker',
    (kind) => {
      const g = attack(2);
      g.passAll();
      g.act(0).accept();
      g.expect.pending('chooseOption', 0);
      expect(g.state.pending).toMatchObject({
        options: ['a +1/+1 counter', 'a first strike counter', 'a trample counter'],
      });
      g.act(0).chooseOption(`a ${kind} counter`);
      g.passAll();
      g.expect.counters(DOMINATOR.name, { [kind]: 1 });
      g.expect.energy(0, 1);
      g.expect.invariants();
    },
  );

  test('declining the payment puts no counter', () => {
    const g = attack(2);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.counters(DOMINATOR.name, {});
    g.expect.energy(0, 2);
  });
});

describe('T-45 Power Armor reads like the Dominator', () => {
  test('the upkeep payment, then a choice of menace, trample or lifelink', () => {
    const text = JSON.stringify(ARMOR.faces[0]?.abilities);
    expect(text).toContain('"chooseOne"');
    for (const kind of ['menace', 'trample', 'lifelink']) expect(text).toContain(kind);
  });
});

describe('the counter choice and its near misses', () => {
  test('one kind, "and" for "or", or another object are not read', () => {
    const lines = [
      'Whenever this creature attacks, put your choice of a +1/+1 counter on it.',
      'Whenever this creature attacks, put your choice of a +1/+1, first strike, and trample counter on it.',
      'Whenever this creature attacks, put your choice of a +1/+1, first strike, or trample counter on target creature.',
      'Whenever this creature attacks, put your choice of two +1/+1, first strike, or trample counters on it.',
    ];
    for (const text of lines) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});

describe('Vault 112: Sadistic Simulation, chapter III, played (three seats)', () => {
  const chapterThree = (energy: number, ...library: string[]) => {
    const g = scenario({ seats: 3 })
      .define(VAULT)
      .seat(0)
      .energy(energy)
      .library('Island', ...library)
      .battlefield(VAULT.name, { counters: { lore: 2 } })
      .seat(1)
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('upkeep', { active: 0 })
      .build();
    g.advanceTo('precombatMain');
    return g;
  };

  test('the chapter is a payment of any amount of energy, then a shuffle, an exile of that many and one free play', () => {
    const chapter = VAULT.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'chapter' && a.trigger.from === 3,
    );
    expect(chapter).toMatchObject({
      effect: {
        kind: 'payAnyAmount',
        symbol: 'E',
        ifPaid: {
          kind: 'sequence',
          effects: [
            { kind: 'shuffle' },
            { kind: 'exileTop', count: { kind: 'x' } },
            { kind: 'castFree', objects: { kind: 'moved' }, play: true },
          ],
        },
      },
    });
  });

  test('paying nothing does nothing', () => {
    const g = chapterThree(3, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
    g.passAll();
    g.expect.pending('chooseX', 0);
    g.act(0).chooseX(0);
    g.passAll();
    g.expect.energy(0, 3);
    g.expect.librarySize(0, 5);
    g.expect.invariants();
  });

  test('paying two exiles two cards from the top, and one of them may be played for free', () => {
    const g = chapterThree(3, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
    g.passAll();
    g.act(0).chooseX(2);
    g.expect.energy(0, 1);
    g.expect.librarySize(0, 3);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: 'Forest', zone: 'exile', nth: 0 });
    g.passAll();
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone('Forest', 'exile', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('a spell among the exiled cards is cast without paying its mana cost', () => {
    const g = chapterThree(1, 'Grizzly Bears', 'Grizzly Bears');
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).chooseCards({ name: 'Grizzly Bears', zone: 'exile', nth: 0 });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 1 });
    g.expect.energy(0, 0);
    g.expect.invariants();
  });

  test('declining the play leaves the cards in exile', () => {
    const g = chapterThree(2, 'Forest', 'Forest', 'Forest', 'Forest');
    g.passAll();
    g.act(0).chooseX(2);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 0, count: 2 });
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('the energy that can be paid is what the controller has', () => {
    const g = chapterThree(1, 'Forest', 'Forest', 'Forest');
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', max: 1 });
  });
});

describe('the other wordings, and their near misses', () => {
  const chapter = (text: string) => read(`III — ${text}`, 'enchantment', ['Saga']);

  test('"pay any amount of {E}" with "if you paid one or more {E} this way" and a plain follow-up is one payment', () => {
    const { abilities, unparsed } = chapter(
      'Pay any amount of {E}. If you paid one or more {E} this way, draw that many cards.',
    );
    expect(unparsed).toEqual([]);
    expect(abilities[0]).toMatchObject({
      effect: { kind: 'payAnyAmount', symbol: 'E', ifPaid: { kind: 'draw', count: { kind: 'x' } } },
    });
  });

  test('"that many" and the free play are read only where they mean something', () => {
    const lines = [
      // "that many" after no payment.
      'Shuffle your library, then exile that many cards from the top. You may play one of those cards without paying its mana cost.',
      // The free play after an instruction that exiled nothing.
      'Draw a card. You may play one of those cards without paying its mana cost.',
      // Another amount of energy, or another symbol.
      'Pay one or two {E}. If you paid one or more {E} this way, draw a card.',
      'Pay any amount of {R}. If you paid one or more {R} this way, draw a card.',
      // A sentence after the payment that is itself conditional.
      'Pay any amount of {E}. If you paid one or more {E} this way, shuffle your library, then exile that many cards from the top. If you control a creature, you may play one of those cards without paying its mana cost.',
    ];
    for (const text of lines) {
      expect(chapter(text).unparsed.length, text).toBeGreaterThan(0);
    }
  });

  test('the free play of the cards just exiled, without a payment', () => {
    const { abilities, unparsed } = chapter(
      'Exile the top three cards of your library. You may play one of those cards without paying its mana cost.',
    );
    expect(unparsed).toEqual([]);
    expect(abilities[0]).toMatchObject({
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop', count: 3 },
          { kind: 'castFree', play: true },
        ],
      },
    });
  });

  test('Synth Eradicator: an optional energy, and the play only when it was declined', () => {
    const attacks = SYNTH.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'attacks',
    );
    expect(attacks).toMatchObject({
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop' },
          { kind: 'may', effect: { kind: 'gainEnergy', amount: 2 } },
          { kind: 'conditional', condition: { kind: 'not', term: { kind: 'didPrevious' } } },
        ],
      },
    });
  });

  test('Behemoth of Vault 0: the payment is the mana value of the target, and the target is carried', () => {
    const dies = BEHEMOTH.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'dies',
    );
    expect(dies).toMatchObject({
      effect: {
        kind: 'mayPay',
        cost: [
          {
            kind: 'energyAmount',
            amount: { kind: 'manaValueOf', of: { kind: 'target', id: 't1' } },
          },
        ],
        effect: { kind: 'reflexive', afterPayment: true, carriesTarget: true },
      },
    });
  });

  test('the mana value of a target is read only as an amount of energy to pay', () => {
    const lines = [
      'When this creature dies, you may pay an amount of {E} equal to target nonland permanent’s power. When you do, destroy that permanent.',
      'When this creature dies, you may pay an amount of {R} equal to target nonland permanent’s mana value. When you do, destroy that permanent.',
      'When this creature dies, you gain life equal to target nonland permanent’s mana value.',
    ];
    for (const text of lines) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });

  test('"that player controls" names the defending player only after "defending player controls" in the same sentence', () => {
    const lines = [
      // Nothing said before it: "that player" has no one to be.
      'Whenever this creature attacks, destroy target nonbasic land that player controls.',
      // The two are in different sentences.
      'Whenever this creature attacks, choose target opponent. Creatures that player controls without flying can’t block this turn.',
    ];
    for (const text of lines) {
      const { abilities } = read(text, 'creature');
      expect(JSON.stringify(abilities), text).not.toContain('defendingPlayer');
    }
  });
});
