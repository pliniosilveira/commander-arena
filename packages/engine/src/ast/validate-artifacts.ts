/**
 * Checks of the Artifacts slice (D-139): what a keyword or a static ability needs of its own parts, and of the card it is printed on
 * and the other abilities of the card. `validate.ts` calls `checkArtifactsFace` for each face and `checkArtifactsStatic` for the
 * static effects it does not know itself.
 */

import type { CardFace } from '../cards/definition';
import { BASIC_LAND_TYPES, CARD_TYPES, COLORS, SUPERTYPES } from '../characteristics';
import { areBasicLandTypes, isLandGroupFilter } from '../rules/land-types';
import { GRANTABLE_KEYWORDS } from './features';
import type { ObjectFilter, StaticEffect } from './types';
import { checkStaticSubject } from './validate-attach';
import { isOneOf, kindOf } from './validate-base';
import {
  type AstIssue,
  checkEnumList,
  checkFilter,
  checkStaticPtAmount,
  filterSome,
  issue,
} from './validate-parts';

/** CR 702.92a: Living weapon belongs to an Equipment (it attaches "this Equipment" to the Germ). */
function checkLivingWeapon(face: CardFace, path: string, out: AstIssue[]): void {
  face.abilities.forEach((a, i) => {
    if (
      a?.kind !== 'keyword' ||
      (a.keyword?.kind !== 'livingWeapon' &&
        a.keyword?.kind !== 'jobSelect' &&
        a.keyword?.kind !== 'forMirrodin')
    )
      return;
    if (!face.types.includes('artifact') || !face.subtypes.includes('Equipment')) {
      const [name, rule] =
        a.keyword.kind === 'jobSelect'
          ? ['job select', '702.182a']
          : a.keyword.kind === 'forMirrodin'
            ? ['for mirrodin!', '702.163a']
            : ['living weapon', '702.92a'];
      issue(
        out,
        `${path}.abilities[${i}]`,
        `${name} is the ability of an Equipment (CR ${rule}): an artifact with the subtype Equipment`,
      );
    }
  });
}

/**
 * CR 702.131a, 702.131b (D-264): Ascend on a permanent is the static ability the engine builds. On an instant or a sorcery it is a spell
 * ability, which is not built: the face is refused, or the keyword would be accepted and do nothing.
 */
function checkAscendFace(face: CardFace, path: string, out: AstIssue[]): void {
  const isSpell = face.types.includes('instant') || face.types.includes('sorcery');
  if (!isSpell) return;
  face.abilities.forEach((a, i) => {
    if (a?.kind === 'keyword' && a.keyword?.kind === 'ascend') {
      issue(
        out,
        `${path}.abilities[${i}]`,
        'Ascend on an instant or sorcery is a spell ability (CR 702.131a) that the engine does not build; only Ascend on a permanent (CR 702.131b) is supported',
      );
    }
  });
}

/**
 * CR 702.95a (D-286): Soulbond pairs creatures: on a face that is not a creature the two abilities it stands for could never find the creature they
 * name, so the keyword would be accepted and do nothing. The face is refused.
 */
function checkSoulbondFace(face: CardFace, path: string, out: AstIssue[]): void {
  if (face.types.includes('creature')) return;
  face.abilities.forEach((a, i) => {
    if (a?.kind === 'keyword' && a.keyword?.kind === 'soulbond') {
      issue(
        out,
        `${path}.abilities[${i}]`,
        'Soulbond is an ability of creatures (CR 702.95a): a face that is not a creature cannot have it',
      );
    }
  });
}

/**
 * Whether the effect holds a `choose` selector of cards in exile at any depth, other than one among the cards the effect before it exiled (`fromMoved`: "put a permanent card from
 * among them onto the battlefield", Death Toll deck), which reads no linked exile.
 */
function choosesFromExile(e: unknown): boolean {
  if (Array.isArray(e)) return e.some(choosesFromExile);
  if (typeof e !== 'object' || e === null) return false;
  const o = e as {
    kind?: unknown;
    filter?: { zone?: unknown };
    fromMoved?: unknown;
    fromExileOf?: unknown;
  };
  // Oblivion Sower: the cards of one player in exile (`fromExileOf`), whoever exiled them, read no linked exile either.
  if (
    o.kind === 'choose' &&
    o.filter?.zone === 'exile' &&
    o.fromMoved !== true &&
    o.fromExileOf === undefined
  ) {
    return true;
  }
  return Object.values(e).some(choosesFromExile);
}

