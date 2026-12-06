# Special Ed Scheduler

Layer the weekly Schedules that constrain a Provider's Caseload (school hours, recess, lunch, class blocks) and book Sessions into the time Students have free in common. Vocabulary lives in [CONTEXT.md](./CONTEXT.md); decisions in [docs/adr](./docs/adr).

All data stays in the browser's local storage (ADR-0001). To share, Providers export a file (Caseload, chosen Schedules, chosen Providers' weeks, or any mix) from the Caseload, Schedules or Providers page, and teammates import it with the header's Import button or by dropping it onto the app. Properties, Students and Providers are matched by name, so imported Audiences keep working, and importing a Provider's week replaces the one already there.

To try the app with sample data, drop [`demo/demo-caseload-and-schedules.json`](./demo/demo-caseload-and-schedules.json) onto it.

```sh
pnpm install
pnpm dev      # dev server
pnpm test     # unit tests for the Free Time math and Window operations
pnpm check    # type-check
pnpm build    # static SPA in build/
```

## Deploying

The app is a static SPA served by Cloudflare Workers as static assets, configured in [`wrangler.jsonc`](./wrangler.jsonc). There's no Worker code: Cloudflare serves `build/`, and any other address returns the app so client-side routes like `/planner` load directly.

```sh
pnpm preview:cf   # build, then serve it locally the way Cloudflare will
pnpm deploy       # build, then deploy (wrangler asks you to log in the first time)
```

To deploy from git instead, connect the repository in the Cloudflare dashboard (Workers & Pages → Create → Import a repository). Use `pnpm build` as the build command and `npx wrangler deploy` as the deploy command.

### Previews

With "Builds for non-production branches" turned on (Worker → Settings → Build), every push to a branch other than `main` uploads a version without making it live, at a URL named after the branch: `preview` is at `https://preview-special-ed-scheduler.<subdomain>.workers.dev`. Each preview URL has its own local storage, so it starts empty; import a backup to try it with data.

## Layout

- `src/lib/domain/`: framework-free model: Audiences, interval math, Free Time, Window/Session splitting, import/export (`transfer.ts`)
- `src/lib/state/store.svelte.ts`: the single persisted store with undo/redo
- `src/lib/components/TimeGrid.svelte`: the horizontal Mon–Fri grid shared by the Schedule editor and the Planner
- `src/routes/`: `/caseload`, `/schedules`, `/schedules/[id]`, `/planner`
