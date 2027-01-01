# ![Space Runner](./assets/title.png)

This is a simple shoot-em-up game that I created for a technical test for **Play'n'Go**.

The game uses React, [PixiJS](https://pixijs.com/), and [pixi-reactive](https://mcastiello.github.io/pixi-reactive/). Play it on [GitHub Pages](https://mcastiello.github.io/spacerunner/).

You can install Space Runner as a standalone web app from a supported browser.

## Controls

Select **Start** to begin a round. The game scrolls horizontally in landscape and upward in portrait.

- **Desktop.** Use the arrow keys to steer and press **Space** to fire a two-rocket volley.
- **Mobile.** Hold the joystick to fire automatically and drag its center to steer. Release it to stop. The ship starts farther from the edge to leave room for the joystick. The game requests fullscreen when the browser allows it and keeps it active through the score screen.

## Scoring and lives

The points counter in the top right uses at least six digits, with leading zeroes, such as `Points: 000000`.

| Target destroyed | Points |
| --- | ---: |
| Alien torpedo | 1 |
| Alien ship | 10 |
| Asteroid | 100 |

You start each round with **3 lives**, shown as small ships at the top left. An unprotected collision with an alien ship, torpedo, or asteroid costs a life. If you have lives left, a replacement flies in from the edge and blinks for **5 seconds** of invulnerability from the time of the hit. You regain control once the ship finishes entering.

## Alien attacks

Aliens enter at varied positions along the far edge and steer as they cross the screen. Their spawn interval starts at **2 seconds** and gradually shortens to the time it takes a ship to enter fully and clear the edge by **10 pixels**. The active ship limit scales with how many ships fit along the flight direction with that spacing.

Each alien initially fires at random intervals of **200 to 1,000 milliseconds**. Over the first **3 minutes**, the upper end gradually drops to **400 milliseconds**, so shots become more frequent. Alien torpedoes pass through alien ships, and your rockets pass through your own ship.

## Asteroids and pickups

Asteroids spawn on a random timer of **30 to 45 seconds**, starting when the round begins and resetting after each spawn. At most one asteroid is active at a time. It travels straight across the screen at **one-third** an alien ship's forward speed and rotates once along the way. Aliens and their torpedoes pass beneath it unharmed.

Each rocket counts as **1 hit**. The asteroid briefly flashes red when hit, cracks at **12 hits**, and breaks apart at **20 hits**. Ramming it while unprotected deals **3 hits** of damage and costs a life.

An asteroid destroyed during an ongoing round has a **66% chance** to drop one pickup. It makes one roll from 1 to 100.

| Roll | Drop |
| --- | --- |
| 1 to 33 | Shield |
| 34 to 66 | Extra life |
| 67 to 100 | Nothing |

Pickups drift from the center of the explosion at asteroid speed. Fly into one with your ship to collect it. The gold-lit mini-ship gives you one extra life, up to **5 lives**. A life can still drop when you already have five lives.

### Shields

Collect the rippling blue orb to surround your ship with a shield for **20 seconds**. The shield icon and countdown appear below the lives counter. The bubble blinks during the final **4 seconds** and protects you until the timer reaches zero. Collecting another shield restarts the timer at 20 seconds.

Alien ships and torpedoes that touch the bubble blow up and award their usual points. Your ship can pass through an asteroid safely while shielded. Use rockets to damage the asteroid.

## End of a round

After you lose your last life, the game shows your final score with the same six-digit minimum. Select **Back** to return to the start screen or **Exit** to leave the game. **Share** sends a score card with your zero-padded score and the game link through the browser's native share feature when image sharing is supported.

## Development

Use Node.js 24 and pnpm.

- `pnpm install` installs the locked dependencies.
- `pnpm dev` builds and serves the game locally.
- `pnpm lint` and `pnpm typecheck` check the source.
- `pnpm test` checks collision and scoring behavior.
- `pnpm build` creates the static site in `dist/`. The GitHub Actions workflow builds and publishes it to GitHub Pages on pushes to `master`.

**Special Tanks** to my lovely wife [Elisa Moriconi](http://elisamoriconi.com) who made the assets for the game.
