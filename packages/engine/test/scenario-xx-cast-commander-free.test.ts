// "You may cast your commander from the command zone without paying its mana cost." (Geode Golem, as an instruction of a SYNTHETIC sorcery): `castFree` of a `choose` selector over the
// command zone, filter `commander: 'yours'`. Pins: CR 608.2g (cast as the effect resolves, no priority), CR 118.9 (without paying its mana cost: an alternative cost), CR 903.8 (the
// commander tax is an additional cost and is still paid, ruling of Geode Golem), CR 601.2a (cast from the command zone, so Commander tax counts it), CR 903.3 (only the commander of
// the controller). Three seats, so that "your" commander is the controller's, not an opponent's. The sorcery is SYNTHETIC; Isamaru and Yargle are real fixture cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ISAMARU = 'Isamaru, Hound of Konda';
const YARGLE = 'Yargle, Glutton of Urborg';
const GIFT = 'SYNTHETIC Commander Gift';

const gift: CardDefinition = singleFace({
  name: GIFT,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'SYNTHETIC: You may cast your commander from the command zone without paying its mana cost.',
  spell: {
    effect: {
      kind: 'castFree',
      objects: {
        kind: 'choose',
        filter: { zone: 'command', commander: 'yours' },
      },
    },
  },
});

const build = (casts: number, plains: number) => {
  const b = scenario({ seats: 3 })
    .define(gift)
    .seat(0)
    .commander(ISAMARU, { casts, label: 'cmd' })
    .hand(GIFT)
    .pool('U')
    .seat(1)
    .commander(YARGLE, { label: 'theirs' })
    .seat(2)
    .at('precombatMain', { active: 0, turn: 1 });
  if (plains > 0) b.seat(0).battlefield('Plains', { count: plains });
  return b.build();
};

describe('casting your commander from the command zone without paying its mana cost', () => {
  test('the SYNTHETIC sorcery passes validateCard', () => {
    expect(validateCard(gift)).toEqual([]);
  });

  test('the first cast has no tax: the commander is cast for nothing, from the command zone', () => {
    const g = build(0, 0);
    g.act(0).cast(GIFT, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({
      kind: 'chooseCards',
      purpose: 'cast',
      zone: 'command',
    });
    // Only the commander of the controller is offered.
    expect(g.state.pending?.kind === 'chooseCards' ? g.state.pending.legal : []).toEqual([
      g.object('cmd').id,
    ]);
    g.act(0).chooseCards('cmd');
    g.expect.stack([ISAMARU]);
    g.expect.eventLog([{ kind: 'spellCast', fromZone: 'command', commanderTax: 0 }]);
  });

  test('the commander tax is still paid: a second cast costs {2}', () => {
    const g = build(1, 2);
    g.act(0).cast(GIFT, { pay: true });
    g.passAll();
    g.act(0).chooseCards('cmd');
    expect(g.state.casting?.totalCost).toEqual(['2']);
    g.act(0).payAuto();
    g.expect.stack([ISAMARU]);
    g.expect.eventLog([{ kind: 'spellCast', fromZone: 'command', commanderTax: 2 }]);
  });

  test('with the tax unpayable the commander is not offered, and the effect does nothing', () => {
    const g = build(1, 0);
    g.act(0).cast(GIFT, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.stack([]);
  });

  test('declining casts nothing, and the commander stays in the command zone', () => {
    const g = build(0, 0);
    g.act(0).cast(GIFT, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.stack([]);
    g.expect.zone(ISAMARU, 'command', { seat: 0 });
  });
});
