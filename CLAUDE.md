# Genesys Cloud Toolkit: development notes

- Scope (maintainer decisions 2026-09-30 and 2026-10-01): gctk is a local UI that makes the user's AI
  setup and Genesys Cloud demos transparent and easy for non-technical users: Orgs, AI Coding Tools
  (Cursor and the Claude app), Projects (with AXL), Demos, Website, Demo ready, Pricing, Monitoring. The UI runs no AI and depends on no coding assistant; do not
  add a page or route that starts an agent. The plugin ships no skills and no hooks, and its MCP
  server only opens the UI and reads the setup (`gc_ui`, `gc_ai_setup`, `gc_axl`); it gives the AI
  no tools to read or change an org. Removed on purpose: the Chat page, bot tests, AI agent briefs,
  journeys, agent scripts, preflight checks, policies, plans, approvals, the trust window, the audit
  log and the guard hooks. Tool descriptions must stand on their own and must not point to a skill.
- Credentials live in the OS keychain only (`src/core/credentials.ts`), bound to the profile's
  region and tier; profile files hold no secrets. Never log or return tokens or credentials.
- The UI (`src/ui/`) builds DOM from text nodes only. It listens on 127.0.0.1, needs the session
  token (URL fragment, keychain), refuses foreign Host headers, cross-origin and non-JSON writes.
  Its address is bookmarkable: the background UI keeps its port (`uiPort` in config.yaml, 4285 first;
  when taken, the next free one nearby, then kept; `gctk ui --port` or "Your data" change it, the page
  moves to the new port in-process) and reuses its token from the keychain; the page keeps the token
  per origin in localStorage and drops it on a 401.
- After source changes: `npm run check`, then commit `dist/gctk.js` with the change.
- `dist/gctk.js` bundles everything, so package.json has no runtime `dependencies` (all are
  devDependencies): `npx` then starts gctk in a second or two. Cursor without the plugin starts it as
  `npx -y https://github.com/diebergziege/gc-toolkit/archive/refs/heads/main.tar.gz mcp` (README
  button); `github:…` needs git on the user's computer, so AI Coding Tools flags it and repairs it.
- The root `.mcp.json` is the Claude Code plugin's MCP config (Claude Code only loads plugin servers
  from a file with exactly that name). It uses `${CLAUDE_PLUGIN_ROOT}`, so do not approve it as a
  project server when working in this repo; test with `claude --plugin-dir .` instead.
- Two plugin formats share dist/ and src/: Claude (`.claude-plugin/`, `.mcp.json`) and Cursor
  (`.cursor-plugin/`, `mcp.json`). Keep versions in both manifests in sync.
- Tests use mocked fetch and a temporary `GCTK_HOME`; they never touch the keychain or a real org.
- Everything gctk stores is listed on the UI page "Your data" (`src/core/data-info.ts`): add a new file or
  folder in the gctk home there (and in the README table) when a feature starts writing one.
- Demo ready (`src/core/demo-ready.ts`, UI page "Demo ready"): one section per component for one
  agent. A section only reads the state and returns the next wave of requests; it reuses existing
  objects (matched by name) and never creates what already exists. The runner sends each wave as
  soon as the user pressed the button and records every request in `src/core/demo-log.ts`
  (`~/.config/gctk/demo-ready/`; applied Demo ready plans of versions before 0.23 are read too).
  Check each section's endpoints live in the maintainer's test org (named in `CLAUDE.local.md`). Everything a section
  creates or changes must be removable in Clean up: `demoInventory` reads it from the records (never
  from names, so reused objects are never deleted), and a change to an existing object carries its
  previous values in the record's `subject` (`demo-ready:before:{json}`). Name searches lag behind
  creates: check `createdInRun` before creating something again. The WFM schedule import
  (`…/schedules/import/uploadurl`, gzip JSON staged in the gctk cache) uploads to the returned
  presigned URL; its `contentLengthBytes` must equal the staged file's size. Refresh dates (section
  `refresh`) only moves what the page created (appointments via PATCH `dateStart`, learning via
  `…/assignments/{id}/reschedule`) by whole weeks and adds a schedule when the current week has none;
  its schedule imports count as section `schedule` in Clean up.
