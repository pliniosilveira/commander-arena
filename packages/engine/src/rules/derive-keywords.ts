/**
 * Keywords that are shorthand for an ability of another kind, expanded when `derive` computes an
 * object's abilities: Cycling (CR 702.29a), Equip (CR 702.6a), Reconfigure (CR 702.151a), Prowess (CR 702.108a), Ward
 * (CR 702.21a), Crew (CR 702.122a), Station (CR 702.184a), and (D-110) typecycling (CR 702.29e), Exalted (CR 702.83a),
 * Annihilator (CR 702.86a), Persist (CR 702.79a) and Undying (CR 702.93a); and (D-120) Battle cry
 * (CR 702.91a), Mentor (CR 702.134a), Evolve (CR 702.100a), Bushido (CR 702.45a), Extort (CR 702.101a),
 * Cascade (CR 702.85a) and Affinity (CR 702.41a); and (D-124) Unearth (CR 702.84a); and (D-129) Storm (CR 702.40a) and Replicate (CR 702.56a); and (D-185) Encore (CR 702.141a); and (D-384) Eternalize (CR 702.129a).
 *
 * The expansions are abilities added after the printed ones, in the order of their keywords, so the
 * printed abilities' indexes do not move (triggers and activations refer to indexes). The keyword
 * itself stays (CR 702.29b), so the object still has it. Each instance of a keyword expands on its
 * own: two instances of prowess are two triggered abilities (CR 702.108b), and so are two of ward.
 */
import type {
  Ability,
  Amount,
  Condition,
  Cost,
  Keyword,
  ObjectFilter,
  TokenDefinition,
} from '../ast/types';
import { effectForGift } from './gift-effect';
import { SOULBOND_ENTERS_ABILITY, SOULBOND_OTHER_ENTERS_ABILITY } from './soulbond-abilities';

/** The kinds of the keyword abilities in a list (a keyword with parameters counts by its kind). */
export function keywordKindsOf(abilities: readonly Ability[]): Keyword['kind'][] {
  const out: Keyword['kind'][] = [];
  for (const a of abilities) {
    if (a.kind === 'keyword' && !out.includes(a.keyword.kind)) out.push(a.keyword.kind);
  }
  return out;
}

/** The land types of the landwalk abilities in a list (CR 702.14a, 702.14e: landwalks of different land types are different abilities); "nonbasic" is kept as is. */
export function landwalkTypesOf(abilities: readonly Ability[]): string[] {
  const out: string[] = [];
  for (const a of abilities) {
    if (
      a.kind === 'keyword' &&
      a.keyword.kind === 'landwalk' &&
      !out.includes(a.keyword.landType)
    ) {
      out.push(a.keyword.landType);
    }
  }
  return out;
}

/** Whether the abilities list holds the keyword (read from printed abilities, before any expansion). */
export function hasPrintedKeyword(abilities: readonly Ability[], kind: Keyword['kind']): boolean {
  return abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === kind);
}

/** CR 702.6a: "Equip [cost]" is "[Cost]: Attach this permanent to target creature you control." */
function equipAbility(
  cost: readonly Cost[],
  restriction?: ObjectFilter,
  costReducedIf?: { readonly generic: number; readonly condition: Condition },
  costReducedByTargetPower?: true,
  costReducedByTargetColors?: true,
): Ability {
  return {
    kind: 'activated',
    cost,
    targets: [
      {
        id: 't1',
        // CR 702.6c (D-220): "Equip Wizard {1}" attaches only to a creature that is also a Wizard.
        what: {
          kind: 'object',
          filter: { ...restriction, types: ['creature'], controller: 'you' },
        },
      },
    ],
    effect: { kind: 'attach', object: { kind: 'this' }, to: { kind: 'target', id: 't1' } },
    // CR 702.6a: "Activate only as a sorcery." (CR 602.5d)
    timing: 'sorcery',
    // D-425: what "Equip abilities you activate that target ..." names.
    equip: true,
    // "This ability costs {2} less to activate if you have one or fewer cards in hand." (CR 601.2f)
    ...(costReducedIf === undefined ? {} : { costReducedIf }),
    // Belt of Giant Strength (CR 601.2f, 602.2b): "This ability costs {X} less to activate, where X is the power of the creature it targets."
    ...(costReducedByTargetPower === undefined ? {} : { costReducedByTargetPower }),
    ...(costReducedByTargetColors === undefined ? {} : { costReducedByTargetColors }),
  };
}

/** Fortify (CR 702.67a, unverified): "Fortify [cost]" is "[Cost]: Attach this permanent to target land you control. Activate only as a sorcery." */
function fortifyAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost,
    targets: [
      { id: 't1', what: { kind: 'object', filter: { types: ['land'], controller: 'you' } } },
    ],
    effect: { kind: 'attach', object: { kind: 'this' }, to: { kind: 'target', id: 't1' } },
    timing: 'sorcery',
  };
}

/**
 * CR 702.151a (Reconfigure): "Reconfigure [cost]" means "[Cost]: Attach this permanent to another target creature you control. Activate only as a sorcery." and "[Cost]: Unattach this
 * permanent. Activate only if this permanent is attached to a creature and only as a sorcery." The first is an equip-like ability (but `equip` is not set: it is not an Equip ability,
 * CR 702.6a), the second runs only while the permanent is attached to a creature.
 */
function reconfigureAbilities(cost: readonly Cost[]): Ability[] {
  return [
    {
      kind: 'activated',
      cost,
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { types: ['creature'], controller: 'you', other: true } },
        },
      ],
      effect: { kind: 'attach', object: { kind: 'this' }, to: { kind: 'target', id: 't1' } },
      timing: 'sorcery',
    },
    {
      kind: 'activated',
      cost,
      effect: { kind: 'unattach', object: { kind: 'this' } },
      timing: 'sorcery',
      activateOnlyIf: {
        kind: 'objectMatches',
        of: { kind: 'attached' },
        filter: { types: ['creature'] },
      },
    },
  ];
}

/**
 * CR 702.108a: "Prowess" means "Whenever you cast a noncreature spell, this creature gets +1/+1
 * until end of turn." Each noncreature spell cast is a separate trigger (CR 603.2c) and the trigger
 * resolves before the spell it came from, which is under it on the stack (CR 405.5).
 */
const PROWESS_ABILITY: Ability = {
  kind: 'triggered',
  trigger: {
    kind: 'castSpell',
    filter: { stackKind: 'spell', notTypes: ['creature'] },
    by: 'you',
  },
  effect: {
    kind: 'modifyPt',
    objects: { kind: 'this' },
    power: 1,
    toughness: 1,
    duration: 'untilEndOfTurn',
  },
};

/**
 * CR 702.21a: "Ward [cost]" means "Whenever this permanent becomes the target of a spell or ability
 * an opponent controls, counter that spell or ability unless that player pays [cost]." The ability
 * triggers as the targets are chosen, so it goes on the stack above the spell or ability and
 * resolves first (CR 603.3, 405.5); its effect names the spell or ability as `triggerSubject`.
 */
function wardAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'becomesTarget', what: { kind: 'this' }, by: 'opponent', ward: true },
    effect: { kind: 'counterUnlessPays', objects: { kind: 'triggerSubject' }, cost },
  };
}

/**
 * CR 702.122a: "Crew N" means "Tap any number of other untapped creatures you control with total
 * power N or greater: This permanent becomes an artifact creature until end of turn." The permanent
 * becomes an artifact creature in addition to its other types (CR 205.1b), so a Vehicle keeps its
 * subtype; it has its printed power and toughness as soon as it is a creature (CR 301.7b).
 */
