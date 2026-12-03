/**
 * CasualAgent's answer to "which room do you move your venture marker into" (CR 701.49b, 309.5a; `chooseOption` of purpose `dungeonRoom`, the options are the names of the rooms).
 * A room is worth what its room ability does for the player now. Undercity: Trap! (an opponent loses 5 life) and Archives (a card) and Catacombs (a 4/1 body) most, Forge (two +1/+1
 * counters) when the player controls a creature to put them on (with none it is worth the least), then Arena, Stash and Lost Well. The dungeons of Adventures in the Forgotten Realms:
 * the cards and bodies first (Runestone Caverns, Muiral's Graveyard, Dark Pool), then the tokens, and Oubliette (which costs the player a card and three permanents) last. The most
 * valuable room is chosen; ties go to the option listed first, so the answer is deterministic and uses no randomness. Only what the view shows is read (the battlefield is public).
 *
 * And its answer to "which dungeon do you enter" (CR 701.49a, 701.49c; purpose `dungeon`, the options are the names of the dungeons): Lost Mine of Phandelver, the shortest, whose
 * rooms all help the player, then Dungeon of the Mad Mage; Tomb of Annihilation, whose rooms cost every player life and cards, the player's own included, last.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

/** What a room is worth, by the name the card prints, for a player who controls `creatures` creatures. */
function roomValue(name: string, creatures: number): number {
  switch (name) {
    case 'Trap!':
      return 5;
    case 'Archives':
    case 'Catacombs':
      return 4;
    case 'Forge':
      return creatures > 0 ? 4 : 1;
    case 'Arena':
    case 'Stash':
      return 2;
    case 'Lost Well':
      return 1.5;
    // Lost Mine of Phandelver.
    case 'Dark Pool':
      return 2.5;
    case 'Goblin Lair':
    case 'Mine Tunnels':
      return 2;
    case 'Storeroom':
      return creatures > 0 ? 2 : 0.5;
    case 'Fungi Cavern':
      return 1.5;
    // Dungeon of the Mad Mage.
    case 'Runestone Caverns':
    case "Muiral's Graveyard":
      return 3;
    case 'Goblin Bazaar':
      return 2;
    case 'Twisted Caverns':
      return 1.5;
    // Tomb of Annihilation.
    case 'Veils of Fear':
      return 1;
    case 'Oubliette':
      return 0.5;
    default:
      return 0;
  }
}

export function chooseDungeonRoom(view: GameView, d: ChooseOptionDecision): Action {
  const creatures = view.battlefield.filter(
    (o) => o.controller === view.viewer && o.types.includes('creature'),
  ).length;
  let best: string | undefined;
  for (const option of d.options) {
    if (best === undefined || roomValue(option, creatures) > roomValue(best, creatures)) {
      best = option;
    }
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}

/** What entering a dungeon is worth, by the name of the card. */
function dungeonValue(name: string): number {
  switch (name) {
    case 'Lost Mine of Phandelver':
      return 3;
    case 'Dungeon of the Mad Mage':
      return 2;
    case 'Tomb of Annihilation':
      return 1;
    default:
      return 0;
  }
}

export function chooseDungeon(d: ChooseOptionDecision): Action {
  let best: string | undefined;
  for (const option of d.options) {
    if (best === undefined || dungeonValue(option) > dungeonValue(best)) best = option;
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}
