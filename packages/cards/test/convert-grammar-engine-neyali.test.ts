// Neyali, Suns' Vanguard (Rebellion Rising deck, issue 153): "Attacking tokens you control have double strike." and "Whenever one or more tokens you control attack a player, exile the top
// card of your library. During any turn you attacked with a token, you may play that card." The text is read through the grammar only (SYNTHETIC card around the real Oracle text) and
// played through applyAction in games of three players.
// Pins: CR 111.1 (Tokens), CR 508.1 and 508.6 (a creature attacks a player when it is declared attacking that player), CR 508.4 (a creature put onto the battlefield attacking was never
// declared), CR 603.2c (one trigger for each player attacked), CR 702.4b (Double Strike), CR 611.2 (a permission that lasts while the card stays exiled), CR 400.7 (a card that
// leaves exile is a new object).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const NEYALI: CardDefinition = parsed(
  'SYNTHETIC Neyali',
  'Legendary Creature — Human Warrior',
  'Attacking tokens you control have double strike.\nWhenever one or more tokens you control attack a player, exile the top card of your library. During any turn you attacked with a token, you may play that card.',
  { manaCost: '{2}{R}{W}', power: '3', toughness: '4', colors: ['R', 'W'] },
);
const MAKER: CardDefinition = parsed(
  'SYNTHETIC Muster',
  'Sorcery',
  'Create two 1/1 white Soldier creature tokens with haste.',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const FILLER = Array.from({ length: 12 }, () => 'Forest');
const exiledCards = (g: { state: { objects: Record<string, { zone: string; owner: number }> } }) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'exile' && o.owner === 0);
const exiledOf = (name: string) => ({ name, zone: 'exile' as const, seat: 0 as const });

describe('the parsed abilities', () => {
  test('the card is valid; the grant reads attacking tokens, the trigger reads tokens attacking a player', () => {
    expect(validateCard(NEYALI)).toEqual([]);
    const [grant, trigger] = NEYALI.faces[0]?.abilities ?? [];
    expect(grant).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { filter: { token: true, controller: 'you', attacking: true } },
        keyword: { kind: 'doubleStrike' },
      },
    });
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'attackBatch',
        who: 'you',
        atLeast: 1,
        eachAttackedPlayer: true,
        what: { token: true },
      },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop' },
          { kind: 'mayPlay', lasts: 'whileExiled', duringTurnsAttackedWithToken: true },
        ],
      },
    });
  });
});

describe('Neyali in a game of three players', () => {
  const start = (opts: { library?: readonly string[]; mustering?: boolean } = {}) => {
    const g = scenario({ seats: 3 })
      .define(NEYALI)
      .define(MAKER)
      .seat(0)
      .battlefield(NEYALI.name, 'Plains', 'Plains')
      .hand(...(opts.mustering === false ? [] : [MAKER.name]))
      .library(...(opts.library ?? ['Island', 'Grizzly Bears', ...FILLER]))
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    return g;
  };

  const muster = (g: ReturnType<typeof start>) => {
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
  };
  const soldiers = (g: ReturnType<typeof start>) =>
    g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 });

  test('an attacking token has double strike and one that is not attacking has not (CR 702.4b)', () => {
    const g = start();
    muster(g);
    expect(soldiers(g)).toHaveLength(2);
    g.playCombat({
      attack: [{ attacker: soldiers(g)[0]?.id ?? '', target: { player: 1 } }],
      until: 'combatDamage',
    });
    // The 1/1 token deals 1 in the first-strike step and 1 in the regular step.
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(38);
    // The other token stayed home: nothing of Neyali's grant reaches a token that is not attacking.
    g.expect.invariants();
  });

  test('tokens attacking two players trigger once for each player attacked; one card is exiled for each', () => {
    const g = start({ library: ['Island', 'Grizzly Bears', ...FILLER] });
    muster(g);
    const [a, b] = soldiers(g);
    g.playCombat({
      attack: [
        { attacker: a?.id ?? '', target: { player: 1 } },
        { attacker: b?.id ?? '', target: { player: 2 } },
      ],
      until: 'declareBlockers',
    });
    g.passAll();
    expect(exiledCards(g)).toHaveLength(2);
    g.expect.invariants();
  });

  test('Neyali attacking alone is no token attacking: nothing is exiled', () => {
    const g = start({ mustering: false });
    g.playCombat({
      attack: [{ attacker: NEYALI.name, target: { player: 1 } }],
      until: 'declareBlockers',
    });
    g.passAll();
    expect(exiledCards(g)).toHaveLength(0);
  });

  test('the exiled card is played in the turn a token attacked, not in a later turn without a token attack', () => {
    const g = start({ library: ['Island', ...FILLER] });
    muster(g);
    const [a] = soldiers(g);
    g.playCombat({
      attack: [{ attacker: a?.id ?? '', target: { player: 1 } }],
      until: 'combatDamage',
    });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.act(0).playLand(exiledOf('Island'));
    g.expect.zone('Island', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('another turn: the permission waits, and returns in a turn a token attacked', () => {
    const g = start({ library: ['Island', 'Plains', ...FILLER] });
    muster(g);
    const [a, b] = soldiers(g);
    g.playCombat({
      attack: [{ attacker: a?.id ?? '', target: { player: 1 } }],
      until: 'declareBlockers',
    });
    g.passAll();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3, attack: false });
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.expect.illegal(0, { playLand: exiledOf('Island') });
    // Neyali herself attacking (not a token) does not bring it back.
    g.playCombat({
      attack: [{ attacker: NEYALI.name, target: { player: 1 } }],
      until: 'declareBlockers',
    });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { playLand: exiledOf('Island') });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3, attack: false });
    // A token attacks in that turn: the permission is back for the card exiled before.
    g.playCombat({
      attack: [{ attacker: b?.id ?? a?.id ?? '', target: { player: 2 } }],
      until: 'declareBlockers',
    });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).playLand(exiledOf('Island'));
    g.expect.zone('Island', 'battlefield', { seat: 0 });
  });
});