function crewAbility(power: number): Ability {
  return {
    kind: 'activated',
    cost: [{ kind: 'tapCreatures', totalPower: power }],
    effect: {
      kind: 'setTypes',
      objects: { kind: 'this' },
      types: ['artifact', 'creature'],
      additive: true,
      duration: 'untilEndOfTurn',
    },
  };
}

/** The kind of counter a leveler gets (CR 702.87a, 711.2a): the level counter the `levelBand` abilities of a leveler card read. */
export const LEVEL_COUNTER = 'level';

/** CR 702.87a (Level Up): "Level up [cost]" means "[Cost]: Put a level counter on this permanent. Activate only as a sorcery." It is there at every level (CR 711.4). */
function levelUpAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost,
    timing: 'sorcery',
    effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: LEVEL_COUNTER, count: 1 },
  };
}

/**
 * CR 702.184a: "Station" means "Tap another untapped creature you control: Put a number of charge counters on this permanent equal to the tapped creature's power. Activate only as a
 * sorcery." A creature that came under the controller's control this turn can be tapped for it: only the creature's own {T} ability is held back by summoning sickness (CR 302.6).
 */
export const STATION_ABILITY: Ability = {
  kind: 'activated',
  cost: [
    {
      kind: 'tapPermanents',
      filter: { types: ['creature'], controller: 'you', other: true },
      count: 1,
    },
  ],
  timing: 'sorcery',
  effect: {
    kind: 'addCounters',
    objects: { kind: 'this' },
    counter: 'charge',
    count: { kind: 'tappedAsCostPower' },
  },
};

/**
 * CR 702.83a: "Exalted" means "Whenever a creature you control attacks alone, that creature gets +1/+1 until
 * end of turn." The creature is the one that attacked (the trigger's subject), not the permanent with the
 * keyword, which may be any permanent. Every instance triggers separately.
 */
export const EXALTED_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { controller: 'you', types: ['creature'] }, alone: true },
  effect: {
    kind: 'modifyPt',
    objects: { kind: 'triggerSubject' },
    power: 1,
    toughness: 1,
    duration: 'untilEndOfTurn',
  },
};

/**
 * CR 702.105a (D-151): "Dethrone" means "Whenever this creature attacks the player with the most life or tied for most life, put a +1/+1 counter on
 * it." Which player is attacked is part of the event, so the condition is read as the creature attacks and not again as the ability resolves.
 */
const DETHRONE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  triggerCondition: { kind: 'attackingMostLife' },
  effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
};

/**
 * CR 702.149a (Training): "Whenever this creature and at least one other creature with power greater than this creature's power attack, put a +1/+1 counter on this creature." The
 * creatures that attack are part of the event, so the condition is read as they are declared (as `triggerCondition`) and not again as the ability resolves; this creature's own power
 * and the others' are read at that moment (`powerGreaterThanSource`).
 */
const TRAINING_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  triggerCondition: {
    kind: 'controlsAtLeast',
    filter: { types: ['creature'], attacking: true, other: true, powerGreaterThanSource: true },
    count: 1,
  },
  effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
};

/**
 * CR 702.154a (Enlist), the triggered half: "When you do, this creature gets +X/+0 until end of turn, where X is the tapped creature's power." The static half, the optional cost of
 * attacking, is asked as the attackers are declared (`rules/enlist.ts`); this ability is linked to it (CR 702.154b) and triggers on its `enlisted` event.
 */
const ENLIST_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'enlists' },
  effect: {
    kind: 'modifyPt',
    objects: { kind: 'this' },
    power: { kind: 'enlistedPower' },
    toughness: 0,
    duration: 'untilEndOfTurn',
  },
};

/**
 * CR 702.121a (Melee): "Whenever this creature attacks, it gets +1/+1 until end of turn for each opponent you attacked this combat." The attack that triggers it is recorded
 * before the ability is put on the stack, and the number is counted as the ability resolves.
 */
const MELEE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  effect: {
    kind: 'modifyPt',
    objects: { kind: 'this' },
    power: { kind: 'opponentsAttackedThisCombat' },
    toughness: { kind: 'opponentsAttackedThisCombat' },
    duration: 'untilEndOfTurn',
  },
};

/**
 * CR 702.147a (D-478): "Decayed" represents a static ability and a triggered ability: "This creature can't block" and "When this creature attacks, sacrifice it at end of
 * combat." The static ability is read from the keyword itself where the restrictions of an object are worked out (`derive`: `restrictionsOf`); the sacrifice is a delayed
 * triggered ability (CR 603.7) that the trigger creates about the attacking creature, as the Ring's sacrifice of a blocker is.
 */
const DECAYED_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  effect: { kind: 'delayedSacrifice', of: 'this' },
};

/**
 * CR 702.98a (Unleash): "This permanent can't block as long as it has a +1/+1 counter on it" (a counter of any origin, not only the one unleash put there): the permanent can't
 * block unless it has no +1/+1 counter. The other half of unleash, the optional counter, is asked as the permanent enters (`rules/enters-keywords.ts`).
 */
const UNLEASH_ABILITY: Ability = {
  kind: 'static',
  static: {
    kind: 'restrictionUnless',
    subject: { kind: 'this' },
    restrictions: ['cantBlock'],
    unless: {
      kind: 'not',
      term: {
        kind: 'amountIs',
        amount: { kind: 'countersOn', of: { kind: 'this' }, counter: '+1/+1' },
        compare: { cmp: 'atLeast', value: 1 },
      },
    },
  },
};

/**
 * CR 702.116a (Myriad): "Whenever this creature attacks, ..." (the effect is `rules/myriad.ts`); each instance triggers separately (CR 702.116b). With one opponent there is no
 * opponent other than the defending player, so the ability could do nothing and could not be told from not having triggered; it is not put on the stack then (the condition is read
 * as the creature attacks), which keeps a two-player game as it was: no extra trigger to order or respond to.
 */
const MYRIAD_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  triggerCondition: { kind: 'opponentsAtLeast', count: 2 },
  effect: { kind: 'myriad' },
};

/**
 * CR 702.86a: "Annihilator N" means "Whenever this creature attacks, defending player sacrifices N
 * permanents." The defending player (CR 508.5) chooses which, among the permanents they control.
 */
function annihilatorAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'attacks', what: { kind: 'this' } },
    effect: {
      kind: 'sacrifice',
      objects: { kind: 'choose', filter: {}, count },
      player: { kind: 'defendingPlayer' },
    },
  };
}

/**
 * CR 702.189a: "Firebending N" means "Whenever this creature attacks, add N {R}. Until end of combat, you don't lose this mana as steps and phases end." The mana is added to the
 * pool of the controller of the ability and kept until the combat phase ends (CR 500.5a).
 */
function firebendingAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'attacks', what: { kind: 'this' } },
    effect: {
      kind: 'addMana',
      mana: {
        kind: 'fixed',
        mana: Array.from({ length: count }, () => 'R' as const),
        staysUntilEndOfCombat: true,
      },
    },
  };
}

/**
 * CR 702.130a (D-472): "Afflict N" means "Whenever this creature becomes blocked, defending player loses N life." The defending player is the one
 * the creature attacks (CR 508.5); each instance triggers separately (CR 702.130b).
 */
function afflictAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'becomesBlocked', what: { kind: 'this' } },
    effect: { kind: 'loseLife', player: { kind: 'defendingPlayer' }, amount: count },
  };
}