/** Whether the effect, at any depth, moves a card chosen from the cards the permanent exiled (D-207). */
function readsLinkedExile(e: unknown): boolean {
  const text = JSON.stringify(e ?? null);
  return (
    choosesFromExile(e) ||
    // D-230: "return the exiled card": the `linkedExile` reference (Fiend Hunter, Skyclave Apparition, the token Hofri makes).
    text.includes('"kind":"linkedExile"') ||
    // Journey to the Lost City (CR 607.2a): "Put all permanent cards exiled with this enchantment onto the battlefield": an `each` selector of the cards the permanent exiled.
    text.includes('"exiledWithSource":true') ||
    // Furious Rise (CR 607.2a): "You may play that card until you exile another card with this enchantment": the permission is read from the card the linked exile made.
    text.includes('"lasts":"untilSourceExilesAnother"')
  );
}

/** Whether the effect is, or holds at any depth, an `exile` with `linked`. */
/** The tree as text with the `linked` of `createToken` left out: that link is to the tokens made (`createdWithThis`), not to cards exiled. */
function withoutTokenLinks(e: unknown): string {
  return JSON.stringify(e ?? null, (_key, value: unknown) =>
    (value as { kind?: unknown } | null)?.kind === 'createToken'
      ? { ...(value as object), linked: undefined }
      : value,
  );
}

function hasLinkedExile(e: unknown): boolean {
  return (
    ((JSON.stringify(e ?? null).includes('"kind":"exile"') ||
      // CR 607.2a: "exile the top card of your library" whose card another ability of the face reads as "exiled with this enchantment".
      JSON.stringify(e ?? null).includes('"kind":"exileTop"')) &&
      withoutTokenLinks(e).includes('"linked":true')) ||
    // Strata Scythe (CR 607.2a, 701.23): a search whose found card is exiled and remembered.
    (JSON.stringify(e ?? null).includes('"kind":"search"') &&
      JSON.stringify(e).includes('"linked":true')) ||
    // Urianger Augurelt (CR 607.2a, 406.3): "Look at the top card of your library. You may exile it face down.": a `lookAtTop` taking the card into exile face down remembers it, as Hideaway does.
    (JSON.stringify(e ?? null).includes('"kind":"lookAtTop"') &&
      JSON.stringify(e).includes('"to":"exileFaceDown"')) ||
    // King Narfi's Betrayal (CR 607.2a): "you may exile a creature or planeswalker card from each graveyard": a `moveToZone` to exile that says linked.
    (JSON.stringify(e ?? null).includes('"kind":"moveToZone"') &&
      JSON.stringify(e).includes('"to":"exile"') &&
      JSON.stringify(e).includes('"linked":true')) ||
    // S.S. Botany Bay (CR 607.2a, 701.13): the cards each player exiles from their own graveyard, remembered by the permanent.
    (JSON.stringify(e ?? null).includes('"kind":"exileOwnGraveyardCard"') &&
      JSON.stringify(e).includes('"linked":true')) ||
    // D-230: a token that copies a creature and remembers the cards the effect before it exiled holds the link itself.
    JSON.stringify(e ?? null).includes('"linkExiled":true') ||
    // Rod of Absorption (CR 607.2a, 614.1a): a spell exiled as it resolves, remembered by the permanent.
    (JSON.stringify(e ?? null).includes('"kind":"exileOnResolve"') &&
      JSON.stringify(e).includes('"linked":true'))
  );
}

/**
 * CR 607.2a (D-139): the static ability that reads the cards "exiled with" a permanent and the ability that exiles them are linked: a
 * face with one needs the other, or the card would silently do nothing.
 */
