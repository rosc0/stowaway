# Stowaway

A frantic pixel art puzzle game: build missiles in a cargo hold that is far too small, and sink the other ship before your own hull gives out.

This is the first prototype. It has one hold, and an enemy that lobs shells on a timer, to find out whether shuffling crates feels good.

## Play

- Drag a crate to slide it, and tap to turn it. While dragging, a second finger, the mouse wheel or `R` turns it.
- Join a nose, one or more bodies and an engine in a line, then launch (or press space).
- Drag junk into the chute at the bottom right and let go. It pays a coin per square.
- Clear the top dock before the next crate lands, or it dents your hull.
- Enemy shells mark a patch of squares, then smash the crates on it and hole each square. Blasts start at 2 squares and grow to 4. Jams hole a square too.
- Carry crates over holes, but not past other crates. Let go over a hole and the crate slides to the nearest solid floor.
- Tap a hole to patch that square for 4 coins.
- Tap the belt to bring the next crate early.
- Eject destroys any crate, at a cost to your hull.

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
- `logic.test.js`: tests for the rules.
- `sprites.js`: the pixel art, drawn in code.
- `game.js`: drawing, touch, sound and screens.
- `index.html`: the page, its styles and the menus.

## Next

1. A bot that builds its own missiles, in place of the timed shells
2. Upgrades to buy with coins, shields, balance
3. Online 1v1 by invite link