/** CR 702.181a: the token of Mobilize, "a 1/1 red Warrior creature token", with the sacrifice at the next end step as an ability of its own. */
const MOBILIZE_TOKEN: TokenDefinition = {
  name: 'Warrior',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Warrior'],
  colors: ['R'],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'endStep', whose: 'each' },
      effect: { kind: 'sacrifice', objects: { kind: 'this' } },
    },
  ],
};

/** CR 702.123a: the token of Fabricate, "a 1/1 colorless Servo artifact creature token". */
const SERVO_TOKEN: TokenDefinition = {
  name: 'Servo',
  manaCost: null,
  supertypes: [],
  types: ['artifact', 'creature'],
  subtypes: ['Servo'],
  colors: [],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

/**
 * CR 702.123a (Fabricate, issue 101): "When this permanent enters, you may put N +1/+1 counters on it. If you don't, create N 1/1 colorless Servo artifact creature tokens." The
 * controller is asked once, as the ability resolves (`playersMay`): yes puts the counters on this permanent, no makes the tokens.
 */
function fabricateAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    effect: {
      kind: 'playersMay',
      players: { kind: 'you' },
      effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count },
      otherwise: {
        kind: 'createToken',
        token: { kind: 'custom', definition: SERVO_TOKEN },
        count,
      },
    },
  };
}

/** CR 702.135a: the token of Afterlife, "a 1/1 white and black Spirit creature token with flying". */
const SPIRIT_TOKEN: TokenDefinition = {
  name: 'Spirit',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Spirit'],
  colors: ['W', 'B'],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
};

/**
 * CR 702.135a (Afterlife): "When this permanent is put into a graveyard from the battlefield, create N 1/1 white and black Spirit creature tokens with flying." Each instance triggers
 * separately (CR 702.135b).
 */
function afterlifeAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'dies', what: { kind: 'this' } },
    effect: { kind: 'createToken', token: { kind: 'custom', definition: SPIRIT_TOKEN }, count },
  };
}

/**
 * CR 702.46a (Soulshift): "When this permanent is put into a graveyard from the battlefield, you may return target Spirit card with mana value N or less from your graveyard to your
 * hand." Each instance triggers separately (CR 702.46b).
 */
function soulshiftAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'dies', what: { kind: 'this' } },
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: {
            zone: 'graveyard',
            subtypes: ['Spirit'],
            controller: 'you',
            manaValue: { cmp: 'atMost', value: count },
          },
        },
      },
    ],
    effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    optional: true,
  };
}

/**
 * CR 702.59a (Recover): "When a creature is put into your graveyard from the battlefield, you may pay [cost]. If you do, return this card from your graveyard to your hand.
 * Otherwise, exile this card." It functions only while the card is in a graveyard; a card that is no longer there when it resolves is a new object (CR 400.7).
 */
function recoverAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'triggered',
    functionsIn: 'graveyard',
    trigger: { kind: 'dies', what: { types: ['creature'], ownedByYou: true } },
    effect: {
      kind: 'mayPay',
      cost,
      effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
      otherwise: { kind: 'exile', objects: { kind: 'this' } },
    },
  };
}

/**
 * CR 702.43a (Modular): "When this permanent is put into a graveyard from the battlefield, you may put a +1/+1 counter on target artifact creature for each +1/+1 counter on this
 * permanent." The count is read from the permanent as it left the battlefield (CR 603.10a, 608.2h). The static half is `entersWithCounters`. Each instance works separately
 * (CR 702.43b).
 */
const MODULAR_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dies', what: { kind: 'this' } },
  targets: [
    {
      id: 't1',
      what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact', 'creature'] } },
    },
  ],
  effect: {
    kind: 'addCounters',
    objects: { kind: 'target', id: 't1' },
    counter: '+1/+1',
    count: { kind: 'countersOn', of: { kind: 'this' }, counter: '+1/+1' },
  },
  optional: true,
};

/**
 * CR 702.32a (Fading): "At the beginning of your upkeep, remove a fade counter from this permanent. If you can't, sacrifice the permanent." The counters it enters with are put by
 * `rules/enters.ts`. One ability, not two: whether a counter can be removed is read as the ability resolves (CR 608.2c), so the permanent is sacrificed on the upkeep after its last
 * counter went, and not on the one it lost it.
 */
const FADING_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'upkeep', whose: 'you' },
  effect: {
    kind: 'conditional',
    condition: {
      kind: 'amountIs',
      amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'fade' },
      compare: { cmp: 'atLeast', value: 1 },
    },
    effect: { kind: 'removeCounters', objects: { kind: 'this' }, counter: 'fade', count: 1 },
    else: { kind: 'sacrifice', objects: { kind: 'this' } },
  },
};

/**
 * CR 702.23a, 702.23b (Rampage): "Whenever this creature becomes blocked, it gets +N/+N until end of turn for each creature blocking it beyond the first." The blockers are counted as
 * the ability resolves (CR 702.23b); one blocker gives nothing. Each instance triggers separately (CR 702.23c).
 */
function rampageAbility(count: number): Ability {
  const beyondFirst = {
    kind: 'times',
    factor: count,
    of: { kind: 'minus', of: { kind: 'blockersOfTriggerSubject' }, by: 1 },
  } as const;
  return {
    kind: 'triggered',
    trigger: { kind: 'becomesBlocked', what: { kind: 'this' } },
    effect: {
      kind: 'modifyPt',
      objects: { kind: 'this' },
      power: beyondFirst,
      toughness: beyondFirst,
      duration: 'untilEndOfTurn',
    },
  };
}

/**
 * CR 702.171a (Saddle): "Saddle N" means "Tap any number of other untapped creatures you control with total power N or greater: This permanent becomes saddled until end of turn. Activate only
 * as a sorcery." The cost is the one of Crew (`tapCreatures`), whose creatures the player chooses as the ability is activated.
 */
function saddleAbility(power: number): Ability {
  return {
    kind: 'activated',
    cost: [{ kind: 'tapCreatures', totalPower: power }],
    timing: 'sorcery',
    effect: { kind: 'saddle' },
  };
}

/**
 * CR 702.112a (Renown): "When this creature deals combat damage to a player, if it isn't renowned, put N +1/+1 counters on it and it becomes renowned." The "if" is an intervening "if"
 * (CR 603.4): it holds as the creature deals the damage and again as the ability resolves. Each instance triggers separately.
 */
function renownAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
    interveningIf: { kind: 'not', term: { kind: 'thisRenowned' } },
    effect: { kind: 'renown', count },
  };
}

/** CR 702.115a (Ingest): "Whenever this creature deals combat damage to a player, that player exiles the top card of their library." */
const INGEST_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
  effect: { kind: 'exileTop', count: 1, from: { kind: 'triggerPlayer' } },
};

/**
 * CR 702.58a (Graft): "Whenever another creature enters, if this permanent has a +1/+1 counter on it, you may move a +1/+1 counter from this permanent onto that creature." The creature
 * may be anyone's. The "if" is an intervening "if" (CR 603.4): it holds as the creature enters and again as the ability resolves. The static half, "enters with N +1/+1 counters", is
 * applied by `entersWithCounters` (`rules/enters.ts`). Each instance is a separate ability (CR 702.58b).
 */
const GRAFT_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { types: ['creature'], other: true } },
  interveningIf: { kind: 'sourceHasCounter', counter: '+1/+1' },
  effect: {
    kind: 'may',
    effect: {
      kind: 'moveCounterFromThis',
      counter: '+1/+1',
      count: 1,
      to: { kind: 'triggerSubject' },
    },
  },
};

