# Stowaway

A frantic pixel art puzzle game: build missiles in a cargo hold that is far too small, and sink the other ship before your own hull gives out.

This is the first prototype. Play a bot that runs its own hold by the same rules, or a friend on another phone. Either way you can watch their hold on the enemy ship.

## Play

- Drag a crate to slide it, and tap to turn it. While dragging, a second finger, the mouse wheel or `R` turns it.
- Put a nose and an engine together, with as many middles and corners between them as you dare, then launch (or press space). Parts lock for good when you put them down touching.
- Longer is stronger, and much stronger: 2 squares do 2 damage, 6 do 11, 10 do 35 and 13 would sink a full hull. Small ones make up for it by blasting more floor for their size.
- One hit destroys a whole rocket, and missiles often go for rockets being built.
- Drag junk into the chute at the bottom right and let go. It pays a coin per square.
- Clear the top dock before the next crate lands, or it dents your hull.
- An incoming missile marks a patch of squares, then smashes the crates on it, holes each square and hurts the hull. Bigger missiles and longer matches mean bigger blasts. Yours do the same to them. Jams hole a square too.
- Carry crates over holes, but not past other crates. Let go over a hole and the crate slides to the nearest solid floor.
- Tap a hole to patch that square for 4 coins.
- Tap the belt to bring the next crate early.
- Eject destroys any crate, at a cost to your hull.

## Play a friend

Open the link, tap Play a friend, type a name and pick someone from the list. Everyone online shares one room for now (`ROOM` in `game.js`), and any number of pairs can play at once.

There is no server of our own. Messages go through two free public MQTT brokers (EMQX and HiveMQ), which anyone can read, so they only carry names and the state of the game. They are meant for testing: before sharing the game widely, move `net.js` to a private service. Each phone is in charge of its own ship, so a determined cheat could cheat.

## Run it

There is no build step and nothing to install. The page uses JavaScript modules, so it needs a local server:

```
npm start
```

Then open http://localhost:8000. `npm start` uses Python 3; any static file server works.

## Test

```
npm test
```

Uses Node's built-in test runner.

## Files

- `logic.js`: the rules, as plain functions on a JSON game state. Balance numbers are in `RULES`, crate shapes in `SHAPES`.
- `bot.js`: the enemy, which plays through `logic.js` one action at a time.
- `lobby.js`: who is in the room, who plays whom, and the messages of a match.
- `net.js`: the connection to the message brokers.
- `online-check.js`: plays two pretend players over the real brokers (also runs on GitHub when the networking changes).
- `*.test.js`: tests for the rules, the bot and the lobby.
- `sprites.js`: the pixel art, drawn in code.
- `game.js`: drawing, touch, sound and screens.
- `index.html`: the page, its styles and the menus.

## Next

1. Upgrades to buy with coins, shields, balance
2. A private message service, if the game goes wider
