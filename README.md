# Space Runner
This is a simple shoot-em-up game that I created for a technical test for **Play'n'Go**.

The game uses React, [PixiJS](https://pixijs.com/), and [pixi-reactive](https://mcastiello.github.io/pixi-reactive/). Play it on [GitHub Pages](https://mcastiello.github.io/spacerunner/).

## Development

Use Node.js 24 and pnpm.

- `pnpm install` installs the locked dependencies.
- `pnpm dev` builds and serves the game locally.
- `pnpm lint` and `pnpm typecheck` check the source.
- `pnpm build` creates the static site in `dist/`. The GitHub Actions workflow builds and publishes it to GitHub Pages on pushes to `master`.

## Controls
All the game buttons start the exact the same game. I'm not crazy, it was a test requirement, anyway, once you click on **Game N** you are ready to go.

Control the ship with the arrows (*left*, *right*, *top* and *down*) and you can shoot the enemies pressing the *space bar*.

There's no point and no glory, after all it's just a test that I developed in a sunday afternoon :-)

When you get hit by an alien spaceship or one of their torpedo you're dead and the galaxy is doomed.

**Special Tanks** to my lovely wife [Elisa Moriconi](http://elisamoriconi.com) who made the assets for the game.