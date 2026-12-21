## Feature development

- For non-trivial implementation, fixes, and refactors, read
  `.github/skills/senior-feature-dev/SKILL.md`, inspect first, present a plan,
  and wait for user approval before changing code. For trivial changes, give
  a short note and proceed. An explicitly approved plan is approval to implement.
- Ask about design-affecting ambiguities and report what was not verified.
- Do not create branches, commits or PRs, push, deploy, or perform destructive
  operations without the user's explicit request or approval.

## Repository context

- This repository is the Stand operator frontend: React 18, TypeScript, Vite, Tailwind CSS, and React Router. The backend is maintained separately.
- Common commands: `npm run dev`, `npm run build`, `npm test`, and `npm run lint`. CI validates pull requests to `dev` and `main`.
- Cognito OAuth uses PKCE. Tokens belong in `sessionStorage` through `src/auth/authStorage.ts`; never put auth tokens in `localStorage`.
- `useAuth()` provides authentication/session actions. `useCurrentUser()` loads the backend user and plan.
- Route API requests through the exported `api` singleton in `src/api/api.ts`, which attaches the ID token. Direct `fetch` is appropriate only for flows such as Cognito token exchange and presigned object uploads.
- Canonical game IDs are uppercase (`T1MER`, `RULET4`, `L3TRAS`, `EMPAREJA2`, `IMPOSTOR`). Normalize external game type strings with `normalizeGameType()` in `src/core/gameTypeMap.ts`.
- Game modules live in `src/games/<id>/`; register each `GameDefinition` in `src/games/index.ts`. Follow the scoped instructions in `.github/instructions/` for React/API and game architecture changes.
- Auth tokens use `sessionStorage`; game selection (`gameId`, `gameName`, `gameType`) and operator preferences use `localStorage`.
- Check `docs/new-game-playbook.md` when adding a game and `docs/operator-game-ui.md` for operator game layout and validation conventions.
- Do not assume backend behavior from frontend types. Backend implementation and its validation are outside this repository.
- When the sibling backend checkout is available, [Copilot setup](../../stand-backend/docs/modelos/COPILOT.md) explains the shared PyCharm setup and discovery limitations.

## Kivly integration development

Before implementing or changing frontend behavior for Kivly, read the
[Kivly integration skill](../../stand-backend/.github/skills/kivly-integrations/SKILL.md)
and the package references relevant to the task. Use its bundled
[OpenAPI contract](../../stand-backend/.github/skills/kivly-integrations/references/openapi.json)
as the source of truth for upstream operations and schemas. From the frontend
directory, use
`python ../stand-backend/.github/skills/kivly-integrations/scripts/inspect_api.py search <term>`
and `python ../stand-backend/.github/skills/kivly-integrations/scripts/inspect_api.py operation METHOD /api/v1/path`
to find and inspect operations instead of guessing.
Also consult the backend's
[Kivly connection contract](../../stand-backend/docs/integraciones/KIVLY_CONNECTION.md) and
[integration behavior](../../stand-backend/docs/integraciones/KIVLY_INTEGRATION.md) when
working with application-facing endpoints or participant flows. Keep frontend
types and behavior aligned with those contracts, and do not infer upstream API
behavior from frontend types.
These cross-repository references require `stand-backend` alongside this
repository. If unavailable, report the limitation and request the relevant
contract; do not guess.
