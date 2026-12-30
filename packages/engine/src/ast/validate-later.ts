/**
 * Validation of the "cast later" family (D-128): the delayed triggered ability an effect creates (CR 603.7) and,
 * further down, Suspend, Madness and Foretell. Self-contained (it reads only `validate-base`), so
 * `validate-parts.ts` can call it.
 */
import { type Amount, type Cost, type Effect, TRIGGER_STEPS } from './types';
import { isCount, isOneOf, issue, kindOf, type Out } from './validate-base';

type Delayed = Extract<Effect, { kind: 'delayedTrigger' }>;

/** The player selectors a delayed effect may use: they name players, never an object that may be gone. */
const DELAYED_PLAYERS = ['you', 'eachPlayer', 'eachOpponent'];

/**
 * CR 603.7: what a delayed triggered ability may do is a player-only effect with a fixed amount (`draw`,
 * `gainLife`, `loseLife`): the spell that creates it is gone when it triggers (CR 603.7c), so nothing in it may
 * name an object, a target or an X.
 */
export function checkDelayedTrigger(
  e: Delayed,
  path: string,
  out: Out,
  exiledAvailable = false,
  diesTrigger = false,
  auraDiesTrigger = false,
  thisWayAvailable = false,
  graveyardCardTrigger = false,
  returnedToHandAvailable = false,
): void {
  if (!isOneOf(e.at?.step, [...TRIGGER_STEPS, 'nextMain', 'nextMainThisTurn'])) {
    issue(out, `${path}.at.step`, `unknown step ${JSON.stringify(e.at?.step)}`);
  }
  if (!isOneOf(e.at?.whose, ['you', 'each', 'owner'])) {
    issue(
      out,
      `${path}.at.whose`,
      "a delayed trigger waits for the turn of 'you', of 'each' player or of the 'owner' of the cards moved",
    );
  }
  const inner = e.effect;
  const kind = kindOf(inner);
  // CR 603.7, 603.7c (The Eternal Wanderer): "Return that card to the battlefield under its owner's control at the beginning of that player's next end step": the end step of the owner of
  // the card the exile before it moved, so only a return of `moved` onto the battlefield at the end step.
  if (e.at?.whose === 'owner') {
    const move = inner as Extract<Effect, { kind: 'moveToZone' }>;
    if (
      !exiledAvailable ||
      e.at.step !== 'endStep' ||
      kind !== 'moveToZone' ||
      move.to !== 'battlefield' ||
      kindOf(move.objects) !== 'moved' ||
      move.attachTo !== undefined
    ) {
      issue(
        out,
        `${path}.at.whose`,
        "a delayed trigger of the 'owner' returns the cards an effect before it exiled to the battlefield at the end step",
      );
    }
  }
  // D-205 (CR 603.7c, 400.7j): "return it to the battlefield under its owner's control at the beginning of the next end step", about the object an
  // earlier effect of the same sequence exiled (`moved`), as it is when the ability is created. Only onto the battlefield and only that object.
  // D-284 (CR 603.7c, 400.7, 603.10a): in a "dies" trigger, "return it to the battlefield ... at the beginning of your next upkeep" is about the card
  // the creature became in the graveyard (`triggerCard`), as it is when the ability is created and only if it is still there when it triggers.
  // D-459 (CR 603.7c, 400.7j): "Exile it at the beginning of the next end step", about the permanents an earlier effect of the same sequence put onto the
  // battlefield (`moved`), as they are when the ability is created.
  // Sauron, the Necromancer (CR 701.54e, 603.7c): "At the beginning of the next end step, exile that token unless ~ is your Ring-bearer": the same plain exile, run only when the permanent with
  // the ability is not the controller's Ring-bearer as the delayed ability resolves.
  if (kind === 'conditional') {
    const conditional = inner as Extract<Effect, { kind: 'conditional' }>;
    const c = conditional.condition;
    if (
      c?.kind !== 'not' ||
      c.term?.kind !== 'thisIsRingBearer' ||
      conditional.else !== undefined ||
      kindOf(conditional.effect) !== 'exile'
    ) {
      issue(
        out,
        `${path}.effect`,
        "a delayed conditional exiles the objects of an effect before it unless the permanent is the controller's Ring-bearer (not thisIsRingBearer)",
      );
      return;
    }
    checkDelayedTrigger({ ...e, effect: conditional.effect }, path, out, exiledAvailable);
    return;
  }
  // CR 603.7c, 608.2g (Power Pack): "At the beginning of your next upkeep, you may cast that card without paying its mana cost", about the card an earlier effect of the same sequence exiled
  // (`moved`, bound as the ability is created); "If that spell would be put into your graveyard, exile it instead" is `exileInstead`. Nothing else of a cast is carried over.
  if (kind === 'castFree') {
    const cast = inner as Extract<Effect, { kind: 'castFree' }>;
    if (
      !exiledAvailable ||
      kindOf(cast.objects) !== 'moved' ||
      (cast.exileInstead !== undefined && cast.exileInstead !== true) ||
      Object.keys(cast).some((k) => !['kind', 'objects', 'exileInstead'].includes(k))
    ) {
      issue(
        out,
        `${path}.effect`,
        "a delayed cast names the card an effect before it exiled ('moved'), with exileInstead only",
      );
    }
    return;
  }
  // The Eagles Are Coming! (CR 603.7c, 608.2c, 111.7): "At the beginning of the next upkeep, create a 4/4 ... token for each creature returned to your hand this way": a plain creation of
  // tokens by the controller whose number is what a `moveToZone` before it put into a hand (`thisWay` `returnedToHand`), fixed as the delayed ability is created.
  if (kind === 'createToken') {
    const make = inner as Extract<Effect, { kind: 'createToken' }>;
    const counted =
      typeof make.count === 'object' &&
      make.count !== null &&
      make.count.kind === 'thisWay' &&
      make.count.what === 'returnedToHand';
    if (
      !returnedToHandAvailable ||
      !counted ||
      Object.keys(make).some((k) => !['kind', 'token', 'count'].includes(k))
    ) {
      issue(
        out,
        `${path}.effect`,
        'a delayed creation of tokens makes as many as the objects an effect before it returned to a hand (thisWay returnedToHand), with nothing else',
      );
    }
    return;
  }
  // Scattering Stroke (CR 603.7c, 608.2h): "at the beginning of your next main phase, you may add an amount of {C} equal to that spell's mana value": the number is read as the
  // delayed ability is created (the spell is gone when it triggers) and carried into it.
  if (kind === 'may' && isManaOfTargetValue((inner as Extract<Effect, { kind: 'may' }>).effect)) {
    return;
  }
  if (kind === 'exile') {
    const exile = inner as Extract<Effect, { kind: 'exile' }>;
    // Arcane Artisan (CR 603.7, 607.2a): "exile all tokens created with it at the beginning of the next end step": the tokens the permanent created, found as the ability resolves.
    if (kindOf(exile.objects) === 'createdWithThis') {
      if (exile.linked !== undefined || exile.until !== undefined) {
        issue(out, `${path}.effect`, 'a delayed exile is a plain exile');
      }
      return;
    }
    if (!exiledAvailable || kindOf(exile.objects) !== 'moved') {
      issue(
        out,
        `${path}.effect.objects`,
        "a delayed exile names the objects an effect before it moved: 'moved' after a move",
      );
    }
    if (exile.linked !== undefined || exile.until !== undefined) {
      issue(out, `${path}.effect`, 'a delayed exile is a plain exile');
    }
    return;
  }
  // CR 603.7c, 118.12a, 701.21a (Ashling, the Limitless): "At the beginning of your next end step, sacrifice it unless you pay {W}{U}{B}{R}{G}", about the permanents an earlier effect of the
  // same sequence made (`moved`, bound as the ability is created): its controller pays a mana cost, or the permanents are sacrificed. Satya, Aetherflux Genius (CR 107.14, 608.2c):
  // energy, a number of it or "an amount of {E} equal to its mana value", the mana value of those permanents (`moved`, carried to the delayed ability) as it resolves.
  if (kind === 'unlessPays') {
    const unless = inner as Extract<Effect, { kind: 'unlessPays' }>;
    const sacrifice = unless.effect;
    // Pact of Negation (CR 603.7, 118.12a, 104.3a): "At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game.": its controller pays a mana cost or loses the game.
    if (kindOf(sacrifice) === 'loseGame') {
      const loses = sacrifice as Extract<Effect, { kind: 'loseGame' }>;
      if (
        loses.player?.kind !== 'you' ||
        unless.player?.kind !== 'you' ||
        unless.optional !== undefined ||
        unless.upkeep !== undefined ||
        !Array.isArray(unless.cost) ||
        unless.cost.length === 0 ||
        !unless.cost.every((c) => c?.kind === 'mana')
      ) {
        issue(
          out,
          `${path}.effect`,
          'a delayed payment or loss of the game has its controller pay a mana cost or lose the game',
        );
      }
      return;
    }
    const payable = (c: Cost | undefined): boolean =>
      c?.kind === 'mana' ||
      c?.kind === 'energy' ||
      (c?.kind === 'energyAmount' &&
        typeof c.amount === 'object' &&
        c.amount !== null &&
        c.amount.kind === 'manaValueOf' &&
        kindOf(c.amount.of) === 'moved');
    if (
      !exiledAvailable ||
      kindOf(sacrifice) !== 'sacrifice' ||
      kindOf((sacrifice as Extract<Effect, { kind: 'sacrifice' }>).objects) !== 'moved' ||
      (sacrifice as Extract<Effect, { kind: 'sacrifice' }>).byController !== undefined ||
      (sacrifice as Extract<Effect, { kind: 'sacrifice' }>).player !== undefined ||
      unless.player?.kind !== 'you' ||
      unless.optional !== undefined ||
      unless.upkeep !== undefined ||
      !Array.isArray(unless.cost) ||
      unless.cost.length === 0 ||
      !unless.cost.every(payable)
    ) {
      issue(
        out,
        `${path}.effect`,
        "a delayed 'unless pays' has its controller pay a mana or energy cost or sacrifice the objects an effect before it made ('moved')",
      );
    }
    return;
  }
  // D-639 (CR 603.7c, 701.21a): "Sacrifice it / those tokens at the beginning of the next end step", about the permanents an earlier effect of the same sequence made (`moved`: the
  // tokens of `createToken`, `createCopies` or `populate`), as they are when the ability is created; sacrificed by the controller of the ability.
  if (kind === 'sacrifice') {
    const sacrifice = inner as Extract<Effect, { kind: 'sacrifice' }>;
    // Depthshaker Titan (CR 603.7c): "Sacrifice them at the beginning of the next end step" after "any number of target ... become ...": the targets of the spell or ability (the slot is
    // checked where the effect is, as any `target` selector is).
    const ofTarget = kindOf(sacrifice.objects) === 'target';
    // Dragon Whelp (CR 603.7c): "sacrifice this creature at the beginning of the next end step": the source itself, bound as the ability is created.
    const ofItself = kindOf(sacrifice.objects) === 'this';
    if (!ofTarget && !ofItself && (!exiledAvailable || kindOf(sacrifice.objects) !== 'moved')) {
      issue(
        out,
        `${path}.effect.objects`,
        "a delayed sacrifice names the source, the objects an effect before it made ('moved' after a token is created) or the targets of the ability",
      );
    }
    // Cauldron Dance (CR 603.7c, 701.21a): "Its controller sacrifices it at the beginning of the next end step": `byController` of what was put (`moved`).
    const theirs = sacrifice.byController === true && kindOf(sacrifice.objects) === 'moved';
    if ((sacrifice.byController !== undefined && !theirs) || sacrifice.player !== undefined) {
      issue(out, `${path}.effect`, 'a delayed sacrifice is a plain sacrifice of those objects');
    }
    return;
  }
  // Foe-Razer Regent (CR 603.7c, 122.6): "Whenever a creature you control fights, put two +1/+1 counters on it at the beginning of the next end step": counters of a fixed number on the
  // permanent the trigger is about (`triggerSubject`), bound as the ability is created (the trigger's own scope checks that the subject exists).
  if (kind === 'addCounters') {
    const add = inner as Extract<Effect, { kind: 'addCounters' }>;
    // Wicker Warcrawler (CR 603.7c, 122.1): "put a -1/-1 counter on it at end of combat", about the permanent with the ability (`this`), bound as the ability is created.
    if (
      (kindOf(add.objects) !== 'triggerSubject' && kindOf(add.objects) !== 'this') ||
      typeof add.counter !== 'string' ||
      add.counter === '' ||
      !isCount(add.count) ||
      add.counterOfTrigger !== undefined ||
      add.perController !== undefined ||
      add.perObject !== undefined
    ) {
      issue(
        out,
        `${path}.effect`,
        'a delayed counter effect puts a fixed number of counters on the permanent the trigger is about (triggerSubject) or the permanent with the ability (this)',
      );
    }
    return;
  }
  // Clockwork Beetle (CR 603.7c, 122.1): "remove a +1/+1 counter from it at end of combat", a fixed number of counters of one kind from the permanent with the ability (`this`), bound as the
  // ability is created.
  if (kind === 'removeCounters') {
    const remove = inner as Extract<Effect, { kind: 'removeCounters' }>;
    if (
      kindOf(remove.objects) !== 'this' ||
      typeof remove.counter !== 'string' ||
      remove.counter === '' ||
      !isCount(remove.count) ||
      remove.counterKind !== undefined
    ) {
      issue(
        out,
        `${path}.effect`,
        'a delayed counter removal takes a fixed number of counters of one kind from the permanent with the ability (this)',
      );
    }
    return;
  }
  // Gorgon Recluse (CR 603.7c, 701.8): "Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat": the creature the trigger names, the other
  // creature of the combat (`triggerSources`) or the permanent the event is about (`triggerSubject`), bound as the ability is created (the trigger's own scope checks that it exists).
  if (kind === 'destroy') {
    const objects = kindOf((inner as Extract<Effect, { kind: 'destroy' }>).objects);
    if (
      objects !== 'triggerSubject' &&
      objects !== 'triggerSources' &&
      objects !== 'triggerDamagedObject'
    ) {
      issue(
        out,
        `${path}.effect.objects`,
        'a delayed destroy names the creature the trigger is about (triggerSubject), the other creature of the combat (triggerSources) or the creature its combat damage was dealt to (triggerDamagedObject)',
      );
    }
    return;
  }
  // Archangel Avacyn (CR 603.7c, 701.27a): "transform ~ at the beginning of the next upkeep", about the permanent that has the ability.
  if (kind === 'transform') {
    if (kindOf((inner as Extract<Effect, { kind: 'transform' }>).objects) !== 'this') {
      issue(
        out,
        `${path}.effect.objects`,
        'a delayed transform names the permanent with the ability (this)',
      );
    }
    return;
  }
  // Vronos, Masked Inquisitor (CR 603.7c, 702.26a): "... phase out at the beginning of the next end step", about the targets of the ability as they are when it is created.
  if (kind === 'phaseOut') {
    if (kindOf((inner as Extract<Effect, { kind: 'phaseOut' }>).objects) !== 'target') {
      issue(out, `${path}.effect.objects`, 'a delayed phase out names the targets of the ability');
    }
    return;
  }
  if (kind === 'moveToZone') {
    const move = inner as Extract<Effect, { kind: 'moveToZone' }>;
    // Issue 103 (CR 903.9, 603.7c, 400.7j): "Return it to the command zone at the beginning of the next end step", about the commander an earlier effect of the same
    // sequence put onto the battlefield (`moved`), as it is when the ability is created.
    if (move.to === 'command') {
      if (!exiledAvailable || kindOf(move.objects) !== 'moved') {
        issue(
          out,
          `${path}.effect.objects`,
          "a delayed return to the command zone names the objects an effect before it put onto the battlefield: 'moved'",
        );
      }
      return;
    }
    // CR 603.7c, 400.7j (Zara): "Return that creature to its owner's hand at the beginning of the next end step", about the permanents an earlier effect of the same sequence
    // put onto the battlefield (`moved`), as they are when the ability is created.
    if (move.to === 'hand' && exiledAvailable && kindOf(move.objects) === 'moved') return;
    // CR 603.7c, 400.7 (Sakashima the Impostor): "Return ~ to its owner's hand at the beginning of the next end step", about the source itself as it is when the ability is created.
    if (move.to === 'hand' && kindOf(move.objects) === 'this') return;
    // Wall of Tears (CR 603.7c, 400.7, 509.3b): "return that creature to its owner's hand at end of combat", about the other creature of the combat (`triggerSources`) or the permanent the
    // event is about (`triggerSubject`), as it is when the ability is created.
    if (
      move.to === 'hand' &&
      (kindOf(move.objects) === 'triggerSources' || kindOf(move.objects) === 'triggerSubject')
    ) {
      return;
    }
    // The Guardian of Forever (CR 603.7c, 400.7j, 110.2a): "Return that card to the battlefield under its owner's control at the beginning of the next end step", about the card the cost of
    // the activated ability sacrificed (`sacrificedCostCard`), found as the ability resolves. Only onto the battlefield, under its owner's control, with nothing else.
    if (kindOf(move.objects) === 'sacrificedCostCard') {
      if (
        move.to !== 'battlefield' ||
        move.controller !== 'owner' ||
        move.tapped !== undefined ||
        move.attachTo !== undefined ||
        move.withCounters !== undefined ||
        move.position !== undefined
      ) {
        issue(
          out,
          `${path}.effect`,
          'a delayed return of the card a cost sacrificed puts it onto the battlefield under its owner’s control, with nothing else',
        );
      }
      return;
    }
    // U.S.S. Farragut, Bold Explorer (CR 603.7c, 401.3, 400.7j): "At the beginning of the next end step, put it on the bottom of your library", about the permanents an earlier effect of the
    // same sequence put onto the battlefield (`moved`), as they are when the ability is created; the top or the bottom of their owner's library, nothing else.
    if (
      move.to === 'library' &&
      exiledAvailable &&
      kindOf(move.objects) === 'moved' &&
      (move.position === 'top' || move.position === 'bottom')
    ) {
      return;
    }
    // Mnemonic Betrayal (CR 603.7c, 400.7): "if any of those cards remain exiled, return them to their owners' graveyards", the cards an earlier exile of the sequence moved.
    if (move.to === 'graveyard' && exiledAvailable && kindOf(move.objects) === 'moved') return;
    const movedObject = exiledAvailable && kindOf(move.objects) === 'moved';
    // D-657 (Ghoulish Impetus, CR 603.7c, 400.7): "When enchanted creature dies, return this card to the battlefield at the beginning of the next end step": the card the Aura
    // that has the ability became in the graveyard (`thisCard`).
    // Desert Warfare (CR 603.7c, 400.7): the same card of a sacrifice or of a card put into a graveyard, put onto the battlefield.
    const dyingObject =
      (diesTrigger &&
        (kindOf(move.objects) === 'triggerCard' ||
          (auraDiesTrigger && kindOf(move.objects) === 'thisCard'))) ||
      (graveyardCardTrigger && kindOf(move.objects) === 'triggerCard' && move.to === 'battlefield');
    if (!movedObject && !dyingObject) {
      issue(
        out,
        `${path}.effect.objects`,
        "a delayed move names the object an effect before it exiled: 'moved' after an exile, 'triggerCard' in a dies trigger, or 'thisCard' in the dies trigger of an enchanted creature",
      );
    }
    const handReturn = diesTrigger && kindOf(move.objects) === 'triggerCard' && move.to === 'hand';
    if (move.to !== 'battlefield' && !handReturn) {
      issue(out, `${path}.effect.to`, 'a delayed move puts the object onto the battlefield');
    }
    // Issue 89 (Gift of Immortality, CR 603.7c, 400.7, 303.4f): "Return this card to the battlefield attached to that creature at the beginning of the next end step": the Aura's own
    // card, attached to the object the effect before it returned (`moved`, bound as the ability is created).
    if (move.attachTo !== undefined) {
      if (
        move.attachTo.kind !== 'moved' ||
        !exiledAvailable ||
        !dyingObject ||
        kindOf(move.objects) !== 'thisCard' ||
        move.to !== 'battlefield'
      ) {
        issue(
          out,
          `${path}.effect.attachTo`,
          "a delayed return of the Aura's own card is attached to the object an effect before it returned ('moved')",
        );
      }
    }
    return;
  }
  // D-217 (CR 603.7c): "add an amount of {C} equal to the amount of mana spent to cast that spell at the beginning of your next main phase": fixed mana,
  // a number of times that is a number or the mana spent on a spell this ability targets, fixed as the ability is created.
  if (kind === 'addMana') {
    const mana = (inner as Extract<Effect, { kind: 'addMana' }>).mana;
    const times = mana?.kind === 'fixed' ? mana.times : undefined;
    const spentOnTarget =
      typeof times === 'object' &&
      times !== null &&
      times.kind === 'manaSpent' &&
      times.of !== undefined;
    // Mana Drain (CR 603.7c, 202.3): or the mana value of the spell the ability targets, fixed as the ability is created.
    const valueOfTarget =
      typeof times === 'object' &&
      times !== null &&
      times.kind === 'manaValueOf' &&
      kindOf(times.of) === 'target';
    if (
      mana?.kind !== 'fixed' ||
      !(spentOnTarget || valueOfTarget || (isCount(times) && times >= 1))
    ) {
      issue(
        out,
        `${path}.effect.mana`,
        'a delayed mana effect adds fixed mana a number of times, a number, the mana spent on the spell it targets or its mana value',
      );
    }
    if (e.at?.step !== 'nextMain' && e.at?.whose !== 'you') {
      issue(out, `${path}.at`, "a delayed mana effect is added in the controller's own turn");
    }
    return;
  }
  // Plasm Capture (CR 603.7c, 106.1b, 202.3): "At the beginning of your next first main phase, add X mana in any combination of colors, where X is that spell's mana value": the mana value
  // of the spell the ability targets, fixed as the ability is created; the controller chooses the colors as it resolves.
  if (kind === 'addManaCombination') {
    const amount = (inner as Extract<Effect, { kind: 'addManaCombination' }>).amount;
    const ofTarget =
      typeof amount === 'object' &&
      amount !== null &&
      amount.kind === 'manaValueOf' &&
      kindOf(amount.of) === 'target';
    if (!ofTarget) {
      issue(
        out,
        `${path}.effect.amount`,
        'a delayed mana combination adds as many mana as the mana value of the spell it targets',
      );
    }
    if (e.at?.whose !== 'you') {
      issue(out, `${path}.at`, "a delayed mana combination is added in the controller's own turn");
    }
    return;
  }
  // Issue 81 (Synthetic Destiny, CR 603.7c, 701.20, 701.24): "At the beginning of the next end step, reveal cards ... until you reveal that many creature cards, put all creature cards
  // revealed this way onto the battlefield, then shuffle the rest of the revealed cards into your library": a reveal of that many, the rest left for the shuffle that follows.
  // Issue 144 (Glimpse the Impossible, CR 603.7c, 400.7, 608.2c): "At the beginning of the next end step, if any of those cards remain exiled, put them into your graveyard, then create a
  // token for each card put into your graveyard this way": the cards an effect before it exiled (`moved`, bound as the ability is created), then tokens, as many as cards were moved.
  if (kind === 'sequence') {
    const [move, make, ...extra] = (inner as Extract<Effect, { kind: 'sequence' }>).effects ?? [];
    if (move?.kind === 'moveToZone' && move.to === 'graveyard') {
      if (
        !exiledAvailable ||
        kindOf(move.objects) !== 'moved' ||
        make?.kind !== 'createToken' ||
        kindOf(make.count) !== 'movedCount' ||
        extra.length > 0
      ) {
        issue(
          out,
          `${path}.effect`,
          'a delayed move to the graveyard puts the cards an effect before it exiled there, then creates tokens, one for each card moved',
        );
      }
      return;
    }
    // U.S.S. Farragut, Bold Explorer (CR 603.7c, 603.12, 401.3): "At the beginning of the next end step, put it on the bottom of your library. When you do, draw a card.": the put of
    // `moved` into a library, then the reflexive ability created when it moved a card (`ifMoved`), which draws a card for the controller.
    if (move?.kind === 'moveToZone' && move.to === 'library') {
      if (
        !exiledAvailable ||
        kindOf(move.objects) !== 'moved' ||
        (move.position !== 'top' && move.position !== 'bottom') ||
        make?.kind !== 'reflexive' ||
        make.ifMoved !== true ||
        make.carriesMoved !== true ||
        make.targets !== undefined ||
        make.modes !== undefined ||
        make.interveningIf !== undefined ||
        make.effect?.kind !== 'draw' ||
        make.effect.player?.kind !== 'you' ||
        !isCount(make.effect.count) ||
        extra.length > 0
      ) {
        issue(
          out,
          `${path}.effect`,
          "a delayed put of the objects an effect before it moved into a library may be followed only by a reflexive 'when you do, draw a card' (ifMoved)",
        );
      }
      return;
    }
    // Spinal Embrace (CR 603.7c, 701.21a, 608.2h): "sacrifice it. If you do, you gain life equal to its toughness": the sacrifice of the targets of the ability (bound as it is created), then,
    // only if one was sacrificed, a life gain by the controller of the toughness of the permanent as it last was (`sacrificed`).
    if (move?.kind === 'sacrifice') {
      const then = make?.kind === 'conditional' ? make.effect : undefined;
      if (
        kindOf(move.objects) !== 'target' ||
        move.byController !== undefined ||
        move.player !== undefined ||
        make?.kind !== 'conditional' ||
        make.condition?.kind !== 'didPrevious' ||
        make.else !== undefined ||
        then?.kind !== 'gainLife' ||
        then.player?.kind !== 'you' ||
        typeof then.amount !== 'object' ||
        then.amount?.kind !== 'toughnessOf' ||
        kindOf(then.amount.of) !== 'sacrificed' ||
        extra.length > 0
      ) {
        issue(
          out,
          `${path}.effect`,
          "a delayed sacrifice of the targets of the ability may be followed only by 'if you do, you gain life equal to its toughness'",
        );
      }
      return;
    }
    // Vanish into Memory (CR 603.7c, 608.2c, 400.7): "return that card to the battlefield under its owner's control. If you do, discard cards equal to that creature's toughness": the card
    // an effect before it exiled (`moved`, bound as the ability is created), then, only if it came back, a discard by the controller of as many cards as the toughness of the permanent
    // it became (`moved` in the ability).
    if (move?.kind === 'moveToZone' && move.to === 'battlefield') {
      const then = make?.kind === 'conditional' ? make.effect : undefined;
      // Phelia, Exuberant Shepherd (CR 603.7c, 110.2a): "If it entered under your control, put a +1/+1 counter on ~.": the return of what was exiled, then one counter on this
      // permanent only when the returned card is under the controller's control.
      const condition = make?.kind === 'conditional' ? make.condition : undefined;
      if (
        exiledAvailable &&
        kindOf(move.objects) === 'moved' &&
        move.attachTo === undefined &&
        condition?.kind === 'objectMatches' &&
        kindOf(condition.of) === 'moved' &&
        condition.filter?.controller === 'you' &&
        Object.keys(condition.filter).length === 1 &&
        then?.kind === 'addCounters' &&
        kindOf(then.objects) === 'this' &&
        extra.length === 0
      ) {
        return;
      }
      if (
        !exiledAvailable ||
        kindOf(move.objects) !== 'moved' ||
        move.attachTo !== undefined ||
        make?.kind !== 'conditional' ||
        make.condition?.kind !== 'didPrevious' ||
        make.else !== undefined ||
        then?.kind !== 'discard' ||
        then.player?.kind !== 'you' ||
        typeof then.count !== 'object' ||
        then.count?.kind !== 'toughnessOf' ||
        kindOf(then.count.of) !== 'moved' ||
        then.random !== undefined ||
        then.unless !== undefined ||
        extra.length > 0
      ) {
        issue(
          out,
          `${path}.effect`,
          "a delayed return of the card an effect before it exiled may be followed only by 'if you do, discard cards equal to its toughness'",
        );
      }
      return;
    }
  }
  if (kind === 'sequence') {
    const parts = (inner as Extract<Effect, { kind: 'sequence' }>).effects ?? [];
    const [reveal, shuffle, ...more] = parts;
    const count = reveal?.kind === 'revealUntil' ? reveal.count : undefined;
    const counted =
      typeof count === 'object' &&
      count !== null &&
      count.kind === 'thisWay' &&
      count.what === 'exiledCreatures';
    if (
      reveal?.kind !== 'revealUntil' ||
      !counted ||
      !thisWayAvailable ||
      reveal.put !== 'battlefield' ||
      reveal.rest !== 'stay' ||
      shuffle?.kind !== 'shuffle' ||
      more.length > 0
    ) {
      issue(
        out,
        `${path}.effect`,
        'a delayed sequence reveals that many cards (the creatures an exile before it exiled), puts them onto the battlefield and shuffles the rest',
      );
    }
    return;
  }
  if (kind !== 'draw' && kind !== 'gainLife' && kind !== 'loseLife' && kind !== 'dealDamage') {
    issue(
      out,
      `${path}.effect`,
      `a delayed trigger may draw, gain life, lose life or deal damage only (or return what the effect before it exiled), not ${kind}`,
    );
    return;
  }
  const effect = inner as Extract<
    Effect,
    { kind: 'draw' | 'gainLife' | 'loseLife' | 'dealDamage' }
  >;
  if (effect.kind === 'dealDamage') {
    // D-151: "deals 2 damage to each opponent for each of those cards that are still exiled": the source is the permanent
    // that created it (the one the effect names, `this`), the recipients are players.
    if (!isOneOf(kindOf(effect.to), DELAYED_PLAYERS)) {
      issue(
        out,
        `${path}.effect.to`,
        'a delayed effect names players only: you, each player or each opponent',
      );
    }
    if (effect.from !== undefined) {
      issue(out, `${path}.effect.from`, 'a delayed damage effect is dealt by its own source');
    }
  } else if (
    effect.kind === 'draw' &&
    effect.upTo === true &&
    effect.player?.kind === 'controllerOf' &&
    kindOf(effect.player.of) === 'target'
  ) {
    // D-217: "Its controller may draw up to two cards at the beginning of the next turn's upkeep": the player is the controller of a spell this ability targets.
  } else if (effect.kind === 'draw' && effect.upTo === true) {
    issue(
      out,
      `${path}.effect.player`,
      'a delayed draw of up to some cards is by the controller of a target',
    );
  } else if (!isOneOf(effect.player?.kind, DELAYED_PLAYERS)) {
    issue(
      out,
      `${path}.effect.player`,
      'a delayed effect names players only: you, each player or each opponent',
    );
  }
  const amount = effect.kind === 'draw' ? effect.count : effect.amount;
  if (!delayedAmountOk(amount, exiledAvailable)) {
    issue(
      out,
      `${path}.effect`,
      exiledAvailable
        ? 'a delayed effect has a fixed amount of at least 1, or a multiple of "those cards that are still exiled"'
        : 'a delayed effect has a fixed amount of at least 1',
    );
  }
}

