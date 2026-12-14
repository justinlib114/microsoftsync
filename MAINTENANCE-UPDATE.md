# Microsoft Sync — runtime and privacy maintenance

Baseline: uploaded `microsoftsync-sync-progress-update.zip` (working progress branch).
Create a separate branch from that working branch, e.g. `sync-security-maintenance`.
Copy these files over the corresponding repository paths. Delete the redundant
`services/sync-jobs.js` if present (the app uses `lib/sync-jobs.js`).

## What changes
- Node.js engine is now `22.x` (supported LTS). The lockfile root engine metadata
  matches; **dependency versions and integrity entries are unchanged**.
- Booking and operation logs retain allowlisted patron names, reservation emails,
  booking IDs/dates/status, masked library card last four digits, actual Microsoft
  account names/UPNs/IDs, SKU and outcome. Raw records and full card numbers are
  excluded. A warning flags mismatches between actual and expected account UPNs;
  matching rules remain unchanged. Revocation logs identify the affected account.
  Restrict Render log access and retention in accordance with library policy.
- Errors log allowlisted status/code fields and static diagnostic hints, not raw
  Axios objects, URLs, request/response bodies, tokens, passwords, or stack traces.
- `npm test` runs the existing progress tests and new mocked privacy/error tests.
- The sync UI, routes, booking filters, SKU/disabled-plan configuration, credentials,
  account matching, and assignment/revocation rules are otherwise unchanged.

## Deploy
1. Commit the maintenance patch. In Render ensure no `NODE_VERSION`, `.node-version`,
   or `.nvmrc` overrides the package.json engine with Node 16.
2. Use build command `npm ci && npm test`, start command `node index.js`.
3. Deploy the maintenance branch (clear build cache if necessary). Confirm Node 22.x
   in the build logs. Test `/sync` only with expected current bookings and verify
   assignment/cleanup as usual. No new environment variables are required.
4. Roll back to the previous working branch if needed.

## Dependency audit: pending registry access
The build log previously reported 11 vulnerabilities. The npm registry was not
reachable in the development environment (EAI_AGAIN). No fresh audit or patched
lockfile could be generated, and no vulnerabilities are claimed to be resolved.
On a machine with Node.js 22 and npm registry access, in the repository root:

```
npm ci
npm audit --omit=dev
npm audit fix
npm test
npm audit --omit=dev
```

Review changes to package.json and package-lock.json, and commit both if changed.
Do not use `npm audit fix --force` without reviewing the remaining findings and
major-version changes. If the audit still reports vulnerabilities, save the output
with `npm audit --omit=dev --json > npm-audit-report.json` and review before deploy.
Keep this dependency patch separate from the runtime/logging patch for easy rollback.

## Existing log exposure
This patch does not delete historical logs. Review Render log access and retention;
if historic raw Axios errors included usable secrets, rotate the affected credentials
and follow the library's incident procedures. Avoid posting raw production logs.
The `/microsoft/skus` route and global `/sync` trigger remain unchanged; access
control and revocation safety deserve a separate review. Do not use real patron data
in test fixtures.

## Validation
`npm test` and `node --check` passed using Node 22.16.0 with mocked external services.
Actual dependency installation, fresh audit, live API tests, and Render deployment
were not possible here. No live API calls were made.