function checkLinkedExile(face: CardFace, path: string, out: AstIssue[]): void {
  // S.S. Botany Bay (CR 607.2a, 721.2a): an ability printed under a station symbol belongs to the face as much as any other.
  const faceAbilities = face.abilities.flatMap((a) =>
    a?.kind === 'stationLevel' ? [a, ...a.abilities] : [a],
  );
  const reads = faceAbilities.some(
    (a) =>
      (a?.kind === 'static' &&
        (a.static?.kind === 'takeFromLinkedExile' ||
          // Drach'Nyen (CR 607.2a): "Equipped creature gets +X/+0, where X is the exiled card's power" reads the cards the permanent exiled.
          (a.static?.kind === 'modifyPt' &&
            JSON.stringify(a.static).includes('"linkedExilePower"')) ||
          // Strata Scythe (CR 607.2a, 201.2): "the same name as the exiled card".
          (a.static?.kind === 'modifyPt' &&
            JSON.stringify(a.static).includes('"linkedExileNameCount"')) ||
          // Semblance Anvil (CR 607.2a, 205.2a): the cost reduction of the spells that share a card type with the exiled card.
          (a.static?.kind === 'costReduction' &&
            JSON.stringify(a.static).includes('"sharesCardTypeWith":"linkedExile"')) ||
          // Living Lore (CR 607.2a, 604.3): "equal to the exiled card's mana value".
          (a.static?.kind === 'characteristicPt' &&
            JSON.stringify(a.static).includes('"linkedExileManaValue"')) ||
          // Evendo Brushrazer (CR 607.2a): "you may play cards exiled with this creature".
          a.static?.kind === 'playFromLinkedExile' ||
          // Issue 102 (Steward of the Harvest): "all activated abilities of all land cards exiled with ~".
          (a.static?.kind === 'grantActivatedAbilitiesOfLinkedExile' &&
            a.static.yourGraveyard !== true &&
            a.static.allGraveyards !== true &&
            a.static.onBattlefield !== true &&
            a.static.withCounter === undefined))) ||
      // Chrome Mox (CR 607.2a): a mana ability that makes mana of the colors of the cards the permanent exiled reads them.
      (a?.kind === 'mana' &&
        JSON.stringify(a.production ?? null).includes('"exiledWithSource":true')) ||
      // Extraplanar Lens (CR 607.2a, 201.2): a trigger about lands with the name of the exiled card.
      (a?.kind === 'triggered' &&
        JSON.stringify(a.trigger ?? null).includes('"sameNameAsLinkedExile":true')) ||
      // Shelob, Dread Weaver (CR 607.2a): "Put a creature card exiled with ~ into its owner's graveyard" as a cost reads the cards the permanent exiled.
      (a?.kind === 'activated' &&
        JSON.stringify(a.cost ?? null).includes('"putLinkedExileInGraveyard"')) ||
      // D-207: "Put a card exiled with this artifact into its owner's graveyard": a choice among the cards of the linked exile.
      ((a?.kind === 'triggered' || a?.kind === 'activated') &&
        // Lorehold group 2: "Choose target card exiled with this creature": a target slot of the cards the permanent exiled.
        // Lobelia, Defender of Bag End: the permission to play a card exiled with this permanent is a mode of a modal ability.
        (readsLinkedExile(a.effect) ||
          readsLinkedExile(a.modes) ||
          // Prototype Portal (CR 107.3a, 607.2a): the X of the cost is the mana value of the card the permanent exiled.
          (a.kind === 'activated' && a.xFromLinkedExile === true) ||
          JSON.stringify(a.targets ?? null).includes('"exiledWithSource":true'))),
  );
  // Tibalt, Cosmic Impostor (CR 607.2a, 114.4): the emblem the face makes as it enters reads the cards the face exiled with its linked abilities.
  const emblemReads = face.abilities.some(
    (a) =>
      a?.kind === 'replacement' &&
      a.replacement?.kind === 'asEntersEmblem' &&
      a.replacement.abilities.some(
        (inner) => inner?.kind === 'static' && inner.static?.kind === 'playFromLinkedExile',
      ),
  );
  const exiles = face.abilities.some(
    (a) =>
      ((a?.kind === 'triggered' || a?.kind === 'activated') && hasLinkedExile(a.effect)) ||
      // Issue 121 (Forger's Foundry): the mana ability's rider exiles the spell it was spent on with the permanent.
      (a?.kind === 'mana' && JSON.stringify(a.spentRider ?? null).includes('"exileLinked":true')) ||
      // Living Lore (CR 607.2a, 614.12): "As this creature enters, exile ... card from your graveyard" remembers the card it exiled.
      (a?.kind === 'replacement' && a.replacement?.kind === 'asEntersExile') ||
      // Shared Fate (CR 607.2a): "exiles the top card ... face down instead" is remembered as exiled with the permanent.
      (a?.kind === 'replacement' && a.replacement?.kind === 'drawExileFromOpponent') ||
      // Valgavoth (CR 607.2a): the cards it exiles instead of an opponent's graveyard.
      (a?.kind === 'replacement' &&
        a.replacement?.kind === 'exileLinkedInsteadOfOpponentGraveyard') ||
      // The Darkness Crystal (CR 607.2a): the replacement "instead exile it" remembers the card it exiled.
      (a?.kind === 'replacement' &&
        a.replacement?.kind === 'wouldDie' &&
        a.replacement.linkExiled === true),
  );
  // CR 702.75a (Hideaway): the keyword's own trigger exiles the card that "play the exiled card" reads (D-230).
  const hideaway = face.abilities.some(
    (a) => a?.kind === 'keyword' && a.keyword?.kind === 'hideaway',
  );
  // CR 607.2a, 702.138a (Skyway Robber): the cards an escape cost exiles are exiled with the permanent the spell becomes.
  // Redemptor Dreadnought: and the card an optional additional cost exiles from the graveyard with `linked`.
  const escapes =
    (face.alternativeCosts ?? []).some((a) => a?.kind === 'escape') ||
    (face.additionalCosts ?? []).some(
      (c) =>
        (c?.kind === 'exileFromGraveyard' || c?.kind === 'exileAnyFromGraveyard') &&
        c.linked === true,
    );
  // CR 607.2a, 702.66a (Ethereal Forager): the cards a Delve ability exiles as the spell is cast are exiled with the permanent the spell becomes.
  const delves = face.abilities.some((a) => a?.kind === 'keyword' && a.keyword?.kind === 'delve');
  if ((reads || emblemReads) && !exiles && !hideaway && !escapes && !delves) {
    issue(
      out,
      `${path}.abilities`,
      'takeFromLinkedExile reads the cards this permanent exiled with a linked ability: the face needs an ability whose exile effect says linked',
    );
  }
  if (exiles && !reads && !emblemReads) {
    issue(
      out,
      `${path}.abilities`,
      'a linked exile is read by a takeFromLinkedExile static ability of the same face: without one nothing uses the cards',
    );
  }
}

