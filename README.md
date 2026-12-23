# Space Runner
This is a simple shoot-em-up game that I created for a technical test for **Play'n'Go**.

The game uses React, [PixiJS](https://pixijs.com/), and [pixi-reactive](https://mcastiello.github.io/pixi-reactive/). Play it on [GitHub Pages](https://mcastiello.github.io/spacerunner/).

## Development

Use Node.js 24 and pnpm.

- `pnpm install` installs the locked dependencies.
- `pnpm dev` builds and serves the game locally.
- `pnpm lint` and `pnpm typecheck` check the source.
- `pnpm test` checks collision and scoring behavior.
- `pnpm build` creates the static site in `dist/`. The GitHub Actions workflow builds and publishes it to GitHub Pages on pushes to `master`.

## Controls
Click **Start** to begin the game.

Control the ship with the arrows (*left*, *right*, *top* and *down*) and you can shoot the enemies pressing the *space bar*.

On mobile, hold and drag the joystick to steer while firing. Release it to stop.

The game scrolls horizontally in landscape and upward in portrait. Destroy an enemy torpedo to earn 1 point, or an alien ship to earn 10 points.

When an alien ship or torpedo hits you, the game shows your final score. Select **Back** to return to the start screen.

**Special Tanks** to my lovely wife [Elisa Moriconi](http://elisamoriconi.com) who made the assets for the game.
