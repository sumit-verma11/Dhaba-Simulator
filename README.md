# Highway Dhaba

A first-person Indian roadside dhaba simulator for the web. Inherit Bauji's crumbling dhaba on NH-44,
cook rotis in the tandoor, serve truckers on charpais, and turn it into the most famous stop on the highway.

Built with TypeScript, React Three Fiber, Rapier and Zustand. Runs in any modern browser.

## Play locally

```bash
npm install
npm run dev
```

Controls: WASD to move, Shift to run, mouse to look, Esc to pause.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Production build into `dist/` |
| `npm run screenshot` | Renders morning, golden-hour and night screenshots into `screenshots/` |

## Deploy (free, Cloudflare Pages)

Every push to `main` runs tests and the build. To also publish the game:

1. Create a free Cloudflare account, then **Workers & Pages → Create → Pages → Direct upload**, and name the project `highway-dhaba`.
2. Create an API token: **My Profile → API Tokens → Create Token → "Edit Cloudflare Workers"** template (it includes Pages).
3. In this GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**, add
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (shown on the Cloudflare dashboard home, right side).

The game then deploys to `https://highway-dhaba.pages.dev` on every push.

## Assets

All third-party assets are CC0 and listed in `CREDITS.md`. Poly Haven textures are fetched with the
**Fetch Poly Haven assets** workflow (Actions tab).