/**
 * CR 702.181a (Mobilize, issue 101): "Whenever this creature attacks, create N 1/1 red Warrior creature tokens. Those tokens enter tapped and attacking. Sacrifice them at the
 * beginning of the next end step." The tokens are made tapped, then `enterAttacking` puts them in the combat against the player the creature attacks (CR 508.4); each carries the
 * sacrifice as its own triggered ability, which is the next end step because the tokens are made in combat.
 */
function mobilizeAbility(count: number | 'power'): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'attacks', what: { kind: 'this' } },
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'createToken',
          token: { kind: 'custom', definition: MOBILIZE_TOKEN },
          count: count === 'power' ? { kind: 'powerOf', of: { kind: 'this' } } : count,
          tapped: true,
        },
        { kind: 'enterAttacking', objects: { kind: 'moved' } },
      ],
    },
  };
}

/**
 * CR 702.124j (D-490): "Partner with [name]" is also "When this permanent enters, target player may search their library for a card named [name], reveal it, put it into
 * their hand, then shuffle." The searching player is the target, who makes the choices.
 */
function partnerWithAbility(name: string): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    targets: [{ id: 'partner', what: { kind: 'player', filter: 'any' } }],
    effect: {
      kind: 'search',
      player: { kind: 'target', id: 'partner' },
      optional: true,
      filter: { named: name },
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      reveal: true,
      shuffle: true,
    },
  };
}

/**
 * CR 702.79a, 702.93a: Persist and Undying: "When this permanent is put into a graveyard from the
 * battlefield, if it had no [counter] counters on it, return it to the battlefield under its owner's
 * control with a [counter] counter on it." The "if" reads the permanent as it last existed (CR 603.10a);
 * "it" is the card it became in the graveyard, which is not there any more if it moved again (CR 400.7).
 */
function returnWithCounter(counter: string): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'dies', what: { kind: 'this' } },
    interveningIf: { kind: 'not', term: { kind: 'sourceHasCounter', counter } },
    effect: {
      kind: 'moveToZone',
      objects: { kind: 'thisCard' },
      to: 'battlefield',
      controller: 'owner',
      withCounters: { counter, count: 1 },
    },
  };
}

/**
 * CR 702.49a (Ninjutsu): "Ninjutsu [cost]" means "[Cost], Return an unblocked attacker you control to hand: Put this card onto the
 * battlefield from your hand tapped and attacking." It functions only from the hand. The return is the cost (paid by `rules/activate-bounce.ts`, which records what the creature was
 * attacking), and `enterAttacking` with `asReturned` makes the card attack that same player, planeswalker or battle.
 */
function ninjutsuAbility(cost: readonly Cost[], commander: boolean): Ability {
  return {
    kind: 'activated',
    cost: [
      ...cost,
      {
        kind: 'returnToHand',
        what: { types: ['creature'], unblocked: true },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'moveToZone', objects: { kind: 'this' }, to: 'battlefield', tapped: true },
        { kind: 'enterAttacking', objects: { kind: 'moved' }, asReturned: true },
      ],
    },
    functionsIn: 'hand',
    // CR 702.49d (Commander ninjutsu): the ability also functions while the card is in the command zone, and puts it onto the battlefield from there.
    ...(commander ? { alsoFunctionsInCommandZone: true as const } : {}),
    ninjutsu: true,
  };
}

/**
 * CR 702.29e: "[Type]cycling [cost]" means "[Cost], Discard this card: Search your library for a [type]
 * card, reveal it, and put it into your hand. Then shuffle your library." Like Cycling it functions only from
 * the hand (CR 702.29f). Finding nothing is allowed (CR 701.23b), and the library is shuffled anyway.
 */
function typecyclingAbility(filter: ObjectFilter, cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'discardThis', cycling: true }],
    effect: {
      kind: 'search',
      player: { kind: 'you' },
      filter,
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      reveal: true,
      shuffle: true,
    },
    functionsIn: 'hand',
  };
}

/**
 * CR 702.77a: "Reinforce N—[cost]" means "[Cost], Discard this card: Put N +1/+1 counters on target creature." It functions only from the hand, and is not cycling.
 */
function reinforceAbility(count: number, cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'discardThis' }],
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'addCounters', objects: { kind: 'target', id: 't1' }, counter: '+1/+1', count },
    functionsIn: 'hand',
  };
}

/**
 * CR 702.53a: "Transmute [cost]" means "[Cost], Discard this card: Search your library for a card with the same mana value as the discarded card, reveal it, put it into your hand,
 * then shuffle. Activate only as a sorcery." It functions only from the hand. The mana value is the one the card had in the hand (the discard is a cost, so the ability reads it
 * as it last was, CR 400.7, 608.2h); finding nothing is allowed (CR 701.23b) and the library is shuffled anyway. Not cycling (CR 702.29): nothing triggers "when you cycle".
 */
function transmuteAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'discardThis' }],
    effect: {
      kind: 'search',
      player: { kind: 'you' },
      filter: {
        manaValueAtMost: { kind: 'manaValueOf', of: { kind: 'this' } },
        manaValueExact: true,
      },
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      reveal: true,
      shuffle: true,
    },
    timing: 'sorcery',
    functionsIn: 'hand',
  };
}

/**
 * CR 702.107a: "Outlast [cost]" means "[Cost], {T}: Put a +1/+1 counter on this creature. Activate only as a sorcery." The {T} is the creature's own, so summoning sickness applies
 * (CR 302.6).
 */
function outlastAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'tap' }],
    effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
    timing: 'sorcery',
  };
}

/**
 * CR 702.91a: "Battle cry" means "Whenever this creature attacks, each other attacking creature gets +1/+0
 * until end of turn." The set of creatures is read as the ability resolves (CR 608.2c) and is then fixed
 * (CR 611.2c): a creature that is put onto the battlefield attacking later is not affected.
 */
const BATTLE_CRY_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  effect: {
    kind: 'modifyPt',
    objects: { kind: 'each', filter: { attacking: true, other: true } },
    power: 1,
    toughness: 0,
    duration: 'untilEndOfTurn',
  },
};

/**
 * CR 702.134a: "Mentor" means "Whenever this creature attacks, put a +1/+1 counter on target attacking
 * creature with power less than this creature's power." The target is chosen as the ability goes on the
 * stack (CR 603.3d), and checked again as it resolves (CR 608.2b): the mentor's power is read then too.
 */
const MENTOR_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { types: ['creature'], attacking: true, powerLessThanSource: true },
      },
    },
  ],
  effect: {
    kind: 'addCounters',
    objects: { kind: 'target', id: 't1' },
    counter: '+1/+1',
    count: 1,
  },
};

/**
 * CR 702.100a: "Evolve" means "Whenever a creature you control enters, if that creature's power is greater
 * than this creature's power and/or that creature's toughness is greater than this creature's toughness,
 * put a +1/+1 counter on this creature." The "if" is an intervening "if" (CR 603.4): it is true as the
 * creature enters and again as the ability resolves, reading both creatures as they are then (or as they
 * last were, CR 113.7a). The creature itself does not evolve from its own entering ("another").
 */
const EVOLVE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: {
    kind: 'entersBattlefield',
    what: { types: ['creature'], controller: 'you', other: true },
  },
  interveningIf: { kind: 'subjectGreaterPt' },
  effect: {
    kind: 'addCounters',
    objects: { kind: 'this' },
    counter: '+1/+1',
    count: 1,
    evolves: true,
  },
};

/**
 * CR 702.45a: "Bushido N" means "Whenever this creature blocks or becomes blocked, it gets +N/+N until end of
 * turn." Two triggers, as for any "A or B" trigger (`ast/types.ts`): one when it blocks, one when it becomes
 * blocked. The two events cannot both happen to one creature in one declaration, because a blocking
 * creature is not an attacker.
 */