export function checkArtifactsFace(face: CardFace, path: string, out: AstIssue[]): void {
  checkLivingWeapon(face, path, out);
  checkLinkedExile(face, path, out);
  checkAscendFace(face, path, out);
  checkSoulbondFace(face, path, out);
}

/** The filter of a static ability that names what it applies to by a card's own words: no zone, owner or stack kind. */
function checkDescribing(f: unknown, path: string, out: AstIssue[]): void {
  const filter = f as Parameters<typeof checkFilter>[0];
  checkFilter(filter, path, out);
  if (filterSome(filter, (m) => m.zone !== undefined || m.stackKind !== undefined)) {
    issue(out, path, 'it names objects by what they are: no zone or stackKind');
  }
  if (filterSome(filter, (m) => m.owner !== undefined)) {
    issue(out, path, 'owner is only read in the "each" selector of an effect');
  }
}

/** The static effects D-139 adds. True when `s` is one of them (it was checked here). */
export function checkArtifactsStatic(s: StaticEffect, path: string, out: AstIssue[]): boolean {
  switch (s?.kind) {
    case 'setPt':
      checkStaticSubject(s.subject, `${path}.subject`, out);
      // CR 613.4b: the one amount both are equal to, a count or your life total.
      if (s.equalTo !== undefined) checkStaticPtAmount(s.equalTo, `${path}.equalTo`, false, out);
      for (const key of ['power', 'toughness'] as const) {
        // "have base toughness 1" (CR 613.4b) sets the toughness alone.
        if (key === 'power' && s.power === null) continue;
        if (!Number.isSafeInteger(s[key]))
          issue(out, `${path}.${key}`, `${key} must be a whole number`);
      }
      return true;
    case 'cantBeBlockedBy':
    case 'mustBeBlockedBy':
      checkStaticSubject(s.subject, `${path}.subject`, out);
      if (s.blockers === undefined || s.blockers === null || typeof s.blockers !== 'object') {
        issue(
          out,
          `${path}.blockers`,
          'cantBeBlockedBy needs a filter of the creatures that can not block',
        );
      } else {
        checkDescribing(s.blockers, `${path}.blockers`, out);
      }
      return true;
    case 'cantBlockCreatures':
      checkStaticSubject(s.subject, `${path}.subject`, out);
      if (s.attackers === undefined || s.attackers === null || typeof s.attackers !== 'object') {
        issue(
          out,
          `${path}.attackers`,
          'cantBlockCreatures needs a filter of the creatures it can not block',
        );
      } else {
        checkDescribing(s.attackers, `${path}.attackers`, out);
      }
      return true;
    case 'takeFromLinkedExile':
      if (kindOf(s.subject) !== 'this') {
        issue(
          out,
          `${path}.subject`,
          'takeFromLinkedExile is the ability of the permanent itself ("this")',
        );
      }
      if (s.from === undefined || s.from === null || typeof s.from !== 'object') {
        issue(out, `${path}.from`, 'takeFromLinkedExile names which exiled card counts: a filter');
      } else {
        checkDescribing(s.from, `${path}.from`, out);
      }
      if (s.alsoSubtypes !== undefined) {
        if (!Array.isArray(s.alsoSubtypes) || s.alsoSubtypes.length === 0) {
          issue(out, `${path}.alsoSubtypes`, 'alsoSubtypes must be a non-empty list when present');
        } else {
          s.alsoSubtypes.forEach((t, i) => {
            if (typeof t !== 'string' || t === '')
              issue(out, `${path}.alsoSubtypes[${i}]`, 'empty subtype');
          });
        }
      }
      return true;
    case 'grantActivatedAbilitiesOfLinkedExile':
      // Issue 102 (Steward of the Harvest): the cards the permanent exiled with its linked ability, named by a filter of the card as printed.
      if (s.from === undefined || s.from === null || typeof s.from !== 'object') {
        issue(
          out,
          `${path}.from`,
          'grantActivatedAbilitiesOfLinkedExile names the cards: a filter',
        );
      } else {
        checkDescribing(s.from, `${path}.from`, out);
        if (
          filterSome(
            s.from,
            // Marvin: permanents on the battlefield have a controller, so "creatures you control" may be named there.
            (f) =>
              f.zone !== undefined ||
              f.owner !== undefined ||
              (f.controller !== undefined && s.onBattlefield !== true),
          )
        ) {
          issue(out, `${path}.from`, 'the cards are read as printed: no zone, owner or controller');
        }
      }
      // Rex, Cyber-Hound: every card in exile with a counter of this kind on it, instead of the cards exiled with the permanent or the cards of a graveyard.
      if (s.withCounter !== undefined) {
        if (typeof s.withCounter !== 'string' || s.withCounter === '') {
          issue(out, `${path}.withCounter`, 'withCounter names a kind of counter');
        }
        if (s.yourGraveyard !== undefined) {
          issue(out, `${path}.withCounter`, 'withCounter and yourGraveyard name different cards');
        }
      }
      // Mairsil (CR 108.3, 602.5b): only the cards you own among those with the counter; each ability once each turn.
      if (s.youOwn !== undefined && (s.youOwn !== true || s.withCounter === undefined)) {
        issue(out, `${path}.youOwn`, 'youOwn is true, for the cards withCounter names');
      }
      if (s.oncePerTurnEach !== undefined && s.oncePerTurnEach !== true) {
        issue(out, `${path}.oncePerTurnEach`, 'oncePerTurnEach must be true when present');
      }
      // Necrotic Ooze: the cards of every graveyard instead of the controller's.
      if (
        s.allGraveyards !== undefined &&
        (s.yourGraveyard !== undefined || s.withCounter !== undefined)
      ) {
        issue(
          out,
          `${path}.allGraveyards`,
          'allGraveyards names the cards of every graveyard, not those of yourGraveyard or withCounter',
        );
      }
      // Drana and Linvala (CR 609.4b): the permission is for the copies of abilities read from the battlefield.
      if (s.spendAnyColor !== undefined && (s.spendAnyColor !== true || s.onBattlefield !== true)) {
        issue(
          out,
          `${path}.spendAnyColor`,
          'spendAnyColor is true, for the abilities onBattlefield gives',
        );
      }
      // Marvin (CR 201.2): another name, among the permanents on the battlefield.
      if (s.differentName !== undefined && (s.differentName !== true || s.onBattlefield !== true)) {
        issue(
          out,
          `${path}.differentName`,
          'differentName is true, for the permanents onBattlefield names',
        );
      }
      // Manascape Refractor (CR 613.1f): the permanents on the battlefield, instead of the cards of a graveyard, of the linked exile or with a counter.
      if (s.onBattlefield !== undefined) {
        if (s.onBattlefield !== true) {
          issue(out, `${path}.onBattlefield`, 'onBattlefield must be true when present');
        }
        if (
          s.yourGraveyard !== undefined ||
          s.allGraveyards !== undefined ||
          s.withCounter !== undefined
        ) {
          issue(
            out,
            `${path}.onBattlefield`,
            'onBattlefield names the permanents on the battlefield, not the cards of yourGraveyard, allGraveyards or withCounter',
          );
        }
      }
      return true;
    case 'grantKeywordsOfCards': {
      // Cairn Wanderer, Soulflayer (CR 613.1f, 702.66a): the permanent's own ability; the cards, by a filter of the card as printed, are those of the graveyards or those it delved.
      if (kindOf(s.subject) !== 'this') {
        issue(
          out,
          `${path}.subject`,
          'grantKeywordsOfCards is the ability of the permanent itself ("this")',
        );
      }
      if (s.from === undefined || s.from === null || typeof s.from !== 'object') {
        issue(out, `${path}.from`, 'grantKeywordsOfCards names the cards: a filter');
      } else {
        checkDescribing(s.from, `${path}.from`, out);
        if (
          filterSome(
            s.from,
            (f) => f.zone !== undefined || f.owner !== undefined || f.controller !== undefined,
          )
        ) {
          issue(out, `${path}.from`, 'the cards are read as printed: no zone, owner or controller');
        }
      }
      if (s.cards !== 'allGraveyards' && s.cards !== 'delved' && s.cards !== 'exiledWithCounter') {
        issue(
          out,
          `${path}.cards`,
          'grantKeywordsOfCards cards must be "allGraveyards", "delved" or "exiledWithCounter"',
        );
      }
      // Rayami, First of the Fallen (CR 122.1): the cards in exile with a counter of one kind; the kind is named with that source and with no other.
      if (s.cards === 'exiledWithCounter') {
        if (typeof s.counter !== 'string' || s.counter === '') {
          issue(
            out,
            `${path}.counter`,
            'grantKeywordsOfCards names the counter of the cards in exile',
          );
        }
      } else if (s.counter !== undefined) {
        issue(
          out,
          `${path}.counter`,
          'grantKeywordsOfCards counter is only with exiledWithCounter',
        );
      }
      if (!Array.isArray(s.keywords) || s.keywords.length === 0) {
        issue(
          out,
          `${path}.keywords`,
          'grantKeywordsOfCards needs a non-empty list of keyword kinds',
        );
      } else {
        const seen = new Set<unknown>();
        s.keywords.forEach((k, i) => {
          if (k !== 'protection' && !GRANTABLE_KEYWORDS.includes(k)) {
            issue(
              out,
              `${path}.keywords[${i}]`,
              'grantKeywordsOfCards takes a keyword the engine can grant, or protection',
            );
          }
          if (seen.has(k)) issue(out, `${path}.keywords[${i}]`, 'a keyword kind named twice');
          seen.add(k);
        });
      }
      return true;
    }
    case 'spendManaAsAnyColor':
      // CR 609.4b: every cost (Chromatic Orrery), or the abilities of the permanents a filter names (Agatha's Soul Cauldron).
      if (s.abilitiesOf !== undefined) {
        checkDescribing(s.abilitiesOf, `${path}.abilitiesOf`, out);
      }
      if (s.players !== undefined && s.players !== true) {
        issue(out, `${path}.players`, 'players is true or absent');
      }
      return true;
    case 'abilitiesPayAsAnyColor':
      // Manascape Refractor (CR 609.4b): the permanent's own ability, with nothing to say besides its kind.
      return true;
    case 'payLifeForColoredMana':
      // K'rrik (CR 107.4f, 118.3): the controller of the permanent pays 2 life for a symbol of one color, which is one of the five colors.
      if (!isOneOf(s.color, COLORS))
        issue(out, `${path}.color`, `unknown color ${String(s.color)}`);
      return true;
    case 'grantActivatedAbilitiesOfTopCard':
      // Issue 144 (CR 613.1f, 401.5): the permanent's own ability, naming the card on top of the library by a filter of the card as printed.
      if (kindOf(s.subject) !== 'this') {
        issue(
          out,
          `${path}.subject`,
          'grantActivatedAbilitiesOfTopCard is the ability of the permanent itself ("this")',
        );
      }
      if (s.card === undefined || s.card === null || typeof s.card !== 'object') {
        issue(out, `${path}.card`, 'grantActivatedAbilitiesOfTopCard names the top card: a filter');
      } else {
        checkDescribing(s.card, `${path}.card`, out);
        if (
          filterSome(
            s.card,
            (f) => f.zone !== undefined || f.owner !== undefined || f.controller !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.card`,
            'the top card is read as printed: no zone, owner or controller',
          );
        }
      }
      return true;
    case 'spellsCantBeCountered':
      // D-185: "Creature spells you control can't be countered": the filter describes the spell as it is on the stack.
      if (s.spells === undefined || s.spells === null || typeof s.spells !== 'object') {
        issue(out, `${path}.spells`, 'spellsCantBeCountered needs a filter of the spells');
      } else {
        checkDescribing(s.spells, `${path}.spells`, out);
      }
      return true;
    case 'opponentsCantCastSpells':
      // D-282: "Your opponents can't cast spells with mana value 3 or less": the filter describes the spell as it is on the stack.
      if (s.spells === undefined || s.spells === null || typeof s.spells !== 'object') {
        issue(out, `${path}.spells`, 'opponentsCantCastSpells needs a filter of the spells');
      } else {
        checkDescribing(s.spells, `${path}.spells`, out);
      }
      if (s.during !== undefined && s.during !== 'combat') {
        issue(out, `${path}.during`, 'opponentsCantCastSpells during must be "combat"');
      }
      if (s.casters !== undefined && s.casters !== 'attackedThisTurn') {
        issue(out, `${path}.casters`, 'opponentsCantCastSpells casters must be "attackedThisTurn"');
      }
      if (s.fromOutsideOwnHand !== undefined && s.fromOutsideOwnHand !== true) {
        issue(
          out,
          `${path}.fromOutsideOwnHand`,
          'opponentsCantCastSpells fromOutsideOwnHand is true',
        );
      }
      return true;
    case 'opponentsCantAttack':
      if (s.who !== 'castSpellThisTurn') {
        issue(out, `${path}.who`, 'opponentsCantAttack who must be "castSpellThisTurn"');
      }
      return true;
    case 'playersCantCastSpells':
      // CR 101.2 (Archon of Valor's Reach): "Players can't cast spells of the chosen type": the filter describes the spell as it is on the stack.
      if (s.spells === undefined || s.spells === null || typeof s.spells !== 'object') {
        issue(out, `${path}.spells`, 'playersCantCastSpells needs a filter of the spells');
      } else {
        checkDescribing(s.spells, `${path}.spells`, out);
      }
      if (s.during !== undefined && s.during !== 'combat') {
        issue(out, `${path}.during`, 'playersCantCastSpells during must be "combat"');
      }
      return true;
    case 'castLimitPerTurn': {
      // Deafening Silence (CR 101.2): "Each player can't cast more than one noncreature spell each turn".
      // Rule of Law: with neither list the limit is on every spell.
      for (const [key, list] of [
        ['ofTypes', s.ofTypes],
        ['notOfTypes', s.notOfTypes],
      ] as const) {
        if (list !== undefined) checkEnumList(out, `${path}.${key}`, list, CARD_TYPES, 'card type');
      }
      if (!Number.isInteger(s.max) || s.max < 0) {
        issue(out, `${path}.max`, 'castLimitPerTurn max must be a whole number of at least 0');
      }
      if (s.players !== undefined && s.players !== 'enchantedPlayer') {
        issue(out, `${path}.players`, "castLimitPerTurn players is 'enchantedPlayer' when present");
      }
      return true;
    }
    case 'castAsThoughFlash':
      if (s.spells === undefined || s.spells === null || typeof s.spells !== 'object') {
        issue(out, `${path}.spells`, 'castAsThoughFlash needs a filter of the spells, or `this`');
      } else if ((s.spells as { kind?: unknown }).kind !== 'this') {
        // D-408: `{ kind: 'this' }` is the spell's own ability; anything else is the filter of a permanent's.
        checkDescribing(s.spells as ObjectFilter, `${path}.spells`, out);
      }
      if (s.anyPlayer !== undefined && s.anyPlayer !== true) {
        issue(out, `${path}.anyPlayer`, 'anyPlayer is true or absent');
      } else if (s.anyPlayer === true && (s.spells as { kind?: unknown } | null)?.kind === 'this') {
        issue(out, `${path}.anyPlayer`, 'anyPlayer works with a filter of spells, not `this`');
      }
      // CR 307.1, 603.7 (Necromancy): the rider belongs to the spell's own permission.
      if (s.sacrificeIfCastAtInstantSpeed !== undefined) {
        if (s.sacrificeIfCastAtInstantSpeed !== true) {
          issue(
            out,
            `${path}.sacrificeIfCastAtInstantSpeed`,
            'sacrificeIfCastAtInstantSpeed is true or absent',
          );
        } else if ((s.spells as { kind?: unknown } | null)?.kind !== 'this') {
          issue(
            out,
            `${path}.sacrificeIfCastAtInstantSpeed`,
            "the sacrifice rider works with the spell's own permission (`this`)",
          );
        }
      }
      // Tegwyll's Scouring (CR 601.2h, 118.8): the permanents tapped as a cost of the spell's own permission.
      if (s.instantSpeedTap !== undefined) {
        const tap = s.instantSpeedTap as { filter?: unknown; count?: unknown } | null;
        if ((s.spells as { kind?: unknown } | null)?.kind !== 'this') {
          issue(
            out,
            `${path}.instantSpeedTap`,
            "the cost of tapping works with the spell's own permission (`this`)",
          );
        } else if (
          tap === null ||
          typeof tap !== 'object' ||
          typeof tap.count !== 'number' ||
          !Number.isInteger(tap.count) ||
          tap.count < 1 ||
          tap.filter === undefined ||
          tap.filter === null ||
          typeof tap.filter !== 'object'
        ) {
          issue(
            out,
            `${path}.instantSpeedTap`,
            'instantSpeedTap names a filter and a whole number of permanents of at least 1',
          );
        } else {
          checkDescribing(tap.filter as ObjectFilter, `${path}.instantSpeedTap.filter`, out);
        }
      }
      // Rout (CR 601.2f, 118.8): the mana paid as a cost of the spell's own permission.
      if (s.instantSpeedMana !== undefined) {
        const mana = s.instantSpeedMana as unknown;
        if ((s.spells as { kind?: unknown } | null)?.kind !== 'this') {
          issue(
            out,
            `${path}.instantSpeedMana`,
            "the mana cost works with the spell's own permission (`this`)",
          );
        } else if (
          !Array.isArray(mana) ||
          mana.length === 0 ||
          !mana.every((c) => (c as { kind?: unknown } | null)?.kind === 'mana')
        ) {
          issue(
            out,
            `${path}.instantSpeedMana`,
            'instantSpeedMana is a non-empty list of mana costs',
          );
        }
      }
      return true;
    case 'setTypes':
      // The "in addition to its other types" form with named types; the chosen-type form is checked in validate.ts.
      if (s.chosenType !== undefined) return false;
      checkStaticSubject(s.subject, `${path}.subject`, out);
      // D-145: additive ("in addition to its other types") or, left out, replacing (CR 205.1a): "is a green Elk creature".
      if (s.additive !== undefined && s.additive !== true) {
        issue(out, `${path}.additive`, 'additive must be true when present (CR 205.1b)');
      }
      // CR 205.3d (Eye of Nidhogg): for the permanent an Aura or Equipment is attached to, creature subtypes alone replace its creature types and its card types stay, whatever they are.
      // CR 305.7 ("Nonbasic lands are Mountains."): basic land types set for a group of lands the engine can tell before layer 6.
      if (
        s.additive !== true &&
        s.types === undefined &&
        areBasicLandTypes(s.subtypes) &&
        s.subject?.kind === 'filter'
      ) {
        if (!isLandGroupFilter(s.subject.filter)) {
          issue(
            out,
            `${path}.subject`,
            'basic land types are set for lands by card types and supertypes',
          );
        }
        return true;
      }
      if (
        s.additive !== true &&
        (s.subject as { kind?: unknown } | undefined)?.kind !== 'attached' &&
        Array.isArray(s.subtypes) &&
        s.subtypes.length > 0 &&
        !(Array.isArray(s.types) && (s.types.includes('creature') || s.types.includes('kindred')))
      ) {
        issue(
          out,
          `${path}.subtypes`,
          'creature subtypes that replace the creature types need the creature or kindred card type (CR 205.1a)',
        );
      }
      // CR 205.3m (Curse of Conformity): "lose all creature types" stands alone, for a group the subject names.
      if (s.loseCreatureTypes !== undefined) {
        if (s.loseCreatureTypes !== true) {
          issue(out, `${path}.loseCreatureTypes`, 'loseCreatureTypes must be true when present');
        }
        if (
          s.subtypes !== undefined ||
          s.types !== undefined ||
          s.additive !== undefined ||
          (s.subject as { kind?: unknown } | undefined)?.kind !== 'filter'
        ) {
          issue(
            out,
            path,
            'loseCreatureTypes removes every creature type of a group alone: a filter subject, no types, subtypes or additive',
          );
        }
        return true;
      }
      if (s.subtypes === undefined && s.types === undefined && s.supertypes === undefined) {
        issue(out, path, 'setTypes names the subtypes, the card types or the supertypes it adds');
      }
      // CR 612.8 (Witness Protection): "... named Legitimate Businessperson": a name said with the type line that replaces the object's own.
      if (s.name !== undefined) {
        if (typeof s.name !== 'string' || s.name === '') {
          issue(out, `${path}.name`, 'name is a non-empty name');
        }
        if (s.additive !== undefined || !Array.isArray(s.types) || s.types.length === 0) {
          issue(out, `${path}.name`, 'a name is set with the card types that replace the old ones');
        }
      }
      // CR 205.4a, 613.1d (On Serra's Wings): "Enchanted creature is legendary": supertypes are added to the ones the object has, never replaced.
      if (s.supertypes !== undefined) {
        if (!Array.isArray(s.supertypes) || s.supertypes.length === 0) {
          issue(out, `${path}.supertypes`, 'supertypes must be a non-empty list when present');
        } else {
          checkEnumList(out, `${path}.supertypes`, s.supertypes, SUPERTYPES, 'supertype');
        }
        if (s.additive !== true) {
          issue(
            out,
            `${path}.additive`,
            'supertypes are added: the static is additive (CR 205.4a)',
          );
        }
      }
      // CR 305.7: a static that replaces the land types with basic ones is run only for the permanent an Aura is attached to, made a land or left as it is.
      if (
        s.additive !== true &&
        Array.isArray(s.subtypes) &&
        s.subtypes.some((t) => Object.hasOwn(BASIC_LAND_TYPES, t)) &&
        !(
          (s.subject as { kind?: unknown } | undefined)?.kind === 'attached' &&
          s.subtypes.every((t) => Object.hasOwn(BASIC_LAND_TYPES, t)) &&
          // "Enchanted land is a Swamp." (Evil Presence) sets the land types alone: the card types the land has stay (CR 305.7).
          (s.types === undefined || (s.types.length === 1 && s.types[0] === 'land'))
        )
      ) {
        issue(
          out,
          `${path}.subtypes`,
          'basic land types replace the land types only for an attached permanent that becomes a land (CR 305.7)',
        );
      }
      if (s.subtypes !== undefined) {
        if (!Array.isArray(s.subtypes) || s.subtypes.length === 0) {
          issue(out, `${path}.subtypes`, 'subtypes must be a non-empty list when present');
        } else {
          s.subtypes.forEach((t, i) => {
            if (typeof t !== 'string' || t === '')
              issue(out, `${path}.subtypes[${i}]`, 'empty subtype');
          });
        }
      }
      if (s.types !== undefined) {
        if (!Array.isArray(s.types) || s.types.length === 0) {
          issue(out, `${path}.types`, 'types must be a non-empty list when present');
        } else {
          s.types.forEach((t, i) => {
            if (!isOneOf(t, CARD_TYPES))
              issue(out, `${path}.types[${i}]`, `unknown card type ${String(t)}`);
          });
        }
      }
      return true;
    default:
      return false;
  }
}