/** `addMana` of a fixed production, to the controller, once for each of a target's mana value. */
export function isManaOfTargetValue(e: Effect | undefined): boolean {
  if (e?.kind !== 'addMana' || e.player !== undefined || e.mana.kind !== 'fixed') return false;
  const { times } = e.mana;
  return (
    Object.keys(e.mana).every((k) => ['kind', 'mana', 'times'].includes(k)) &&
    typeof times === 'object' &&
    times.kind === 'manaValueOf' &&
    times.of.kind === 'target' &&
    times.total === undefined
  );
}

/** A delayed effect's amount (D-151): a number of at least 1, or (after an exile effect) a multiple of `exiledStillThere`. */
function delayedAmountOk(a: Amount, exiledAvailable: boolean): boolean {
  if (isCount(a)) return a >= 1;
  // CR 603.7, 120.2a (Vivien's Stampede): "draw a card for each player who was dealt combat damage this turn", counted as the delayed ability resolves, read from the turn's log.
  if (
    typeof a === 'object' &&
    a !== null &&
    a.kind === 'playerCount' &&
    (a.of?.kind === 'combatDamagedThisTurn' || a.of?.kind === 'lostLifeThisTurn')
  ) {
    return true;
  }
  if (!exiledAvailable || typeof a !== 'object' || a === null) return false;
  if (a.kind === 'exiledStillThere') return true;
  return (
    a.kind === 'multiple' &&
    Number.isSafeInteger(a.factor) &&
    a.factor >= 2 &&
    delayedAmountOk(a.of, true)
  );
}

export function checkEngineOnlyEffect(kind: string, path: string, out: Out): void {
  issue(
    out,
    path,
    `${kind} is part of the engine's Suspend and Madness abilities; a card writes the keyword or the alternative cost`,
  );
}