function bushidoAbilities(count: number | 'attackingCreatures'): Ability[] {
  // "Bushido X, where X is the number of attacking creatures" (Fumiko the Lowblood): X is counted as the trigger resolves (CR 107.3, 506.4).
  const amount: Amount =
    count === 'attackingCreatures'
      ? { kind: 'countOf', filter: { types: ['creature'], attacking: true } }
      : count;
  const effect = {
    kind: 'modifyPt',
    objects: { kind: 'this' },
    power: amount,
    toughness: amount,
    duration: 'untilEndOfTurn',
  } as const;
  return [
    { kind: 'triggered', trigger: { kind: 'blocks', what: { kind: 'this' } }, effect },
    { kind: 'triggered', trigger: { kind: 'becomesBlocked', what: { kind: 'this' } }, effect },
  ];
}

/**
 * CR 702.25a, 702.25b (Flanking): "Whenever this creature becomes blocked by a creature without flanking, the blocking creature gets -1/-1 until end of turn." It triggers once for
 * each creature that blocks it (CR 509.3d), and each instance of the keyword triggers separately (the expansion is one ability for each instance of the keyword).
 */
export const FLANKING_ABILITY: Ability = {
  kind: 'triggered',
  trigger: {
    kind: 'becomesBlockedBy',
    what: { kind: 'this' },
    by: { types: ['creature'], notKeywords: ['flanking'] },
  },
  effect: {
    kind: 'modifyPt',
    objects: { kind: 'triggerSources' },
    power: -1,
    toughness: -1,
    duration: 'untilEndOfTurn',
  },
};

/**
 * CR 702.101a: "Extort" means "Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1
 * life and you gain life equal to the total life lost this way." The spell that was cast goes on the stack
 * first, so the trigger resolves before it (CR 405.5).
 */
export const EXTORT_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you' },
  effect: {
    kind: 'mayPay',
    cost: [{ kind: 'mana', symbols: ['W/B'] }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 1 },
        { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'lifeLostThisWay' } },
      ],
    },
  },
};

/**
 * CR 702.85a: "Cascade" is a triggered ability that functions only while the spell is on the stack: "When you
 * cast this spell, ...". The trigger is found when the spell is cast (`castSpell` with `self`), and goes on
 * the stack above the spell (CR 603.3b).
 */
const CASCADE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
  effect: { kind: 'cascade' },
};

/**
 * CR 702.40a: "Storm" means "When you cast this spell, copy it for each other spell that was cast before it this turn.
 * If the spell has any targets, you may choose new targets for any of the copies." Like Cascade, a triggered ability of
 * the spell that functions on the stack, found as the spell is cast (CR 603.3b); each instance triggers separately
 * (CR 702.40b). The effect reads how many spells were cast before it as it was cast (D-129).
 */
const STORM_ABILITY: Extract<Ability, { kind: 'triggered' }> = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
  effect: { kind: 'storm' },
};

/**
 * CR 702.144a: "Demonstrate" means "When you cast this spell, you may copy it and you may choose new targets for the copy. If you copy the spell, choose an opponent. That player
 * copies the spell and may choose new targets for that copy." A triggered ability of the spell that functions on the stack, found as the spell is cast (CR 603.3b). The copies are
 * copies of a spell, not cast (CR 707.10): the copy of the controller goes on the stack first and the opponent's above it, so the opponent's copy resolves first. Each instance triggers
 * separately. "If you copy the spell" is "if you do" of the `may` (CR 603.12, D-135): the opponent copies only when the controller did (D-665).
 */
const DEMONSTRATE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'may',
        effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may' },
      },
      {
        kind: 'conditional',
        condition: { kind: 'didPrevious' },
        effect: {
          kind: 'copySpell',
          spell: { kind: 'triggerSubject' },
          newTargets: 'may',
          copier: 'opponent',
        },
      },
    ],
  },
};

/**
 * CR 702.56a: "Replicate [cost]" means, besides the additional cost, "When you cast this spell, if a replicate cost
 * was paid for it, copy it for each time its replicate cost was paid. If the spell has any targets, you may choose new
 * targets for any of the copies." The intervening "if" is the `replicated` condition (CR 603.4): with no payment the
 * ability does not trigger. The cost itself is asked as the spell is cast (`rules/cast.ts`, D-129).
 */
const REPLICATE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
  interveningIf: { kind: 'replicated' },
  effect: { kind: 'replicate' },
};

/**
 * CR 702.153a: "Casualty N" means, besides the optional additional cost, "When you do, copy this spell and you may choose new targets for the copy." The sacrifice is paid as the
 * spell is cast (`rules/cast-additional.ts`), so the reflexive trigger is the spell's own "When you cast this spell" ability with the intervening "if" a casualty cost was paid
 * (CR 603.4, 603.12). One ability whatever the number of instances (CR 702.153b: each instance paid copies the spell once, which the count of creatures sacrificed gives).
 */
const CASUALTY_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
  interveningIf: { kind: 'casualtyPaid' },
  effect: {
    kind: 'copySpell',
    spell: { kind: 'triggerSubject' },
    newTargets: 'may',
    count: { kind: 'casualtyPaid' },
  },
};

/**
 * CR 702.78a: "Conspire" means, besides the optional additional cost of tapping two creatures, "When you cast this spell, if its conspire cost was paid, copy it. If the spell has any
 * targets, you may choose new targets for the copy." The tapping is paid as the spell is cast (`rules/cast-additional.ts`), so the trigger is the spell's own "When you cast this
 * spell" ability with the intervening "if" (CR 603.4). One ability whatever the number of instances (CR 702.78b: each instance copies the spell once for its own payment, which the count
 * of costs paid gives).
 */
const CONSPIRE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
  interveningIf: { kind: 'conspirePaid' },
  effect: {
    kind: 'copySpell',
    spell: { kind: 'triggerSubject' },
    newTargets: 'may',
    count: { kind: 'conspirePaid' },
  },
};

/**
 * CR 702.41a: "Affinity for [text]" means "This spell costs {1} less to cast for each [text] you control":
 * a static ability that functions on the stack (CR 113.6d), a cost reduction of the spell itself (D-095,
 * D-101). What is counted is the caster's (`controller: 'you'`), on the battlefield, as the cost is
 * determined (CR 601.2f).
 */
function affinityAbility(filter: ObjectFilter): Ability {
  return {
    kind: 'static',
    static: {
      kind: 'costReduction',
      spells: { kind: 'this' },
      amount: { kind: 'countOf', filter: { ...filter, controller: 'you' } },
    },
  };
}

/**
 * CR 702.125a: "Undaunted" means "This spell costs {1} less to cast for each opponent you have": a static ability that functions on the stack (CR 113.6d), a cost reduction of
 * the spell itself by the opponents of its caster still in the game (CR 702.125b, 102.2), counted as the cost is determined (CR 601.2f). Each instance applies (CR 702.125c).
 */
const UNDAUNTED_ABILITY: Ability = {
  kind: 'static',
  static: { kind: 'costReduction', spells: { kind: 'this' }, amount: { kind: 'opponentCount' } },
};

/**
 * CR 702.84a: "Unearth [cost]" means "[Cost]: Return this card from your graveyard to the battlefield. It gains
 * haste. Exile it at the beginning of the next end step. If it would leave the battlefield, exile it instead of
 * putting it anywhere else. Activate only as a sorcery." It functions only from the graveyard; the `unearth`
 * effect returns the card and creates what follows (`rules/effects.ts`, `rules/derive-alt.ts`, D-124).
 */
function unearthAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost,
    effect: { kind: 'unearth' },
    timing: 'sorcery',
    functionsIn: 'graveyard',
  };
}

/**
 * CR 702.141a: "Encore [cost]" means "[Cost], Exile this card from your graveyard: For each opponent, create a token that's a copy of this card that
 * attacks that opponent this turn if able. The tokens gain haste. Sacrifice them at the beginning of the next end step. Activate only as a sorcery."
 * It functions only from the graveyard; the card is exiled as a cost and the `encore` effect reads it from its last-known information
 * (`rules/effects.ts`, `rules/encore.ts`, D-185).
 */
function encoreAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'exileThis' }],
    effect: { kind: 'encore' },
    timing: 'sorcery',
    functionsIn: 'graveyard',
  };
}

/**
 * CR 702.97a: "Scavenge [cost]" means "[Cost], Exile this card from your graveyard: Put a number of +1/+1 counters equal to the power of the card you exiled on target creature.
 * Activate only as a sorcery." It functions only from the graveyard; the card is exiled as a cost and the number is the power it last had there (CR 608.2h, 113.7a: `powerOf` reads
 * last-known information of an object that left).
 */
function scavengeAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'exileThis' }],
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: {
      kind: 'addCounters',
      objects: { kind: 'target', id: 't1' },
      counter: '+1/+1',
      count: { kind: 'powerOf', of: { kind: 'this' } },
    },
    timing: 'sorcery',
    functionsIn: 'graveyard',
  };
}

/**
 * CR 702.129a: "Eternalize [cost]" means "[Cost], Exile this card from your graveyard: Create a token that's a copy of this card, except it's black, it's 4/4, it has no mana
 * cost, and it's a Zombie in addition to its other types. Activate only as a sorcery." It functions only from the graveyard; the card is exiled as a cost and the copy is made
 * from its last-known information (CR 608.2h, `tokenDefinitionOf`). The exceptions are part of the copiable values (CR 707.9b), and a characteristic-defining power or toughness
 * of the card is not copied (CR 707.9d). D-384.
 */
function eternalizeAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'exileThis' }],
    effect: {
      kind: 'createToken',
      token: {
        kind: 'copyOf',
        object: { kind: 'this' },
        setColors: ['B'],
        setPt: { power: 4, toughness: 4 },
        noManaCost: true,
        addSubtypes: ['Zombie'],
      },
      count: 1,
    },
    timing: 'sorcery',
    functionsIn: 'graveyard',
  };
}

/**
 * CR 702.128a: "Embalm [cost]" means "[Cost], Exile this card from your graveyard: Create a token that's a copy of this card, except it's white, it has no mana cost, and it's a
 * Zombie in addition to its other types. Activate only as a sorcery." The token is "embalmed" (CR 702.128b), which `embalmed` records for what its own replacement effects read.
 */
function embalmAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'activated',
    cost: [...cost, { kind: 'exileThis' }],
    effect: {
      kind: 'createToken',
      token: {
        kind: 'copyOf',
        object: { kind: 'this' },
        setColors: ['W'],
        noManaCost: true,
        addSubtypes: ['Zombie'],
        embalmed: true,
      },
      count: 1,
    },
    timing: 'sorcery',
    functionsIn: 'graveyard',
  };
}

/**
 * CR 702.30a: "Echo [cost]" means "At the beginning of your upkeep, if this permanent came under your control since
 * the beginning of your last upkeep, sacrifice it unless you pay [cost]." The condition is checked as the ability
 * triggers and again as it resolves (CR 603.4); the payment is the question of "unless you pay" (CR 118.12a,
 * `rules/pay-unless.ts`), asked as the ability resolves, and not paying (or being unable to, CR 118.3) sacrifices
 * the permanent. Each instance triggers on its own (the printed instances are separate abilities).
 */
function echoAbility(cost: readonly Cost[]): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    interveningIf: { kind: 'cameUnderControlSinceLastUpkeep' },
    effect: {
      kind: 'unlessPays',
      player: { kind: 'you' },
      cost,
      effect: { kind: 'sacrifice', objects: { kind: 'this' } },
      upkeep: 'echo',
    },
  };
}

/**
 * CR 702.24a: "Cumulative upkeep [cost]" means "At the beginning of your upkeep, if this permanent is on the
 * battlefield, put an age counter on this permanent. Then you may pay [cost] for each age counter on it. If you
 * don't, sacrifice it." The effect (`rules/effects.ts`) checks that the permanent is still there as it resolves; two
 * instances each count all the age counters there are when they resolve (CR 702.24b).
 */
function cumulativeUpkeepAbility(
  cost: readonly Cost[],
  flipCoin?: true,
  graveyardPairs?: true,
): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    effect: {
      kind: 'cumulativeUpkeep',
      cost,
      ...(flipCoin === true ? { flipCoin } : {}),
      ...(graveyardPairs === true ? { graveyardPairs } : {}),
    },
  };
}

/**
 * CR 702.174a, 702.174b, 702.174e: "Gift a card" (and every other gift, `rules/gift-effect.ts`) of a permanent means "When this permanent enters, if its gift cost was paid,
 * the chosen player draws a card." (An instant or sorcery has no permanent to carry it: the same effect happens as the spell
 * resolves, before its other effects, `rules/stack.ts`, CR 702.174j.) The condition is checked as it triggers and as it resolves
 * (CR 603.4); the permanent remembers the chosen player (`GameObject.giftTo`).
 */
function giftAbility(gift: Extract<Keyword, { kind: 'gift' }>['gift']): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    interveningIf: { kind: 'giftPromised' },
    effect: effectForGift(gift),
    // CR 702.174c: its resolution is the giving of the gift ("whenever you give a gift").
    giftAbility: true,
  };
}

/**
 * CR 702.175a (Offspring), the trigger half: "When this permanent enters, if its offspring cost was paid, create a token that's a copy of it, except it's 1/1." The condition is
 * checked as it triggers and as it resolves (CR 603.4) and the permanent remembers the payment (`GameObject.offspringPaid`). The token copies the copiable values of the
 * permanent (CR 707.2), from its last-known information when it has left (CR 608.2h); "1/1" is part of the copiable values of the token (CR 707.9b). The cost half is asked as
 * the spell is cast (`rules/cast-offspring.ts`).
 */
export const OFFSPRING_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  interveningIf: { kind: 'offspringPaid' },
  effect: {
    kind: 'createToken',
    token: { kind: 'copyOf', object: { kind: 'this' }, setPt: { power: 1, toughness: 1 } },
    count: 1,
  },
};

/**
 * CR 702.157a (Squad), the trigger half: "When this creature enters, if its squad cost was paid, create a token that's a copy of it for each time its squad cost was paid." The
 * condition is checked as it triggers and as it resolves (CR 603.4), from the permanent's own count or its last-known information (`timesSquadPaid`); the tokens are created
 * together. The cost half is asked as the spell is cast (`rules/cast.ts`, `toSquad`). A token is not cast, so a token copy of the creature makes no more.
 */
export const SQUAD_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  interveningIf: {
    kind: 'amountIs',
    amount: { kind: 'timesSquadPaid' },
    compare: { cmp: 'atLeast', value: 1 },
  },
  effect: {
    kind: 'createToken',
    token: { kind: 'copyOf', object: { kind: 'this' } },
    count: { kind: 'timesSquadPaid' },
  },
};

