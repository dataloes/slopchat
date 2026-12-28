# Audit slopchat with your own coding agent

Do not trust this repository or its docs. Give the prompt below to a coding agent you run yourself, in a directory that is not your everyday project. It tells the agent to report before anything is installed.

## Prompt (copy and paste)

```
Audit the browser extension at <repo-url> at revision <commit-sha>. Work in a fresh empty directory. Do not install the extension into any browser until I approve it after your report.

1. Clone the repo and check out exactly <commit-sha>. Confirm `git rev-parse HEAD` prints that sha. Do not run any script from the repo yet.
2. Read all source (src/, wxt.config.ts, package.json, scripts/, e2e/). Report: the manifest permissions and host matches the build produces, every place the code touches the network, evals or loads code, reads the page, writes the page, or writes storage. Compare with docs/PRIVACY.md and say which claims you could and could not confirm.
3. Read package-lock.json and package.json. List every dependency (direct and transitive), flag install scripts (preinstall/install/postinstall), git or URL dependencies, registry hosts other than registry.npmjs.org, and packages with few downloads or recent ownership changes. Note which ones end up inside the built extension and which are build or test tools only.
4. Review the build pipeline: package.json scripts, wxt.config.ts, any CI config. Report anything that downloads, executes or publishes beyond `npm ci` from the lockfile.
5. Give me a written report of findings with file and line references BEFORE building or installing anything. Wait for my reply.

After I approve:

6. Build in an isolated environment. A throwaway container (Docker or Podman, used only for building and testing) or a fresh VM or user account is fine. The browser extension itself is not run in the container. Use a current Node.js from your usual version manager, then:
   npm ci
   npm run typecheck
   npm test
   npm run build
   npm run zip
   (Firefox: npm run zip:firefox)
   Optionally, the browser tests: npx playwright install chromium, then npm run e2e (it starts its own virtual display with xvfb-run and uses throwaway profiles; its test build goes to .output-e2e/, never into a package).
7. Verify the artifacts: unzip .output/*-chrome.zip and check manifest.json matches your report (permissions `storage` only, matches only chatgpt.com and claude.ai, no localhost); grep the unpacked files for fetch(, XMLHttpRequest, WebSocket, sendBeacon, eval(, new Function, http:// and https:// URLs (expected URL hits: the two site patterns and the SVG namespace http://www.w3.org/2000/svg). Print sha256sum of every zip. Build a second time in a second fresh clone and compare the sha256 values; tell me whether they match.
8. Walk me through installing through the browser's supported mechanism only: for Chrome-family, chrome://extensions, Developer mode, "Load unpacked", choosing the unzipped chrome folder; for Firefox, about:debugging, "This Firefox", "Load Temporary Add-on". If a store listing exists by then, say so and compare its package with your build, but install from the store only if I choose that.

Rules: never pipe curl or wget into a shell; never disable signature checks, Content Security Policy, browser safety settings or antivirus; never use my real browser profile or log in to my accounts for testing; stop and ask if a step needs any of those. Do not publish or upload anything.
```

Replace `<repo-url>` and `<commit-sha>` with the repository address and the full 40-character commit you want (a release tag works too: resolve it to its commit sha and use that).
## Build commands

```
npm ci                    # exact versions from package-lock.json
npm run typecheck         # wxt prepare && tsc --noEmit
npm test                  # vitest; includes the privacy scan (src/privacy.test.ts), which builds Chrome and Firefox
npm run build             # -> .output/chrome-mv3/
npm run build:firefox     # -> .output/firefox-mv3/ (--mv3; WXT's default Firefox target is Manifest V2)
npm run zip               # -> .output/slopchat-<version>-chrome.zip
npm run zip:firefox       # -> .output/slopchat-<version>-firefox.zip and -sources.zip
npm run e2e               # browser tests on local pages; needs xvfb-run and Playwright's Chromium
```

The build and zip commands produce the shipped manifest (no `localhost`) in `.output/`. Only `npm run e2e` sets `WXT_E2E=1`, which adds the local test host; that build goes to `.output-e2e/` and is never packaged.

## Reproducible builds

Aim: the same commit gives byte-identical zips. Not a guarantee.

No hashes are listed here: they change with the code. Compute them for the commit you audit, in two separate fresh clones (`npm ci`, `npm run zip`, `npm run zip:firefox` in each), and compare:

```
sha256sum .output/*.zip
```

Limits:
- Other machines, other operating systems, other Node or npm versions: a different Node, or a different resolved toolchain output, could change the bundle.
- Files in the zips carry fixed timestamps (`1980-00-00` in the Chrome zip listing), which is why different build times did not change the hash here.
- A browser store re-signs or repackages uploads, so a store-installed package will not match a local zip by hash; compare the unpacked files instead.