- Demos (`src/core/demos.ts`, UI page "Demos"): packages ship only in `demos/<id>/` (found next to
  `dist/` like the old examples; `GCTK_DEMOS_DIR` overrides). Users cannot add their own demos
  (maintainer decision 2026-10-01). Demos must be complete on their own:
  colleagues have only the plugin, never the source repository, so pages, texts and endpoints live
  in the package. `demo.yaml` names the objects; `takeSnapshot` (offered only where this computer has a
  snapshot source: `demo-sources.json` in the gctk home, set with the hidden `gctk demo-source <demo>
  <profile> --replace value=with`; the package never names the source org, a person or a division)
  reads them (and what they need) from the source org into `snapshot.json`, each
  source id replaced by `@{type:name}` (sub-objects
  `@{type:name#key}`; agent script page ids stay, the client chooses them). `deployDemo` walks the
  types in `TYPES` order, reuses objects with the same name, resolves the tokens to the target's
  ids and `@{param:…}` / `@{presenter.name}` to the values entered at deploy, and deletes an object again
  when its create failed halfway. A demo is deployed once per org, whoever deploys (decision
  2026-10-09; consultants share orgs): the org's data table "gctk demos" (`src/core/demo-registry.ts`)
  holds one row per demo with the record (created/reused objects, ids, presenters, state). Creating the
  row is the lock (Genesys refuses a duplicate key); a second deploy is refused, others Join (member of
  the queues gctk created), Update (`update: true`, the same deployment) or Remove (for everyone); a
  deploy that stopped writing 30 min ago can be taken over. `~/.config/gctk/demos/<id>/<profile>.json`
  is only this computer's copy (for the local part and commands); a pre-0.30 copy can be registered.
  Objects gctk did not create are never updated or deleted (a hand-built demo stays as it is).
  Every presenter plays their own customer (manifest `presenterContact`: the snapshot's contact is a
  template, never deployed as such): Join asks for salutation, first and last name (unique in the org:
  no other presenter and no contact has it) and the `perPresenter` parameters (phone, email); gctk
  creates that contact, keeps it in the registry's presenter entry, and deletes it on Leave and Remove.
  The local part fills `@{param:…}`, `@{customer.*}` and the contact token from this computer's
  presenter (`demos/<id>/presenter/<profile>.json`). What everyone shares names nobody: canned
  responses use `{{AGENT_NAME}}`, script links carry no name, the bot greets neutrally (package
  `replace`, applied after this computer's own replacements); `removeDemo` deletes only what it created, newest first. Each type's
  create calls were checked against the API spec and run live (source org → test org,
  2026-10-01): knowledge bases need `contentSearchEnabled` at create (Copilot answer generation),
  step plans take `workitemSettings.worktypeId`, assistant queues need `id` in the body, flows go
  through Architect jobs (YAML, the division line replaced). Commands run detached in their own
  process group with `@{org.*}` and deployed tokens in their environment; `envOtherOrg` applies
  outside the snapshot source org (e.g. skip a preflight that knows the source's ids).
  Snapshots carry nobody's data: `parameters[].contact` puts the parameter into the contact's
  phone/WhatsApp/email fields and `replace` swaps source texts (a person's name) at snapshot time.
  The manifest's `local` part runs inside the UI process (`src/core/demo-local.ts`, command id
  `local`): a web server on 127.0.0.1 for the agent script pages (`@{…}` filled in served text
  files; endpoints `session`, `request` (org call with templated body/reply), `latestEmail`), and
  Copilot third-party answers (notification channel on the queues, PATCH of each open suggestion).
  It stops with the UI.
  `create` lists objects the package adds that the source org lacks (Lumea: messenger
  configuration and deployment for its Lumea website); a new snapshot leaves them alone. `channels`
  is the customer channel the presenter picks at deploy (`web`, `whatsapp`); `create[].channel` and
  `messageRouting.channel` tie objects and routing to one. Web deployments accept only public
  domains in `allowedDomains`, so the localhost website needs `allowAllDomains`. Genesys deletes a Messenger
  deployment in the background, so its remove waits until it is gone (the configuration and flow stay
  "in use" until then). Flows the demo
  created are re-imported on deploy only when the snapshot or the org's flow changed
  (`refreshed` hashes in the record: Architect rewrites some YAML on import).
  The Demos page lists the OAuth permissions a demo needs (`demoPermissions`), from
  `src/core/demo-permissions.ts`, generated by `scripts/demo-permissions.mjs` from the API spec: add
  a new type's endpoints there and regenerate. Script create/edit/delete are not in the public spec
  (`UNDOCUMENTED` in the script).
  A package may carry `story.yaml` (scenes: steps by who, triggers, notes); the page shows it as
  "Demo story" together with a trigger reference that `loadStory` builds from the snapshot (Copilot
  rules, NLU intents and phrases, checklist items, analytics topics), so the reference never drifts.
  Message routing (manifest `messageRouting.flow`): the deploy PUTs the chosen WhatsApp
  integration's recipient (`/api/v2/routing/message/recipients/{id}`) to the demo's message flow and
  records the flow it had before (kept across redeploys); Remove restores it before deleting flows.
- The demo website (`src/ui/site.ts`, UI page "Website") is served only on its own host
  `site.gctk.localhost` (page and logos, never the API), so the Genesys Messenger script never runs
  on the UI's origin. Every query value is escaped; logos are raster only (no SVG) and served
  sandboxed. The user only enters the deployment ID (and the region); the page reads nothing from
  the org and writes nothing to it. Every industry has the same copy in English and German
  (products with prices, stats, reviews, news with dates relative to today, legal form for the
  footer); the site switches language with `?lang=` (EN/DE in its top bar) and its cookie banner is
  remembered in the site origin's localStorage. Keep one inline script besides the Messenger snippet.
- Without Cursor (decision 2026-11-05, `src/core/install.ts`, CLI `gctk install` / `update` /
  `uninstall`): run once through the npx tarball, `install` copies gctk.js and the demos into
  `app/` in the gctk home (repository layout, so `builtInDemosDir` finds them), writes a `gctk`
  command (`~/.local/bin`, with a PATH line in the shell startup file when needed; Windows
  `%LOCALAPPDATA%\gctk\bin\gctk.cmd` and the user PATH), an app to click (macOS
  `~/Applications/gctk.app`, Windows Start menu and Desktop shortcuts through PowerShell, Linux
  `.desktop`) and the `gctk` MCP server in the Claude app (never replacing one the user set up).
  `install.json` lists what it wrote outside the gctk home; `uninstall` removes exactly that.
  The README runs it as `main.tar.gz?install`: npx never downloads a link it has cached, and Cursor's
  `main.tar.gz` may be an old gctk without `install`; so `install` never replaces a newer `app/`.
  `gctkInstall` reports `app` for that copy: the top bar's update downloads the GitHub tarball (own
  tar reader), replaces `app/` whole and starts the new UI, which replaces the old one; the page
  reloads when the UI restarted. Never test this with a fake `HOME` on macOS: the keychain
  (`security`) then hangs and shows "Keychain Not Found" to the user.
- Downloads (decision 2026-11-09, for non-technical users): `installer/install.sh` (Mac, Linux) and
  `installer/install.ps1` (Windows) put the newest Node.js of one LTS line (checked against
  nodejs.org's SHASUMS256) into `node/` in the gctk home, download GitHub's main and run its
  `gctk install --edition …` with that Node.js. `scripts/installers.mjs` turns them into the README's
  buttons (a `.command` in a zip that keeps its mode; a cmd/PowerShell hybrid `.cmd`, ASCII and CRLF),
  with the edition as the default line (`DEFAULT_EDITION=`, `$DefaultEdition =`); the workflow
  `installers.yml` publishes them as release `v<version>`, so `releases/latest/download/<file>` works.
  They are not code-signed: the README walks through Gatekeeper's "Open Anyway" and SmartScreen.
  `GCTK_INSTALL_FROM` (a folder with `dist/gctk.js`) tests them without GitHub; never run them with
  this computer's real gctk home. gctk Partner (`--edition partner`, kept in `install.json`) is the
  same install with the app "gctk Partner" (`ui partner`) and no Claude app entry; the UI shows only
  the Partner page when the running gctk is that installed copy (`runningEdition`, overview
  `edition`), so Cursor's or the plugin's gctk on the same computer stays full. Switching editions
  removes the other edition's launchers.
- Partner (UI page "Partner", page id `partner`, decision 2026-11-04): section "Enablement Radar"
  (`src/core/partner-radar.ts`, routes `/api/partner/radar`) reads the Microsoft Forms Excel export of
  the Genesys Partner Demo Org Readiness Checklist (base64 JSON, own xlsx reader on top of the AXL
  skills' `unzip`, first sheet only). Columns are found by their header, not their position: the
  respondent columns (`META`), then one column per question, each "Please describe …" column the
  note of the question before it; `KNOWN` gives the checklist's questions a short name and a group,
  an unknown question lands in "Other". The last upload is kept in `partner-radar.json` (partner
  contacts' email addresses: personal data) until Remove. No org is read or written.
  Tab "Dev orgs: CX3 → CX4" (decision 2026-11-09, `src/core/partner-dev-orgs.ts`, routes
  `/api/partner/dev-orgs`): the report of all partner DEV/LAB orgs, one row per subscription line, as
  UTF-16 tab-separated text (the Salesforce/Tableau export; quoted fields may hold line breaks),
  UTF-8 CSV or xlsx; columns by header (Account Name, Org ID, Part Number required). An org (org ID +
  account; the report has an org ID shared by two accounts) is CX4 when one of its part numbers is in
  `CX4_PARTS` (GC-170-DEV-LABBUC/P/V, the maintainer's rule; GCFR-170-DEV-LABBUP counts as CX3), a
  partner is upgraded, partly or cx3. Each org also keeps its Opportunity Name and Quote values
  (shown under the org ID, searchable; a report kept by an older gctk has none, and the page asks
  for a new upload). Dates are day first ("22/05/2026 00:00:00"). Kept in
  `partner-dev-orgs.json` until Remove. Partner groups (`src/core/partner-groups.ts`,
  `partner-groups.json`, routes `/api/partner/groups[/:id]`): named lists of partner names, matched to
  the report case-insensitively and kept apart from it, so a newer upload keeps them (names not in
  the report are shown as such); the selected group (`state.devGroup`) filters tiles, partners and
  regions.
- Pricing (UI page "Pricing", page id `pricing`, decision 2026-11-02): `src/core/pricing.ts` holds
  Genesys Cloud list prices (USD), add-ons, AI Experience token rates, fair use allowances, rules,
  use cases and the calculator (`estimate`, run by the server so tests cover it). Every licence,
  add-on, rate and rule names its official page in `docs`; update `PRICING_AS_OF` with the figures.
  Genesys publishes named and Hourly Interacting prices; the concurrent ones come from a reseller
  catalogue and the page says so. "Live billing" (`src/core/billing.ts`) reads one org read-only through
  `GET /api/v2/billing/subscriptionoverview` (internal: the Admin Billing & Usage page's endpoint, not
  in the public spec; checked in the test org 2026-11-02) and sorts its rows by `grouping`: licences,
  `rollup` / `rollup-usage` (token total and per feature; `bundleQuantity` = units per token),
  `fair-use` (free tokens), ivr / api / storage. Whether feature rows count tokens or units was not
  visible in a dev org (no use), so `breakDown` infers it from the sums and says "unknown" otherwise.
  The billing periods come from `GET /api/v2/billing/periods` (also internal); with them the report
  has the period's progress, a forecast (use so far scaled to the period, from day 3) and
  `insights` (plain-language findings, most urgent first, tested in `billingInsights`).
  `readHistory` reads the last 6 periods for the trend charts; closed periods are cached in the UI
  server. The calculator prices the same people as named and as concurrent (`compareModels`, with
  `peakPercent` = the share logged in at once at the busiest moment) and recommends the cheaper.
  An org has one CX tier for all agents (Genesys pricing FAQ: tiers cannot be mixed); the page picks
  one tier, `estimate` warns on a mix, `tierOptions` prices the same setup on every tier. Cost rules
  checked against Admin → Billing & Usage of dach-sandbox on 2026-11-02 (equal to the cent): tokens
  are billed whole (total rounded up before the allocation), metered rows subtract `prepayQuantity`
  as included units, and a `fair-use` row with a part's name is that part's allowance. Cloud Voice
  call charges are not in the overview (Admin excludes them too).
  Needs Billing > Subscription > View and the scope billing:readonly. Replace it with the announced
  public Contract and Billing API once that exists.
- AI Coding Tools (`src/core/ai-setup.ts`, UI page "AI Coding Tools", page id `ai-setup`, MCP tool
  `gc_ai_setup`, hidden CLI `gctk mcp-launch`, decisions 2026-10-01 and 2026-10-06): reads Cursor's MCP
  configs (~/.cursor/mcp.json, Cursor plugins, folders' .cursor/mcp.json) and the Claude app's (see below); no other editor, no
  skills (skills an earlier gctk moved aside can still be restored). Secrets
  leave the module only masked (page and tool). Fixes change the user's config files and exist only
  as UI routes (a click), never as MCP tools; plugin files and JSON with comments are never
  rewritten. The Orgs page is the one place for OAuth credentials (decision 2026-10-07): `linkToOrg` links a
  server to an org (the one with its OAuth client, another one, or its own credentials added as a new
  org) and rewrites the entry to `gctk mcp-launch <id>`; the signed record names `profile` and `keys`,
  and the launcher reads client ID, secret and region from that org at every start (a rotated secret
  reaches every server). Older records with a keychain entry of their own (`moveToKeychain`) still
  start and are offered "Link to org"; linking deletes that entry. Entries whose gctk.js is not the
  stable copy are flagged ("only work on this computer") and repaired; the launch record (resolved command, arguments, variables, PATH,
  cwd, secret names) is signed with the key in `src/core/approval.ts`, and the child gets only the
  record's environment plus a short pass-through list (locale, proxies), never the config's `env`,
  so an edited config or record cannot reuse the secret. Keychain item, record and file change all
  succeed or are undone together. "Change credentials" (`setCredentials`) writes a new client ID,
  region or secret, typed in or taken from a gctk profile (its secret is read on the server, never sent
  to the browser); for a keychain-started server it re-signs the record and splits off a keychain item
  that other servers share, so only that server changes.
  Entries gctk writes into editor configs (mcp-launch, AXL harness) start `~/.config/gctk/bin/gctk.js`
  (`src/core/stable-gctk.ts`), a copy that a newer gctk refreshes, never the versioned plugin cache path
  an update deletes; "Repair" (`repairServer`) points an old entry to it. The page (decision 2026-11-04: the former pages "Cursor setup" and "Claude app" merged, page id
  `claude-app` is an alias that opens it) leads with what needs attention, then who works on which org
  (by app or by org: tool → org → status, "use another org" = `setCredentials` with a profile; only servers
  loaded in every folder, never gctk's own), then "MCP Server available" (the AVA harness, the
  MCP catalog and `toolTemplates`; which project uses which is on Projects), and keeps every file and entry under "More".
  MCP catalog (decision 2026-11-04, `CatalogServer` in `src/core/ai-setup.ts`, `mcp-catalog.json` in the
  gctk home, routes `/api/mcp-catalog`): the user adds MCP servers for projects on that page (name,
  command and arguments, which variables get client ID, secret and region, the region as domain or
  key, other settings, the org tiers it may work on). The only place the page sends a command; the
  server resolves it to an absolute program on this computer and refuses settings and arguments
  that look like secrets. `projectTemplates` offers the catalog before `toolTemplates`; a project
  keeps its copy (`regionFormat`, `tiers`, checked when saved and at every start). Optionally the
  form also puts it into Cursor (`~/.cursor/mcp.json`) and/or the Claude app on a chosen org
  (`addCatalogToApp`: a plain entry, then `linkToOrg` with the catalog's variables; the signed launch
  record keeps `catalog`, `regionFormat` and `tiers`, so a later "Change org" and every start check
  the tiers). An entry of the same name is never replaced. From GitHub (`src/core/mcp-github.ts`, route
  `POST /api/mcp-catalog/github {url}`): github.com links only; the tarball (`archive/HEAD.tar.gz`,
  size and file limits, `..` and links skipped, exec bits kept) replaces `mcp-servers/<owner>__<repo>`
  in the gctk home; `serversIn` reads `.claude-plugin`/`.cursor-plugin` `plugin.json` (`mcpServers`
  path or inline, `userConfig`), then `.mcp.json`/`mcp.json`, skips remote servers, replaces
  `${CLAUDE_PLUGIN_ROOT}` etc. with the folder and maps client ID / secret / region variables (name or
  userConfig title) to the catalog keys. The page only pre-fills the form; adding goes through
  `addCatalogServer` as before. No npm install, no skills; removing a catalog entry keeps the
  download (projects and app entries may still start it). Statuses
  say what gctk checked: "Entry OK" is the config entry, "Credentials saved" on Orgs is the keychain
  (each org card shows the start of its client ID, `showClientId`; below the cards "OAuth clients not
  in gctk yet" lists servers whose OAuth client lives in a config file or a keychain entry of its own,
  with the same `linkControl` as AI Coding Tools);
  neither contacts the org;
  per-folder views belong to Projects, so folders with their own config link there ("Make it a project").
  Versions (`src/core/updates.ts`, routes `/api/ai-setup/updates` and `/update`, a click only; an `axl-harness` entry runs the Projects page's harness command): uv
  tools behind a server (receipt in uv's tool folder; GitHub release wheel of the same repository, or
  PyPI) are reinstalled with uv, ava-mcp then refreshes the AVA skills (`ava-mcp update <dir> --yes`) in
  `~/.cursor` and project folders that have them (not links: ava-mcp cannot replace those). gctk
  started by `npx <tarball>` is updated by deleting its `_npx` cache folder, because npx never
  downloads a cached tarball again; Cursor fetches the newest at its next start.
  The top bar shows "Update gctk to x" when GitHub's main has a newer version than the running UI
  (`checkGctk`, route `/api/gctk-version`, asked at most every 10 minutes; the page asks every minute,
  and "Check for updates" asks GitHub at once). One click for every install but a development run
  (decision 2026-11-16): the newest gctk goes into `app/` (`updateInstalledGctk`), `bin/gctk.js`
  follows, npx also loses its cached download, and the background UI restarts on `app/` (a plain
  `gctk ui`, which every version understands; "Restart gctk" uses `--restart`); the page reloads when `/api/overview` reports another `started`. "Restart gctk" shows
  when the running gctk.js was written after the UI started (a rebuild of `dist/`). `uiPlan` in
  `src/ui/daemon.ts` keeps this: an older gctk (a plugin not yet updated) reuses a newer running UI,
  and starts `app/` instead of itself when that one is newer.
- Projects (decision 2026-10-06, UI page "Projects", page id `axl`): a folder a consultant builds a demo
  in, with its own org (any tier; production only after a confirmation stored for exactly that org and
  checked at every start, `productionConfirmed`). An AXL workshop is a project with `lab` not false.
  The folder's `.cursor/mcp.json` gets the AVA harness and/or `tools`: copies of Genesys servers from the
  user's configs (`toolTemplates`, program and settings only), each started by hidden
  `gctk project-tool --project <id> --tool <name>`. Command, arguments and which variables get the
  credentials live in `axl.json`, never in the folder; the project page sends template ids, not
  commands (commands are entered only in the MCP catalog). Cursor only (no Claude Code project config).
  "Open in Cursor" (`openInCursor`, decision 2026-12-04) runs the app's own CLI, `<app>/Contents/
  Resources/app/bin/<cli> editor <folder>`, Grok Build (Cursor's internal build, same bundle id) before
  Cursor; `open -a` is only the fallback, because it hands the folder to the Agents window, not an editor.
  AXL workshops get the same tools next to the harness, at creation and later in their settings
  (folder status, tier checks and `gc_axl` cover them). A server linked to an org has its
  credential variables only in its launch record (`keys`), and `toolTemplates` reads them there.
  An AXL workshop needs the skills axl-lab-facilitator and axl-capsule next to the AVA harness
  (`src/core/axl-skills.ts`, decision 2026-11-04): the page shows them from the folder's
  `.cursor/skills` or `~/.cursor/skills`, blocks a new workshop without them, and installs them
  from their zip files (route `/api/axl/skills`, base64 JSON, own unzip that refuses links and paths
  outside the skill folder) into `~/.cursor/skills`; a replaced skill goes to `skill-backups/`.
  Each skill has its own Install/Update button, which sends `skill` so a zip of the other skill is refused.
- Claude app (decision 2026-10-12, part of the UI page "AI Coding Tools"; page id `claude-app` opens it): the
  parts for `claude_desktop_config.json` (`claudeAppConfigFile` in `src/core/paths.ts`, read only where
  the app's settings folder exists; `GCTK_CLAUDE_APP_CONFIG` overrides it, and vitest points it to a
  missing file so tests never touch the real one). gctk rewrites only `mcpServers` and keeps the app's
  own keys (preferences). The app (chat and Cowork) has no folders; its `ava-harness` gets an org
  like Cursor's servers ("Change org" on AI Coding Tools, `linkToOrg`). An older entry that runs an
  AXL workshop (`useInClaudeApp`, `gctk axl-harness`) still works and follows the workshop
  (`syncClaudeApp`); choosing an org turns it into a plain entry first
  (`claudeHarnessUnlinkWorkshop`, route `/api/ai-setup/claude-harness-org`, undone if linking fails).
  An ava-harness the user set up there is never overwritten by the workshop path. Skills for Cowork live in the
  user's Claude account (uploaded in the app, one zip per skill), which gctk cannot reach: "Skills for
  Cowork" (`src/core/claude-skills.ts`, Claude app only) zips the ava-* skills and axl-lab-facilitator
  from ~/.cursor/skills into `claude-app-skills/` in the gctk home (tags in the frontmatter become
  `{…}`, the upload refuses them; the source is never changed) and records a hash per skill, so the
  page shows which skills changed since the last zips (e.g. after an ava-mcp update).
- AXL workshops (`src/core/axl.ts`, a kind of project, MCP tool `gc_axl`, hidden CLI `gctk axl-harness`):
  the lab runs in the Cursor app (skill axl-lab-facilitator, AVA harness). The user keeps a list of
  workshops in the UI, each with its own org and folder. Saving a workshop's org or folder (or "Set
  up folder") writes the harness server into that folder's own `.cursor/mcp.json` (never the global
  one, never a secret); it runs `gctk axl-harness --workshop <id> --org <profile>` (only a workshop
  gctk knows, with exactly that org, is accepted), which starts `ava-mcp serve` with the profile's
  keychain credentials and habitat, and records the start in `harness-starts.json`. Maintainer
  decision 2026-09-29: gctk may hand these credentials to the harness, for sandbox and dev profiles
  only, checked again at every start. The habitat table is copied from ava-mcp 1.5.4 `config.py`.