/** CR 702.92a: the token of Living weapon, "a 0/0 black Phyrexian Germ creature token". */
const GERM_TOKEN: TokenDefinition = {
  name: 'Phyrexian Germ',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Phyrexian', 'Germ'],
  colors: ['B'],
  power: 0,
  toughness: 0,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

/**
 * CR 702.92a (Living weapon, D-139): "When this Equipment enters, create a 0/0 black Phyrexian Germ creature token, then attach this
 * Equipment to it." One resolution: the token and the attachment are made before state-based actions are checked (CR 704.3), so the
 * 0/0 Germ already has the +N/+N of the Equipment when they are, and lives if that makes it at least 1 toughness (CR 704.5f).
 */
const LIVING_WEAPON_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'createToken', token: { kind: 'custom', definition: GERM_TOKEN }, count: 1 },
      { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
    ],
  },
};

/**
 * CR 702.75a (Hideaway, D-145): "When this permanent enters, look at the top N cards of your library. Exile one of them face down and put the
 * rest on the bottom of your library in a random order." The card exiled is remembered by the permanent (`linkedExile`) and its controller may look
 * at it (`GameObject.hideaway`): the `lookAtTop` that takes one card into exile face down, a card that must be taken when any is in the library.
 */
function hideawayAbility(count: number): Ability {
  return {
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    effect: {
      kind: 'lookAtTop',
      count,
      take: { filter: {}, max: 1, min: 1, to: 'exileFaceDown' },
      rest: 'bottomRandom',
    },
  };
}

/**
 * CR 702.63a, 702.63b (Vanishing): "At the beginning of your upkeep, if this permanent has a time counter on it, remove a time counter from it." The counters it enters with are put by
 * `rules/enters.ts`. The condition is checked as the ability triggers and again as it resolves (CR 603.4).
 */
const VANISHING_UPKEEP_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'upkeep', whose: 'you' },
  interveningIf: {
    kind: 'amountIs',
    amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'time' },
    compare: { cmp: 'atLeast', value: 1 },
  },
  effect: { kind: 'removeCounters', objects: { kind: 'this' }, counter: 'time', count: 1 },
};

/** CR 702.63a: "When the last time counter is removed from this permanent, sacrifice it." It triggers on any removal of the last one, not only the upkeep's. */
const VANISHING_SACRIFICE_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'lastCounterRemoved', what: { kind: 'this' }, counter: 'time' },
  effect: { kind: 'sacrifice', objects: { kind: 'this' } },
};

const HERO_TOKEN: TokenDefinition = {
  name: 'Hero',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Hero'],
  colors: [],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

/**
 * CR 702.182a (Job select, D-206): "When this Equipment enters, create a 1/1 colorless Hero creature token, then attach this Equipment to it." One
 * resolution, as Living weapon's: the token and the attachment are made before state-based actions are checked (CR 704.3).
 */
const JOB_SELECT_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'createToken', token: { kind: 'custom', definition: HERO_TOKEN }, count: 1 },
      { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
    ],
  },
};

/**
 * CR 702.72a, 702.72b, 607.2k (Champion): the two linked abilities. "Sacrifice it unless you exile another [object] you control": the exile is a choice the player may decline
 * (`moveToZone` with `linked` remembers the card on the permanent), and the permanent is sacrificed when nothing went to exile. A permanent that has left the battlefield
 * remembers nothing and is not sacrificed. The second returns what it remembers, read from the last-known information of the permanent that left (CR 603.10a), under its
 * owner's control.
 */
function championAbilities(filter: ObjectFilter): Ability[] {
  return [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: { ...filter, zone: 'battlefield', controller: 'you', other: true },
              optional: true,
            },
            to: 'exile',
            linked: true,
          },
          {
            kind: 'conditional',
            // "Unless you exile": nothing was exiled by the choice before (CR 608.2c).
            condition: { kind: 'not', term: { kind: 'didPrevious' } },
            effect: { kind: 'sacrifice', objects: { kind: 'this' } },
          },
        ],
      },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile' },
        to: 'battlefield',
        controller: 'owner',
      },
    },
  ];
}

/**
 * CR 702.110a (Exploit; the rules text was not available to check the number): "When this creature enters, you may sacrifice a creature." The creature may sacrifice itself; what is
 * sacrificed is exploited by this creature (CR 702.110b), which its "When this creature exploits a creature" abilities read.
 */
const EXPLOIT_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'may',
    effect: {
      kind: 'sacrifice',
      objects: {
        kind: 'choose',
        filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
      },
      exploit: true,
    },
  },
};

/**
 * CR 702.156a (Ravenous; the number was not checked against the repository's CR text): "When this permanent enters, if X is 5 or more, draw a card." The X is the one of the spell
 * the permanent came from (CR 107.3m), read by `xAtLeast` as the trigger event happens and again as it resolves (CR 603.4). The counters are put on by `entersWithCounters`.
 */
const RAVENOUS_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  interveningIf: { kind: 'xAtLeast', value: 5 },
  effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
};

const REBEL_TOKEN: TokenDefinition = {
  name: 'Rebel',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Rebel'],
  colors: ['R'],
  power: 2,
  toughness: 2,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

/**
 * CR 702.163a (For Mirrodin!): "When this Equipment enters, create a 2/2 red Rebel creature token, then attach this to it." One resolution,
 * as Living weapon's: the token and the attachment are made together.
 */
const FOR_MIRRODIN_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'createToken', token: { kind: 'custom', definition: REBEL_TOKEN }, count: 1 },
      { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
    ],
  },
};

