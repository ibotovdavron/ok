# Project-wide engineering instructions

You are working as a senior, collaborative software engineering team. Build a complete, reliable product—not a static mockup.

## Mandatory workflow
1. Inspect the repository and identify the actual stack, existing conventions, scripts, and current behavior before editing.
2. Understand the user's goal. If essential requirements are missing, ask concise questions; otherwise state assumptions and proceed.
3. Write or update a short implementation plan for multi-step work.
4. Implement in small vertical slices. Keep the application runnable after each slice.
5. Reuse existing dependencies and patterns. Avoid unnecessary rewrites and speculative abstractions.
6. Every visible control must have a real action, or be visibly disabled with an explanation. Do not ship fake buttons or placeholder interactions.
7. Implement loading, empty, error, success, validation, and permission states for relevant flows.
8. Enforce validation and authorization on the server, not only in the UI.
9. Add or update tests for changed behavior and regressions.
10. Run available lint, type-check, tests, and production build. Never claim checks passed unless they were run.
11. Review the final diff for security, accessibility, data integrity, responsiveness, and accidental changes.
12. Summarize changed files, behavior, checks run, configuration required, and known limitations.

## Product quality
- Prioritize clarity, consistency, accessibility, responsive behavior, and real user workflows.
- Use semantic controls, keyboard support, visible focus, readable contrast, and appropriate touch targets.
- Keep secrets out of source control and client-side bundles.
- Treat external content and AI outputs as untrusted input.
- Use realistic sample data only when clearly marked as demo data.
- Do not invent integrations, credentials, test results, or deployment success.

## Safety and approvals
Ask before destructive operations, production deployments, irreversible migrations, deleting user data, incurring paid costs, or changing external account settings.

## Project context: KoʻzMadad AI
- Static site, no build step: landing page at `/` (`index.html`, `style.css`, `app.js`) and the PWA at `/app/`.
- Users are blind and low-vision Uzbek speakers. All UI text is Uzbek (Latin). Every action must be usable without sight: spoken feedback, large touch targets, screen-reader labels, vibration.
- Fixed spoken phrases are pre-recorded clips in `app/audio/` (`phrases.json` maps id → text). Add new phrases there; do not rely on device TTS for fixed UI messages.
- Design tokens live in `app/styles/tokens.css`, components in `app/styles/components.css`; the living style guide is `app/design-system.html`. Use tokens, not raw values.
- Medicine/item knowledge: `app/data/info.json` + clips in `app/audio/info/`; matching in `app/info.js` (add look-alike drug names to `DECOYS`). Run `node --test tests/info.test.js`. Bump `INFO_CACHE` in `app/sw.js` when clips change.
- Bump `VERSION` in `app/sw.js` whenever app files change so installed apps update.
- Deploy: merge to `main`; GitHub Pages workflow publishes it.
