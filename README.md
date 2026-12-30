<div align="center">

<img src="apps/web/public/logo.svg" alt="" width="96" height="96">

# Commander Arena

**Play Magic: The Gathering Commander in your browser.**<br>
Free and unofficial. Play against one to three computer opponents, or with friends. Nothing to install, no account to create.

### [▶ Play now](https://commander-arena.party)

<sub>That address always runs the latest version of the game.</sub>

<br>

[![Card coverage: the share of Commander cards the game fully supports (open the report)](https://pliniosilveira.github.io/commander-arena/coverage.svg)](https://pliniosilveira.github.io/commander-arena/)

<sub>How many Commander cards the game can play today, updated every Monday. <a href="https://pliniosilveira.github.io/commander-arena/">Open the full report</a>.</sub>

<br>

[![Full tests: the result of the latest full test run on the main branch (open the runs)](https://github.com/pliniosilveira/commander-arena/actions/workflows/full.yml/badge.svg?branch=main)](https://github.com/pliniosilveira/commander-arena/actions/workflows/full.yml?query=branch%3Amain)

<sub>The latest full test run on the main branch, whether the nightly one (every night when the code has changed) or one started by hand. Green: it passed. Red: something failed. <a href="https://github.com/pliniosilveira/commander-arena/actions/workflows/full.yml?query=branch%3Amain">See the runs</a>.</sub>

</div>

## Status

Playable and still growing. You can play a full Commander game in the browser against one, two or three computer opponents, or with friends, with one of the ready-made decks or your own. Their card data ships with the game, so they start without a connection (card pictures load from Scryfall). You can also import your own Commander list from Moxfield, Archidekt, Arena or MTGO: the cards are looked up on Scryfall, checked against the Commander rules, and a report says which cards the game can play and why it cannot play the others. Only decks that follow the Commander rules and use cards the game fully supports can be played. A `Companion` section in the list is played too: the game checks the companion's condition and the commander's colors, and once per game you can pay {3} in your main phase to bring it into your hand.

What exists today:

- **The rules.** The stack, the turn structure and combat, triggered, activated and static abilities, replacement and prevention effects, tokens, copies, the common keywords, commander tax and commander damage, and split, Adventure, double-faced, meld and Saga cards.
- **The opponents.** The built-in AI plans its attacks and blocks by looking ahead, plans its mana and holds instants for a good moment. If you have an Anthropic API key, Claude can plan the opponents' turns instead (see below).
- **The table.** Every player's battlefield is a mat in their colour on one table that you move over, so cards always keep their full size: a full mat grows instead. Its battlefield is outlined in zones (creatures, artifacts and enchantments, lands), and its info column, at the outer edge of the mat, holds the life, the command zone, with the commander's card, its tax and the commander damage it dealt, and the library, graveyard and exile as piles of cards; an empty graveyard or exile keeps its place. While you choose an opponent (a target, the player an attack goes to), a click anywhere on their ground chooses them. Every step of the turn is in a bar above your hand. Your hand, a large card preview, the stack with arrows to what each spell targets, red arrows from each attacker to the player or planeswalker it attacks (faint once blocked; click an attacker, then a player or planeswalker to aim it on its own, Shift-click to send every attacker there; with many attackers, the attack panel sets how many go at each one), a game log, and a question on screen for every decision the rules ask of you. Auras and Equipment lie behind the card they are attached to, shifted to the side so half of each shows. When a card in your exile can be played, a **Play from exile** button opens the pile. Cards and tokens show their real pictures, and every card is framed in its colours (a land in the colours of its mana).
- **The game recap.** When a game ends, "See the recap" tells its story: a graph of every player's life turn by turn, the moments that decided it (each opens the game log at that point), numbers for each player, and how your own deck did. You can save it as a picture or copy it as text to share; both are made in your browser, with nothing uploaded and no card art. When you are knocked out and AI players are left, they can finish the game while you watch, or skip to its end.
- **Joke of the day.** A short Magic joke at the foot of the start screen, a different one at random each time the page loads. Contributors add them: one joke per file in `apps/web/src/jokes/`, at most 366.
- **The record of each deck.** The deck lists show the games and wins of each of your decks; **Record** adds the average length, your most common way of losing, and the same numbers for each version of the deck, with the cards that changed. A game you concede in your first three turns is not counted. The record stays in your browser, or, if you sign in, is kept with your account.
- **Optional sign-in.** Sign in with Google, Discord or GitHub to keep your saved decks and their records on all your devices; your name then shows on your side of the table. Nothing else changes, and the game works the same without an account. The [privacy page](https://commander-arena.party/privacy.html) says what is stored and how to delete it.
- **Play with friends.** Signed in, make a table and send its link; friends need no account. Up to four players, with or without AI players. The lobby shows who is connected and lets you set the turn order, remove a player and play again with the same friends after a game. A player whose page reloads or loses its connection gets their seat back, the host included.
- **One hundred and eighty ready-made decks**, listed below. You can switch off the ones you don't want offered.

What does not exist yet: games with more than four players, an opponent that plans several turns ahead, and animation beyond combat damage, deaths, exiles and dice rolls. `docs/ROADMAP.md` has the full list.

## How to start a game

1. Open the game with the link above.
2. Under **Play solo**, choose the number of opponents (1, 2 or 3).
3. Press **Start game**, then pick a deck for you and one for each opponent (or press one of the **Random** buttons).

The free first mulligan, the opponent (built-in AI or Claude), your account, the theme and the seed of the next game are on the **Settings** screen, under the start screen's **Settings** button.

The ready-made decks work without any setup:

| Deck | What it does |
| --- | --- |
| Giada Angels | A flying Angel deck led by Giada, Font of Hope. |
| Sai Artifacts | An artifact deck led by Sai, Master Thopterist. |
| Ghalta Dinosaurs | A big-creature Dinosaur deck led by Ghalta, Primal Hunger. |
| Lathliss Dragons | A Dragon deck led by Lathliss, Dragon Queen. |
| Ghoulcaller Gisa Zombies | A Zombie deck led by Ghoulcaller Gisa. |
| Witherbloom Pestilence | Sacrifice creatures and overwhelm your opponent with Pests. Led by Dina, Essence Brewer. |
| Token Triumph | A Commander precon led by Emmara, Soul of the Accord. |
| Lorehold Spirit | A Commander precon led by Quintorius, History Chaser. |
| Grave Danger | A Commander precon led by Gisa and Geralf. |
| Prismari Artistry | A Commander precon led by Rootha, Mastering the Moment. |
| Lorehold Legacies | A Commander precon led by Osgir, the Reconstructor. |
| Eternal Might | A Commander precon led by Temmet, Naktamun's Will. |
| First Flight | A Commander precon led by Isperia, Supreme Judge. |
| Temur Roar | A Commander precon led by Eshki, Temur's Roar. |
| Silverquill Influence | A Commander precon led by Killian, Decisive Mentor. |
| Silverquill Statement | A Commander precon led by Breena, the Demagogue. |
| Jeskai Striker | A Commander precon led by Shiko and Narset, Unified. |
| Quandrix Unlimited | A Commander precon led by Zimone, Infinite Analyst. |
| Multiverse Reforged | A Commander precon led by Jace, Multiverse Architect. |
| Death Toll | A Commander precon led by Winter, Cynical Opportunist. |
| Quick Draw | A Commander precon led by Stella Lee, Wild Card. |
| Hatsune Miku | A Commander precon led by Trostani, Selesnya's Voice. |
| Witherbloom Witchcraft | A Commander precon led by Willowdusk, Essence Seer. |
| Goblin Storm | A Commander precon led by Zada, Hedron Grinder. |
| Sliver Swarm | A Commander precon led by Sliver Gravemother. |
| Food and Fellowship | A Commander precon led by Frodo, Adventurous Hobbit and Sam, Loyal Attendant. |
| Mardu Surge | A Commander precon led by Zurgo Stormrender. |
| Blight Curse | A Commander precon led by Auntie Ool, Cursewretch. |
| Angels: They're Just Like Us, but Cooler and with Wings | A Commander precon led by Bruna, the Fading Light. |
| Sultai Arisen | A Commander precon led by Teval, the Balanced Scale. |
| Dance of the Elements | A Commander precon led by Ashling, the Limitless. |
| Abzan Armor | A Commander precon led by Felothar the Steadfast. |
| Scions & Spellcraft | A Commander precon led by Y'shtola, Night's Blessed. |
| Limit Break | A Commander precon led by Cloud, Ex-SOLDIER. |
| Ahoy Mateys | A Commander precon led by Admiral Brass, Unsinkable. |
| Living Energy | A Commander precon led by Saheeli, Radiant Creator. |
| Federation Fleet | A Commander precon led by Jean-Luc Picard, Luminary. |
| Revival Trance | A Commander precon led by Terra, Herald of Hope. |
| Counter Blitz | A Commander precon led by Tidus, Yuna's Guardian. |
| Counter Intelligence | A Commander precon led by Kilo, Apogee Mind. |
| Riders of Rohan | A Commander precon led by Éowyn, Shieldmaiden. |
| Hosts of Mordor | A Commander precon led by Sauron, Lord of the Rings. |
| Elven Council | A Commander precon led by Galadriel, Elven-Queen. |
| Party Time | A Commander precon led by Nalia de'Arnise. |
| Mind Flayarrrs | A Commander precon led by Captain N'ghathrod. |
| Draconic Dissent | A Commander precon led by Firkraag, Cunning Instigator. |
| Desert Bloom | A Commander precon led by Yuma, Proud Protector. |
| Planeswalker Party | A Commander precon led by Commodore Guff. |
| Exit from Exile | A Commander precon led by Faldorn, Dread Wolf Herald. |
| Grand Larceny | A Commander precon led by Gonti, Canny Acquisitor. |
| Jump Scare! | A Commander precon led by Zimone, Mystery Unraveler. |
| Most Wanted | A Commander precon led by Olivia, Opulent Outlaw. |
| World Shaper | A Commander precon led by Szarel, Genesis Shepherd. |
| Plunder the Graves | A Commander precon led by Meren of Clan Nel Toth. |
| Squirreled Away | A Commander precon led by Hazel of the Rootbloom. |
| Revenant Recon | A Commander precon led by Mirko, Obsessive Theorist. |
| Endless Punishment | A Commander precon led by Valgavoth, Harrower of Souls. |
| Animated Army | A Commander precon led by Bello, Bard of the Brambles. |
| Miracle Worker | A Commander precon led by Aminatou, Veil Piercer. |
| Family Matters | A Commander precon led by Zinnia, Valley's Voice. |
| Peace Offering | A Commander precon led by Ms. Bumbleflower. |
| Blame Game | A Commander precon led by Nelly Borca, Impulsive Accuser. |
| Deep Clue Sea | A Commander precon led by Morska, Undersea Sleuth. |
| Deadly Disguise | A Commander precon led by Kaust, Eyes of the Glade. |
| Quantum Quandrix | A Commander precon led by Adrix and Nev, Twincasters. |
| Witherbloom Pestilence | Sacrifice creatures, brew new life, and overwhelm your opponent with Pests. Commander: Dina, Essence Brewer. |
| Planar Portal | A Commander precon led by Prosper, Tome-Bound. |
| Creative Energy | A Commander precon led by Satya, Aetherflux Genius. |
| Fae Dominion | A Commander precon led by Tegwyll, Duke of Splendor. |
| Eldrazi Incursion | A Commander precon led by Ulalek, Fused Atrocity. |
| Graveyard Overdrive | A Commander precon led by Disa the Restless. |
| Veloci-Ramp-Tor | A Commander precon led by Pantlaza, Sun-Favored. |
| Explorers of the Deep | A Commander precon led by Hakbal of the Surging Soul. |
| Virtue and Valor | A Commander precon led by Ellivere of the Wild Court. |
| Elven Empire | A Commander precon led by Lathril, Blade of the Elves. |
| Blood Rites | A Commander precon led by Clavileño, First of the Blessed. |
| Dungeons of Death | A Commander precon led by Sefris of the Hidden Ways. |
| Enduring Enchantments | A Commander precon led by Anikthea, Hand of Erebos. |
| Tricky Terrain | A Commander precon led by Omo, Queen of Vesuva. |
| Eldrazi Unbound | A Commander precon led by Zhulodok, Void Gorger. |
| Urza's Iron Alliance | A Commander precon led by Urza, Chief Artificer. |
| Mishra's Burnished Banner | A Commander precon led by Mishra, Eminent One. |
| Draconic Rage | A Commander precon led by Vrondiss, Rage of Ancients. |
| Vampiric Bloodline | A Commander precon led by Strefan, Maurer Progenitor. |
| 20 Ways to Win | A Commander precon led by Go-Shintai of Life's Origin. |
| We Are The Borg | A Commander precon led by The Borg Queen. |
| Chaos Incarnate | A Commander precon led by Kardur, Doomscourge. |
| From Cute to Brute | A Commander precon led by Esika, God of the Tree // The Prismatic Bridge. |
| Everyone's Invited | A Commander precon led by Morophon, the Boundless. |
| Heads I Win, Tails You Lose | A Commander precon led by Okaun, Eye of Chaos and Zndrsplt, Eye of Wisdom. |
| Draconic Destruction | A Commander precon led by Atarka, World Render. |
| Rebellion Rising | A Commander precon led by Neyali, Suns' Vanguard. |
| Corrupting Influence | A Commander precon led by Ixhel, Scion of Atraxa. |
| Raining Cats and Dogs | A Commander precon led by Rin and Seri, Inseparable. |
| Legends' Legacy | A Commander precon led by Dihada, Binder of Wills. |
| Avengers Assemble | A Commander precon led by Captain America, Team Leader. |
| Painbow | A Commander precon led by Jared Carthalion. |
| Bedecked Brokers | A Commander precon led by Perrie, the Pulverizer. |
| Cabaretti Cacophony | A Commander precon led by Kitt Kanto, Mayhem Diva. |
| Maestros Massacre | A Commander precon led by Anhelo, the Painter. |
| Obscura Operation | A Commander precon led by Kamiz, Obscura Oculus. |
| Doom Prevails | A Commander precon led by Doctor Doom, King of Latveria. |
| Turtle Power! | A Commander precon led by Heroes in a Half Shell. |
| The Fantastic Four | A Commander precon led by Mister Fantastic. |
| Hail, Caesar | A Commander precon led by Caesar, Legion's Emperor. |
| Mutant Menace | A Commander precon led by The Wise Mothman. |
| Wakanda Forever | A Commander precon led by T'Challa, the Black Panther. |
| Landing Party | A Commander precon led by Commander Spock. |
| Forces of the Imperium | A Commander precon led by Inquisitor Greyfax. |
| Riveteer Rampage | A Commander precon led by Henzie "Toolbox" Torre. |
| Land's Wrath | A Commander precon led by Obuun, Mul Daya Ancestor. |
| Necron Dynasties | A Commander precon led by Szarekh, the Silent King. |
| Aura of Courage | A Commander precon led by Galea, Kindler of Hope. |
| Spirit Squadron | A Commander precon led by Millicent, Restless Revenant. |
| Buckle Up | A Commander precon led by Kotori, Pilot Prodigy. |
| Coven Counters | A Commander precon led by Leinore, Autumn Sovereign. |
| The Ruinous Powers | A Commander precon led by Abaddon the Despoiler. |
| Prismari Performance | A Commander precon led by Zaffai, Thunder Conductor. |
| Science! | A Commander precon led by Dr. Madison Li. |
| Tyranid Swarm | A Commander precon led by The Swarmlord. |
| Scrappy Survivors | A Commander precon led by Dogmeat, Ever Loyal. |
| Undead Unleashed | A Commander precon led by Wilhelt, the Rotcleaver. |
| Sneak Attack | A Commander precon led by Anowon, the Ruin Thief. |
| Phantom Premonition | A Commander precon led by Ranar the Ever-Watchful. |
| Arcane Maelstrom | A Commander precon led by Kalamax, the Stormsire. |
| Enhanced Evolution | A Commander precon led by Otrimi, the Ever-Playful. |
| Ruthless Regiment | A Commander precon led by Jirina Kudro. |
| Symbiotic Swarm | A Commander precon led by Kathril, Aspect Warper. |
| Arm for Battle | A Commander precon led by Wyleth, Soul of Steel. |
| Upgrades Unleashed | A Commander precon led by Chishiro, the Shattered Blade. |
| Reap the Tides | A Commander precon led by Aesi, Tyrant of Gyre Strait. |
| Exquisite Invention | A Commander precon led by Saheeli, the Gifted. |
| Merciless Rage | A Commander precon led by Anje Falkenrath. |
| Faceless Menace | A Commander precon led by Kadena, Slinking Sorcerer. |
| Mystic Intellect | A Commander precon led by Sevinne, the Chronoclasm. |
| Adaptive Enchantment | A Commander precon led by Estrid, the Masked. |
| Breed Lethality | A Commander precon led by Atraxa, Praetors' Voice. |
| Built from Scratch | A Commander precon led by Daretti, Scrap Savant. |
| Swell the Host | A Commander precon led by Ezuri, Claw of Progress. |
| Timeless Wisdom | A Commander precon led by Gavi, Nest Warden. |
| Odds and Ends | A Commander precon led by Yennett, Cryptic Sovereign. |
| Nature of the Beast | A Commander precon led by Marath, Will of the Wild. |
| Klingon Fury | A Commander precon led by Worf, Defiant Commander. |
| Primal Genesis | A Commander precon led by Ghired, Conclave Exile. |
| Subjective Reality | A Commander precon led by Aminatou, the Fateshifter. |
| Nature's Vengeance | A Commander precon led by Lord Windgrace. |
| Devour for Power | A Commander precon led by The Mimeoplasm. |
| Wade into Battle | A Commander precon led by Kalemne, Disciple of Iroas. |
| Arcane Wizardry | A Commander precon led by Inalla, Archmage Ritualist. |
| Draconic Domination | A Commander precon led by The Ur-Dragon. |
| Feline Ferocity | A Commander precon led by Arahbo, Roar of the World. |
| Vampiric Bloodlust | A Commander precon led by Edgar Markov. |
| Evasive Maneuvers | A Commander precon led by Derevi, Empyrial Tactician. |
| Guided by Nature | A Commander precon led by Freyalise, Llanowar's Fury. |
| Heavenly Inferno | A Commander precon led by Kaalia of the Vast. |
| Entropic Uprising | A Commander precon led by Yidris, Maelstrom Wielder. |
| Invent Superiority | A Commander precon led by Breya, Etherium Shaper. |
| Open Hostility | A Commander precon led by Saskia the Unyielding. |
| Stalwart Unity | A Commander precon led by Kynaios and Tiro of Meletis. |
| Call the Spirits | A Commander precon led by Daxos the Returned. |
| Seize Control | A Commander precon led by Mizzix of the Izmagnus. |
| Forged in Stone | A Commander precon led by Nahiri, the Lithomancer. |
| Peer Through Time | A Commander precon led by Teferi, Temporal Archmage. |
| Sworn to Darkness | A Commander precon led by Ob Nixilis of the Black Oath. |
| Eternal Bargain | A Commander precon led by Oloro, Ageless Ascetic. |
| Mind Seize | A Commander precon led by Jeleva, Nephalia's Scourge. |
| Power Hungry | A Commander precon led by Prossh, Skyraider of Kher. |
| Counterpunch | A Commander precon led by Ghave, Guru of Spores. |
| Mirror Mastery | A Commander precon led by Riku of Two Reflections. |
| Political Puppets | A Commander precon led by Zedruu the Greathearted. |
| Deathdancer Xira | A Commander precon led by Xira Arien. |
| Enchantress Rubinia | A Commander precon led by Rubinia Soulsinger. |
| Blast from the Past | A Commander precon led by Sarah Jane Smith and The Fourth Doctor. |
| Call for Backup | A Commander precon led by Bright-Palm, Soul Awakener. |
| Cavalry Charge | A Commander precon led by Sidar Jabari of Zhalfir. |
| Divine Convocation | A Commander precon led by Kasla, the Broken Halo. |
| Growing Threat | A Commander precon led by Brimaz, Blight of Oreskos. |
| Masters of Evil | A Commander precon led by Davros, Dalek Creator. |
| Paradox Power | A Commander precon led by The Thirteenth Doctor and Yasmin Khan. |
| Timey-Wimey | A Commander precon led by Rose Tyler and The Tenth Doctor. |
| Tinker Time | A Commander precon led by Gimbal, Gremlin Prodigy. |

## Playing with your own deck

Press **Import a deck** and paste a Commander list copied from Moxfield, Archidekt, Arena or MTGO. The game looks the cards up, checks the list against the Commander rules, and tells you which cards it can play.

On Archidekt you can also paste a link instead: a deck's link brings that deck, a folder's link brings the public decks in it and its subfolders, and a player's page (`archidekt.com/u/name`) brings all of that player's public decks. If a deck with the same name is already saved, the game asks before replacing it.

A deck can be played only when the game supports every card in it. The game never guesses at a card it does not fully understand, so a card is either supported or not. If some of your cards are not supported yet, the report says why, and the button **Ask for support on GitHub** opens a request with everything already filled in. You only press Submit. Requests are worked through in the order they arrive.

Your imported decks are saved in your browser and appear on the **My decks** page. There you can also switch off a ready-made deck, so it is no longer offered or picked at random.

No list? With an Anthropic API key (the one the Claude opponent uses, see below), press **Build a deck with Claude** under the paste box or on **My decks** and describe the deck you want. Claude picks the cards, the game fills the deck only with cards it can play, and the deck is saved and shown as card pictures. You can ask for changes in the same conversation; the running cost is shown.

## Controls

- **Click or drag** a card to play it.
- **Move the table** (the game opens on the whole table) by dragging it (on a card too) or with **Shift** and the mouse wheel. The mouse wheel, a two-finger scroll or a pinch zooms around the pointer, close enough to read every card; **Z** switches between the cards at full size and the whole table, **H** brings your own mat back, and **-** and **+** zoom out and in.
- **Double-click an opponent's name** to give them a name of your own. This browser remembers it.
- **Hover** over a card to see it larger. Any action you take closes it. A double-faced card in your hand, graveyard or exile has a button in the preview, and the key **T**, that turn it to its other face.
- **Space** passes or confirms. The button always says where it takes you.
- **P** passes the rest of your turn. **Esc** cancels.
- **Shortcuts**, at the bottom right of the game screen next to the log and **Settings**, lists every key.
- **Ctrl+Z** takes back a small action, such as tapping a land for mana.
- **F** turns Full Control on or off. With it on, the game stops at every step so you can respond. With it off, the game also answers for you the two questions of "Partner with" when the partner is your commander and in plain sight: it cannot be in your library, so nobody searches.

If the opponent makes a move you think is a mistake, press **That was a dumb move** in the log: it opens a GitHub issue with a replay of the game for you to submit, so the AI can learn from it. **Report issue**, for anything else that looks wrong, does the same with your words and the data of the whole game.

Every finished game is kept on your device only, in this browser (the last 200 games, up to 10 MB). **Help us improve the AI**, at the foot of the start screen's **Settings**, can delete them or share them all: it downloads one file and opens a GitHub issue to drag it into. The file holds every move and every decklist of those games, and it becomes public once the issue is submitted; GitHub needs an account.

The game passes for you when there is nothing to decide, and it always stops to show you an opponent's spell before it happens. **Settings** has the theme, text size, card size (Normal, Large or Huge: your hand, the board and the highlight box), animation speed, the turn sound (a short chime when a turn starts, on by default), the end-game music (a fanfare for a win, a slow tune for a loss, on by default), where the game stops, and Concede.

## Playing against Claude (bring your own key)

The built-in AI is the main way to play. If you have an Anthropic API key, Claude can be your opponent instead:

1. On the start screen, open **Settings** and press the small link **Play against Claude (your API key)** under **Opponents**. The **Claude opponent** page says how to get a key, step by step, with a rough cost per game.
2. Paste your key and save it. From then on, **Settings** offers **Built-in AI** or **Claude** as the opponent, under **Opponents**.

How it works: Claude plans each opponent's turn and the built-in AI carries the plan out. Claude Haiku checks whether a plan still holds, Claude Sonnet makes the plans (and decides the mulligan), and Claude Opus is asked only when a turn may decide the game; you can choose one model for everything instead. With several opponents, each has its own plan.

- **Cost.** The calls are billed to your Anthropic account. Settings shows this game's tokens and an estimated cost.
- **The cache timer.** Claude's calls are cheaper while Anthropic still remembers the game, which it promises for 5 minutes after each call starts (it may last longer). When the game has waited on you for 2 minutes, a small countdown appears by "Priority". When it runs out it stays, in red, as "Taking too long"; its tooltip says why. Nothing happens in the game: Claude's next call may just cost a little more (a few cents with the default models).
- **Your key.** It is kept in this browser only and sent only to Anthropic's API, directly from your browser. It is never part of a game record, a report or a shared game. **Forget key** removes it.
- **Who is deciding.** A badge by the opponent's name says Claude, Claude planning, or the offline AI when Claude cannot answer (no connection, an error, a timeout, a refusal or a plan it could not use); the log says why.
- **Fair play.** Claude sees only what the opponent's seat may see, never your hand. Its reasoning is not shown during the game, since it would give away the opponent's hand and intentions; it is kept with the finished game, for the analysis of the AI.

## Story campaigns (account and your own key)

On the live site, signed in and with an Anthropic API key saved, press **Campaigns** in the start screen's **Story campaign** card. Claude tells you a story as your Dungeon Master, and its battles are real games.

1. Pick one of your decks (the campaign keeps its own copy), a length (short, medium or long) and how often it fights (a battle about every 10, 5 or 3 scenes), and describe the adventure you want. Claude proposes a plan; talk it over until you accept it. The plan screen shows a rough cost.
2. Each scene ends with a few suggested actions, or write your own. The cost so far is always shown. The story draws on real cards for its places, spells, items and creatures: a scene opens with the art of one it names, and the **Codex** beside the story keeps them all, with the people and factions you met and how they seem to feel about you.
3. When the story reaches a fight, Claude builds the enemy's deck from the story, and you play it. Ordinary battles are played by the built-in AI, once: win or lose, the story goes on from what happened. A boss can be played by Claude (it costs more) and fought again after a loss, or left behind.
4. The story may give you cards. A found card waits in your inventory, and you can swap it into your deck between battles. **View your deck** shows the campaign's copy, by card type. A quest card must be in your deck until its quest ends. The game checks every card: it must be one it fully supports, in your commander's colors, and not one you already have.
5. A finished campaign can be reread, or opened again for a new chapter. You can keep 3 campaigns, finished ones included.

Leaving a battle, or closing the page during one, counts as a loss.

## What to expect

- You play Commander against one to three computer opponents, or at a table of up to four with friends (sign-in needed only to make the table).
- The opponent never looks at your hand or at the order of any deck.
- Most common cards work, but not all of them. The picture at the top of this page shows the current share.
- Importing a deck and loading card pictures need an internet connection. The ready-made decks start without one, with plain card frames in place of pictures.
- The game is still growing. If something looks wrong, please [open an issue](https://github.com/pliniosilveira/commander-arena/issues).

## For developers

The game is open source. You need Node 22 and pnpm.

```sh
git clone https://github.com/pliniosilveira/commander-arena.git
cd commander-arena
pnpm install
pnpm dev
```

`CONTRIBUTING.md` explains how to contribute, `AGENTS.md` lists every command and the rules of the codebase, and the `docs/` folder holds the specification, the architecture, the roadmap and the rules coverage.

## Support the project

Enjoying Commander Arena? I build it in my spare time and it is free for everyone: every card, deck and feature is open to all. If it has earned a spot in your playgroup, please [tap for a little mana for the project](https://github.com/sponsors/pliniosilveira) on GitHub Sponsors. Sponsoring unlocks nothing in the game; the start screen has the same link.

## Credits

- Card data and images: [Scryfall](https://scryfall.com).
- Mana symbols: the [Mana](https://mana.andrewgioia.com) icon font by Andrew Gioia (font under the SIL Open Font License 1.1, stylesheet under the MIT License). The symbol drawings are property of Wizards of the Coast.
- Magic: The Gathering, its card names, text and images are property of Wizards of the Coast.

## Fan Content Policy

Commander Arena is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. © Wizards of the Coast LLC.

## License

The code is released under the MIT License (see `LICENSE`). The license covers the code only. Magic: The Gathering card names, text and images are property of Wizards of the Coast and are not covered by it.
