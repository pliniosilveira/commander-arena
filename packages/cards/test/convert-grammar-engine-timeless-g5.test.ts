// Parsed text is only worth something if the engine runs it as written. This test imports a SYNTHETIC card through the grammar, defines it in an engine scenario and plays it through
// applyAction: "{R}, {T}, Discard a card: ~ deals damage to target creature equal to the discarded card's mana value" (CR 602.2b, 701.9a, 202.3, 608.2h). The name starts with
// "SYNTHETIC"; the wording is that of the real card of the Timeless Wisdom slice, with its name replaced by ~. No real card's text is claimed.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const pinger = parsed(
  'SYNTHETIC Parsed Discard Pinger',
  'Creature — Human Wizard',
  '{R}, {T}, Discard a card: ~ deals damage to target creature equal to the discarded card’s mana value.',
  { manaCost: '{2}{R}', colors: ['R'], power: '1', toughness: '1' },
);
const wall = parsed('SYNTHETIC Parsed Big Wall', 'Creature — Wall', '', {
  manaCost: '{3}',
  power: '0',
  toughness: '9',
});

describe('"Discard a card: ~ deals damage to target creature equal to the discarded card’s mana value."', () => {
  test('the card is valid', () => {
    expect(validateCard(pinger)).toEqual([]);
  });

  const game = (...hand: string[]) =>
    scenario()
      .seat(0)
      .define(pinger)
      .battlefield(pinger.name, 'Mountain')
      .hand(...hand)
      .seat(1)
      .define(wall)
      .battlefield(wall.name)
      .build();

  test('the damage is the mana value of the card discarded', () => {
    const g = game('Lightning Bolt');
    g.act(0).activate(pinger.name, { targets: [wall.name] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.damage(wall.name, 1);
  });

  test('a land discarded deals no damage', () => {
    const g = game('Forest');
    g.act(0).activate(pinger.name, { targets: [wall.name] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.damage(wall.name, 0);
  });
});

describe('"When you cycle this card, counter target activated or triggered ability you don’t control."', () => {
  const obstructor = parsed(
    'SYNTHETIC Parsed Ability Stopper',
    'Creature — Wizard',
    "Flash\nCycling {1}\nWhen you cycle this card, counter target activated or triggered ability you don't control.",
    { manaCost: '{3}{U}', colors: ['U'], power: '2', toughness: '2' },
  );
  const lifeSource = parsed('SYNTHETIC Parsed Life Source', 'Artifact', '{T}: You gain 1 life.', {
    manaCost: '{1}',
  });

  test('the card is valid', () => {
    expect(validateCard(obstructor)).toEqual([]);
  });

  const game = (active = 1) =>
    scenario()
      .seat(0)
      .define(obstructor)
      .define(lifeSource)
      .hand(obstructor.name)
      .battlefield('Island', { count: 2 })
      .seat(1)
      .battlefield(lifeSource.name)
      .library(...FILLER)
      .at('precombatMain', { active })
      .build();

  test('an opponent’s activated ability on the stack is countered', () => {
    const g = game();
    g.act(1).activate(lifeSource.name);
    g.act(1).pass();
    g.act(0).activate(obstructor.name, { pay: true });
    g.passAll();
    expect(g.events.some((e) => e.kind === 'countered')).toBe(true);
    g.passAll();
    g.expect.life(1, 40);
  });

  test('without such an ability on the stack the trigger has no target', () => {
    const g = game(0);
    g.act(0).activate(obstructor.name, { pay: true });
    g.passAll();
    expect(g.events.some((e) => e.kind === 'countered')).toBe(false);
  });

  test('the player’s own ability is not a legal target', () => {
    const g = scenario()
      .seat(0)
      .define(obstructor)
      .define(lifeSource)
      .hand(obstructor.name)
      .battlefield('Island', { count: 2 })
      .battlefield(lifeSource.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(lifeSource.name);
    g.act(0).activate(obstructor.name, { pay: true });
    g.passAll();
    expect(g.events.some((e) => e.kind === 'countered')).toBe(false);
    g.expect.life(0, 41);
  });
});

describe('"Whenever this creature attacks, you may return an instant or sorcery card exiled with this creature to its owner’s hand."', () => {
  const forager = parsed(
    'SYNTHETIC Parsed Delve Forager',
    'Creature — Bird',
    'Delve\nFlying\nWhenever ~ attacks, you may return an instant or sorcery card exiled with ~ to its owner’s hand.',
    { manaCost: '{5}{U}', colors: ['U'], power: '3', toughness: '3' },
  );

  test('the card is valid', () => {
    expect(validateCard(forager)).toEqual([]);
  });

  const game = () =>
    scenario()
      .seat(0)
      .define(forager)
      .hand(forager.name)
      .graveyard('Lightning Bolt', 'Grizzly Bears', 'Island', 'Island', 'Island')
      .battlefield('Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  /** Casts the creature, exiling the whole graveyard with Delve, and lets it resolve. */
  const castDelving = (g: ReturnType<typeof game>) => {
    g.act(0).cast(forager.name);
    const d = g.state.pending;
    if (d?.kind !== 'choosePayOptions')
      throw new Error(`expected choosePayOptions, got ${d?.kind}`);
    g.act(0).choose({ kind: 'choosePayOptions', objects: [...d.candidates] });
    g.act(0).payAuto();
    g.passAll();
  };

  test('the instant exiled by Delve comes back to hand when the creature attacks', () => {
    const g = game();
    castDelving(g);
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers');
    g.act(0).attack(forager.name);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
  });
});

describe('"Whenever you cycle a card, you may have this enchantment become a copy of another target permanent until your next turn, except it has this ability."', () => {
  const resonance = parsed(
    'SYNTHETIC Parsed Cycle Mimic',
    'Enchantment',
    'Whenever you cycle a card, you may have this enchantment become a copy of another target permanent until your next turn, except it has this ability.',
    { manaCost: '{2}{U}', colors: ['U'] },
  );

  test('the card is valid', () => {
    expect(validateCard(resonance)).toEqual([]);
  });

  const plainCycler = parsed('SYNTHETIC Parsed Plain Cycler', 'Creature — Bird', 'Cycling {1}', {
    manaCost: '{2}{U}',
    colors: ['U'],
    power: '1',
    toughness: '1',
  });

  const game = () =>
    scenario()
      .seat(0)
      .define(resonance)
      .define(plainCycler)
      .battlefield(resonance.name, 'Island')
      .hand(plainCycler.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('cycling a card lets the enchantment become a copy of another permanent', () => {
    const g = game();
    g.act(0).activate(plainCycler.name, { pay: true });
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.pt(resonance.name, 2, 2);
  });

  test('declining leaves it an enchantment', () => {
    const g = game();
    g.act(0).activate(plainCycler.name, { pay: true });
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.derived(resonance.name, { types: ['enchantment'] });
  });
});

describe('"You may cast spells that have a cycling ability from your graveyard." and the exile replacement', () => {
  const sarcophagus = parsed(
    'SYNTHETIC Parsed Cycle Crypt',
    'Artifact',
    "You may cast spells that have a cycling ability from your graveyard.\nIf a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead.",
    { manaCost: '{3}' },
  );
  const cycler = parsed('SYNTHETIC Parsed Crypt Cycler', 'Creature — Bird', 'Cycling {1}', {
    manaCost: '{1}',
    colors: ['U'],
    power: '2',
    toughness: '2',
  });
  const discarder = parsed('SYNTHETIC Parsed Crypt Discarder', 'Sorcery', 'Discard a card.', {
    manaCost: '{R}',
    colors: ['R'],
  });
  const game = (onBattlefield: boolean) =>
    scenario()
      .seat(0)
      .define(sarcophagus)
      .define(cycler)
      .define(discarder)
      .battlefield('Mountain', 'Island', 'Island', ...(onBattlefield ? [sarcophagus.name] : []))
      .hand(cycler.name, discarder.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the card is valid', () => {
    expect(validateCard(sarcophagus)).toEqual([]);
  });

  test('a cycled card goes to the graveyard and may be cast from there', () => {
    const g = game(true);
    g.act(0).activate(cycler.name, { pay: true });
    g.passAll();
    g.expect.zone(cycler.name, 'graveyard', { seat: 0 });
    g.act(0).cast(cycler.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(cycler.name, 'battlefield', { seat: 0 });
  });

  test('a card with cycling that is discarded another way is exiled instead', () => {
    const g = game(true);
    g.act(0).cast(discarder.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(cycler.name, 'exile', { seat: 0 });
  });

  test('without the artifact the same card goes to the graveyard', () => {
    const g = game(false);
    g.act(0).cast(discarder.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(cycler.name, 'graveyard', { seat: 0 });
  });
});