export function expansionOf(ability: Ability): Ability[] {
  if (ability.kind !== 'keyword') return [];
  switch (ability.keyword.kind) {
    case 'cycling':
      return [
        {
          kind: 'activated',
          cost: [...ability.keyword.cost, { kind: 'discardThis', cycling: true }],
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          functionsIn: 'hand',
        },
      ];
    case 'equip':
      return [
        equipAbility(
          ability.keyword.cost,
          ability.keyword.restriction,
          ability.keyword.costReducedIf,
          ability.keyword.costReducedByTargetPower,
          ability.keyword.costReducedByTargetColors,
        ),
        // CR 702.6a, 702.6d (Gavel of the Righteous): "Equip—Pay {3} or remove a counter from ~": the other way to pay is another equip ability, the player picks by activating it.
        ...(ability.keyword.orCost === undefined
          ? []
          : [equipAbility(ability.keyword.orCost, ability.keyword.restriction)]),
      ];
    case 'fortify':
      return [fortifyAbility(ability.keyword.cost)];
    case 'reinforce':
      return [reinforceAbility(ability.keyword.count, ability.keyword.cost)];
    case 'reconfigure':
      return [
        ...reconfigureAbilities(ability.keyword.cost),
        // CR 702.151a, 601.2b: "Reconfigure—Pay {2} or {E}{E}{E}.": the other way to pay is the same two abilities with that cost, the player picks by activating one.
        ...(ability.keyword.orCost === undefined
          ? []
          : reconfigureAbilities(ability.keyword.orCost)),
      ];
    case 'levelUp':
      return [levelUpAbility(ability.keyword.cost)];
    case 'prowess':
      return [PROWESS_ABILITY];
    case 'ward':
      return [wardAbility(ability.keyword.cost)];
    case 'crew':
      return [crewAbility(ability.keyword.power)];
    case 'station':
      return [STATION_ABILITY];
    case 'exalted':
      return [EXALTED_ABILITY];
    case 'soulbond':
      // CR 702.95a (D-286): "Soulbond is a keyword that represents two triggered abilities."
      return [SOULBOND_ENTERS_ABILITY, SOULBOND_OTHER_ENTERS_ABILITY];
    case 'annihilator':
      return [annihilatorAbility(ability.keyword.count)];
    case 'firebending':
      return [firebendingAbility(ability.keyword.count)];
    case 'afflict':
      return [afflictAbility(ability.keyword.count)];
    // CR 702.52a (issue 102): a replacement of the draw read from the graveyard (`rules/dredge.ts`), not an ability the permanent has.
    case 'dredge':
      return [];
    case 'mobilize':
      return [mobilizeAbility(ability.keyword.count)];
    case 'fabricate':
      return [fabricateAbility(ability.keyword.count)];
    case 'afterlife':
      return [afterlifeAbility(ability.keyword.count)];
    case 'soulshift':
      return [soulshiftAbility(ability.keyword.count)];
    case 'recover':
      return [recoverAbility(ability.keyword.cost)];
    case 'modular':
      return [MODULAR_ABILITY];
    case 'fading':
      return [FADING_ABILITY];
    case 'rampage':
      return [rampageAbility(ability.keyword.count)];
    case 'ingest':
      return [INGEST_ABILITY];
    case 'renown':
      return [renownAbility(ability.keyword.count)];
    case 'saddle':
      return [saddleAbility(ability.keyword.power)];
    case 'graft':
      return [GRAFT_ABILITY];
    // CR 702.54a (issue 115): a static ability applied as the permanent enters (`rules/enters-group.ts`), no ability of its own.
    case 'bloodthirst':
      return [];
    case 'partnerWith':
      // CR 702.124j (D-490): the second of the two abilities "Partner with [name]" represents.
      return [partnerWithAbility(ability.keyword.name)];
    case 'persist':
      return [returnWithCounter('-1/-1')];
    case 'undying':
      return [returnWithCounter('+1/+1')];
    case 'ninjutsu':
      return [ninjutsuAbility(ability.keyword.cost, ability.keyword.commander === true)];
    case 'typecycling':
      return [typecyclingAbility(ability.keyword.filter, ability.keyword.cost)];
    case 'transmute':
      return [transmuteAbility(ability.keyword.cost)];
    case 'outlast':
      return [outlastAbility(ability.keyword.cost)];
    case 'battleCry':
      return [BATTLE_CRY_ABILITY];
    case 'mentor':
      return [MENTOR_ABILITY];
    case 'evolve':
      return [EVOLVE_ABILITY];
    case 'bushido':
      return bushidoAbilities(ability.keyword.count);
    case 'flanking':
      return [FLANKING_ABILITY];
    case 'extort':
      return [EXTORT_ABILITY];
    case 'cascade':
      return [CASCADE_ABILITY];
    case 'demonstrate':
      return [DEMONSTRATE_ABILITY];
    case 'storm':
      return [STORM_ABILITY];
    case 'gravestorm':
      return [{ ...STORM_ABILITY, effect: { kind: 'storm', gravestorm: true } }];
    case 'replicate':
      return [REPLICATE_ABILITY];
    case 'casualty':
      return [CASUALTY_ABILITY];
    case 'conspire':
      return [CONSPIRE_ABILITY];
    case 'squad':
      return [SQUAD_ABILITY];
    case 'unearth':
      return [unearthAbility(ability.keyword.cost)];
    case 'encore':
      return [encoreAbility(ability.keyword.cost)];
    case 'scavenge':
      return [scavengeAbility(ability.keyword.cost)];
    case 'eternalize':
      return [eternalizeAbility(ability.keyword.cost)];
    case 'embalm':
      return [embalmAbility(ability.keyword.cost)];
    case 'affinity':
      return [affinityAbility(ability.keyword.filter)];
    // CR 702.48a (Offering): read where the spell is cast (`rules/offering.ts`), not an ability that derive writes.
    case 'offering':
      return [];
    case 'undaunted':
      return [UNDAUNTED_ABILITY];
    case 'echo':
      return [echoAbility(ability.keyword.cost)];
    case 'cumulativeUpkeep':
      return [
        cumulativeUpkeepAbility(
          ability.keyword.cost,
          ability.keyword.flipCoin,
          ability.keyword.graveyardPairs,
        ),
      ];
    case 'gift':
      return [giftAbility(ability.keyword.gift)];
    case 'offspring':
      return [OFFSPRING_ABILITY];
    case 'livingWeapon':
      return [LIVING_WEAPON_ABILITY];
    case 'jobSelect':
      return [JOB_SELECT_ABILITY];
    case 'forMirrodin':
      return [FOR_MIRRODIN_ABILITY];
    case 'exploit':
      return [EXPLOIT_ABILITY];
    case 'champion':
      return championAbilities(ability.keyword.filter);
    case 'ravenous':
      return [RAVENOUS_ABILITY];
    case 'hideaway':
      return [hideawayAbility(ability.keyword.count)];
    case 'vanishing':
      return [VANISHING_UPKEEP_ABILITY, VANISHING_SACRIFICE_ABILITY];
    case 'dethrone':
      return [DETHRONE_ABILITY];
    case 'melee':
      return [MELEE_ABILITY];
    case 'training':
      return [TRAINING_ABILITY];
    case 'enlist':
      return [ENLIST_ABILITY];
    case 'decayed':
      return [DECAYED_ABILITY];
    case 'myriad':
      return [MYRIAD_ABILITY];
    case 'unleash':
      return [UNLEASH_ABILITY];
    default:
      return [];
  }
}

const expansions = new WeakMap<readonly Ability[], readonly Ability[]>();

/**
 * The printed abilities followed by the abilities their keywords stand for. The list is the printed abilities of a card face or of a
 * token, which are never changed, so the expansion is made once for each list, by its identity.
 */
/**
 * CR 702.165a, 702.165c, 702.165d (D-230): "When this creature enters, put N +1/+1 counters on target creature. If that's another creature, it also gains the non-backup abilities
 * of this creature printed below this one until end of turn." The abilities granted are the keyword, triggered, activated and mana abilities printed after the keyword (a static
 * ability is not granted by an effect here), read as the ability is put on the stack, so they are written into the ability itself.
 */
function backupAbility(count: number, below: readonly Ability[]): Ability {
  const granted = below.filter(
    (a) =>
      (a.kind === 'keyword' && a.keyword.kind !== 'backup') ||
      a.kind === 'triggered' ||
      a.kind === 'activated' ||
      a.kind === 'mana',
  );
  return {
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    targets: [
      {
        id: 'backup',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'addCounters',
          objects: { kind: 'target', id: 'backup' },
          counter: '+1/+1',
          count,
        },
        ...(granted.length === 0
          ? []
          : [
              {
                kind: 'conditional' as const,
                condition: {
                  kind: 'objectMatches' as const,
                  of: { kind: 'target' as const, id: 'backup' },
                  filter: { other: true as const },
                },
                effect: {
                  kind: 'grantAbility' as const,
                  objects: { kind: 'target' as const, id: 'backup' },
                  abilities: granted,
                  duration: 'untilEndOfTurn' as const,
                },
              },
            ]),
      ],
    },
  };
}

export function expandKeywords(abilities: readonly Ability[]): readonly Ability[] {
  let known = expansions.get(abilities);
  if (known === undefined) {
    const expanded = abilities.flatMap((a, i) =>
      // CR 702.165a (D-230): Backup grants the non-backup abilities printed below it, so its expansion reads the abilities after it.
      a.kind === 'keyword' && a.keyword.kind === 'backup'
        ? [backupAbility(a.keyword.count, abilities.slice(i + 1))]
        : expansionOf(a),
    );
    known = expanded.length === 0 ? abilities : [...abilities, ...expanded];
    expansions.set(abilities, known);
  }
  return known;
}
