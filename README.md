# LibCal Software License Sync

**Microsoft 365 license lending automation for libraries using Springshare LibCal.**

Originally developed for Greenburgh Public Library, this Node.js application connects LibCal equipment reservations to Microsoft Entra ID (formerly Azure Active Directory) and Microsoft Graph. It manages temporary Microsoft 365 Business Standard licenses and provides a patron-facing activation page with live synchronization progress.

**Technology:** Node.js 22 · Express · Microsoft Graph · Springshare LibCal API · Winston · Render

## Acknowledgments

Credit and thanks to **Ken Irwin and Michael Bomholt** for sharing their original [Software Checkout](https://github.com/Miamiohlibs/SoftwareCheckout) code, which served as the foundation for this project.

## Features

- Retrieve software reservations from LibCal equipment bookings.
- Process confirmed and checked-out reservations while excluding canceled bookings.
- Find existing Microsoft Entra ID accounts or create new accounts when needed.
- Assign Microsoft 365 licenses with configurable disabled service plans.
- Check existing license assignments before submitting changes.
- Reconcile licenses against eligible reservations and remove licenses no longer needed.
- Provide a responsive, library-branded activation page with live progress, elapsed time, and retry guidance.
- Display Microsoft 365 sign-in, desktop installation, browser access, and personal-device guidance after successful synchronization.
- Share an in-progress synchronization job among concurrent requests within the same server process.
- Record structured patron, reservation, and Microsoft account activity in administrative logs.
- Mask library card numbers and restrict error logging to allowlisted diagnostic fields.
- Validate synchronization behavior and logging privacy with automated tests.
- Use a committed dependency lockfile and production dependency security audits during deployment.

## How It Works

```mermaid
flowchart TD
    A[Patron reserves a software license in LibCal] --> B[Patron opens activation link]
    B --> C[Start or join synchronization job]
    C --> D[Retrieve LibCal bookings]
    D --> E[Select eligible reservations]
    E --> F[Find or create Microsoft accounts]
    F --> G[Assign or reconcile Microsoft licenses]
    G --> H[Reconcile unused licenses]
    H --> I{Synchronization successful?}
    I -->|Yes| J[Show Microsoft 365 access instructions]
    I -->|No| K[Show retry and assistance instructions]
```

1. A browser request to `/sync` starts a synchronization job or joins one already running. The browser is redirected to a progress page rather than waiting for the entire operation to finish.
2. The service requests LibCal equipment bookings for the configured location and category, using a seven-day query parameter and a limit of 100 records.
3. Bookings with a `Confirmed` or `Checked Out` status and a first name, last name, and email address are eligible for processing.
4. For each active configured SKU, the service searches for a Microsoft account by display name. If no match is found, it creates an account using the reservation email's local part and the configured tenant domain.
5. The service checks the user's assigned license and disabled service plans. It assigns or updates the license when necessary.
6. It looks for other users holding the configured SKU and attempts to revoke that SKU from accounts not represented in the eligible-user set. If an assignment fails, cleanup is skipped for that SKU during that pass.
7. The activation page reports completion or failure. Existing non-browser integrations can continue receiving a blocking plain-text response.

**Important:** A successful synchronization is a system-wide result, not confirmation of an individual patron's entitlement. The service processes the returned eligible bookings, not just the reservation belonging to the person opening the activation link.

### Activation and Sign-In

Include a link to your deployed service's `/sync` endpoint in the LibCal booking confirmation or item instructions. The current Greenburgh Public Library implementation uses a 30-day lending policy and includes library-specific sign-in and installation instructions.

First-time users are required to change their initial password upon sign-in. Returning users retain their existing password. The activation page does not display the configured temporary password or send confirmation emails itself; those instructions are provided separately through LibCal.

The application does not currently run a built-in scheduled job. License reconciliation, including revocation, happens when synchronization is triggered; a reservation ending does not itself initiate an immediate revocation.

## Repository Structure

| File | Purpose |
| --- | --- |
| `index.js` | Express server, health endpoint, synchronization and status routes, SKU lookup |
| `config/config.js` | API configuration, software SKUs, and disabled Microsoft service plans |
| `lib/auth.js` | OAuth client-credentials authentication for LibCal and Microsoft; legacy Adobe authentication |
| `lib/logger.js` | Winston logging |
| `lib/safe-errors.js` | Allowlisted API diagnostics and Entra authentication troubleshooting hints |
| `lib/sync-jobs.js` | In-memory shared synchronization jobs and public progress state |
| `services/libcal.js` | LibCal equipment booking retrieval |
| `services/microsoft.js` | Microsoft Graph user management and license operations |
| `services/sync.js` | Reservation eligibility, account matching, license reconciliation, and operational logging |
| `public/sync.html` | Patron-facing activation and Microsoft 365 instructions |
| `public/sync.js` | Progress polling, elapsed time, completion, and retry behavior |
| `tests/sync-progress.test.js` | Synchronization and job-state regression tests |
| `tests/log-privacy.test.js` | Logging privacy and safe error diagnostic tests |
| `package.json` | Node.js version, dependencies, and npm scripts |
| `package-lock.json` | Locked dependency versions and integrity metadata |

## Prerequisites

- A Springshare LibCal subscription with Equipment & Spaces and API access.
- A Microsoft Entra tenant with available, appropriately licensed Microsoft 365 subscriptions.
- An Entra app registration with Microsoft Graph application permissions and administrator consent.
- A GitHub repository and a Render account (or another Node.js hosting platform).
- Node.js 22 and npm if running the application locally.

### Adapting the Project for Another Library

This repository contains Greenburgh-specific settings. It is not a turnkey, multi-tenant service. Before deployment elsewhere, review and customize:

| File | What to customize |
| --- | --- |
| `lib/auth.js` | LibCal OAuth token URL |
| `services/libcal.js` | LibCal equipment bookings API URL |
| `services/microsoft.js` | Verified Microsoft tenant domain and user usage location |
| `services/sync.js` | Expected Microsoft account domain in account-matching diagnostics |
| `index.js` | Tenant domain in the legacy email helper, if retained |
| `config/config.js` | Products, SKU entries, and valid disabled service plan IDs |
| `public/sync.html` | Library name, branding, contact information, tenant domain, and borrowing policies |

Review Microsoft licensing terms, account security requirements, and your institution's patron data policies before offering software lending. Use a dedicated test tenant or isolated patron-license environment for initial testing.

## Microsoft Entra ID Setup

1. Sign in to the [Microsoft Entra admin center](https://entra.microsoft.com/).
2. Create an app registration for the synchronization service.
3. Copy its application (client) ID and directory (tenant) ID.
4. Under **Certificates & secrets**, create a client secret. Copy its **Value**, not its Secret ID, and record the expiration date securely.
5. Under **API permissions**, configure Microsoft Graph **Application permissions**, not delegated permissions, and grant administrator consent.
6. Review the permissions required by the operations below. Select the least-privileged combination that supports your deployment and verify it in your test tenant.

| Microsoft Graph operation | Application permissions to review |
| --- | --- |
| List and retrieve user accounts | `User.Read.All` |
| Create users | `User.Create` (or `User.ReadWrite.All` where appropriate) |
| Assign and revoke licenses | `LicenseAssignment.ReadWrite.All` |
| List subscribed license SKUs | `LicenseAssignment.Read.All` or an applicable broader permission documented by Microsoft |

See Microsoft's documentation for [listing users](https://learn.microsoft.com/en-us/graph/api/user-list?view=graph-rest-1.0), [creating users](https://learn.microsoft.com/en-us/graph/api/user-post-users?view=graph-rest-1.0), [assigning licenses](https://learn.microsoft.com/en-us/graph/api/user-assignlicense?view=graph-rest-1.0), and [listing subscribed SKUs](https://learn.microsoft.com/en-us/graph/api/subscribedsku-list?view=graph-rest-1.0). These are permission references, not a verification of any particular tenant's grants.

### Find Your License SKU

A SKU identifies a subscription product, not an individual license seat. Retrieve the `skuId` for the product your institution intends to lend using Microsoft Graph's `GET /subscribedSkus` endpoint or an appropriately authorized Microsoft Graph PowerShell session:

```powershell
Get-MgSubscribedSku | Select-Object SkuPartNumber, SkuId
```

In `config/config.js`, review the `disabledPlans` array against the actual service plans included in that SKU. Do not assume the existing Business Standard service plan list is suitable for another subscription.

## LibCal Setup

1. Create an API client in the LibCal/LibApps API administration interface with access to equipment bookings.
2. Record the client ID and secret.
3. Create or identify the equipment location and category used for software lending.
4. Obtain the numeric location and category IDs from LibCal administration or its API documentation.
5. Configure the borrowing rules, reservation form, and confirmation instructions in LibCal.
6. After deploying the service, add the activation link to your patron-facing instructions.

## Environment Variables

Configure these values in Render's **Environment** settings. For local development, use a private `.env` file. Never commit credentials or passwords to GitHub.

### Required for Microsoft 365 Synchronization

| Variable | Description / source |
| --- | --- |
| `LIBCAL_CLIENT_ID` | LibCal API client ID from API administration |
| `LIBCAL_CLIENT_SECRET` | LibCal API client secret |
| `LIBCAL_LOCATION_ID` | Equipment location ID |
| `LIBCAL_CATEGORY_ID` | Equipment category ID used in the actual booking query |
| `MICROSOFT_CLIENT_ID` | Entra app registration application (client) ID |
| `MICROSOFT_CLIENT_SECRET` | Entra client secret value, not its ID |
| `MICROSOFT_TENANT_ID` | Entra directory (tenant) ID |
| `MICROSOFT_TEMP_PASSWORD` | Initial password for newly created accounts; store securely and coordinate with patron onboarding |
| `MICROSOFT_SKU_ID_1` | Microsoft subscription SKU GUID; configure at least one valid active SKU |

The current code uses a single configured initial password for new accounts and forces a password change at first sign-in. For stronger protection, implement unique initial credentials and secure delivery before expanding the service.

### Additional and Legacy Configuration

| Variable | Current behavior |
| --- | --- |
| `MICROSOFT_SKU_ID_2` through `MICROSOFT_SKU_ID_5` | Additional configured SKU entries; absent values are skipped. Identical SKU entries cause repeated processing. |
| `MICROSOFT_LIBCAL_CID_1` through `MICROSOFT_LIBCAL_CID_5` | Stored in product configuration but not used to filter bookings per product. |
| `MICROSOFT_RESTRICTED_GROUP_ID` | Stored in configuration; group membership restrictions are **not enforced** by the current sync logic. |
| `ADOBE_CLIENT_ID`, `ADOBE_CLIENT_SECRET`, `LIBCAL_ADOBE_CID` | Legacy Adobe configuration; not needed for active Microsoft synchronization. |
| `EMAIL_USER`, `EMAIL_PASS` | Legacy email configuration; not needed for the current Microsoft activation flow. |
| `PORT` | Set automatically by Render; defaults to `3000` when absent. |
| `NODE_ENV` | Optional runtime environment setting. |

**Do not configure one SKU entry for every available license seat.** The current implementation processes each configured SKU separately and applies the same eligible bookings to each. Per-product reservation mapping and duplicate SKU elimination require additional development.

## Deploy on Render

### 1. Prepare GitHub

Fork this repository or create your own copy. Make the institution-specific changes described above, commit them, and keep `package.json` and `package-lock.json` together. Use `main` for stable releases and a separate branch for development or testing.

### 2. Create the Web Service

Sign in to [Render](https://render.com/), create a **Web Service**, connect your GitHub repository, and select the deployment branch.

| Setting | Recommended value |
| --- | --- |
| Branch | `main` |
| Runtime | Node |
| Node.js version | `22.x` (declared in `package.json`) |
| Build command | `npm ci && npm test && npm audit --omit=dev --audit-level=low` |
| Start command | `node index.js` (or `npm start`) |
| Health check path | `/` |
| Instance count | One, because the synchronization job state is in memory |
| Instance type | Choose according to traffic and availability requirements |

The build command installs locked dependencies, runs both automated test suites, and fails the build if the production dependency audit reports low-severity or higher vulnerabilities, or if the audit cannot complete successfully.

An instance that sleeps may still display Render's startup screen before the Node.js application becomes available. The activation progress page begins after the application is running.

### 3. Configure and Deploy

1. Enter the required environment variables in Render.
2. Create the service or manually deploy the updated branch.
3. Review build and runtime logs for successful installation, tests, audit, and startup.
4. Confirm the root health endpoint responds without initiating a synchronization.
5. In a controlled environment, verify an eligible reservation, a canceled reservation, the selected Microsoft account, the license outcome, and the patron-facing activation page.
6. Confirm that unrelated accounts are not affected before production use.

See [Render Web Services](https://render.com/docs/web-services) and [Node.js version configuration](https://render.com/docs/node-version) for hosting guidance.

## Web API

All current routes use HTTP GET. The synchronization and SKU routes currently have no built-in application authentication; review access controls before making them publicly accessible.

| Route | Description |
| --- | --- |
| `/` | Basic service health response; does not check upstream API availability |
| `/sync` | Starts or joins a global synchronization; redirects HTML browsers to a progress page |
| `/sync?wait=1` | Waits for completion and returns plain text (HTTP 200 on success, 500 on failure) |
| `/sync/view/:id` | Displays the activation page for a known job |
| `/sync/status/:id` | Returns public job state, phase, and start/finish timestamps; returns 404 for unknown jobs |
| `/microsoft/skus` | Returns Microsoft Graph subscribed SKU data; intended for administrative use |

The status response intentionally excludes patron details, credentials, and raw API error information. Job records are held in memory, capped at 100, and older completed jobs are pruned during new job creation. Jobs are lost on restart or redeployment. Concurrent requests are coordinated within one Node.js process only.

### Scheduled Synchronization

`node-cron` was removed because no scheduler was registered. The legacy `cron_schedule` setting is not used. If periodic reconciliation is needed, implement a protected external scheduler or a dedicated authenticated job trigger. Avoid exposing an unrestricted state-changing endpoint as a scheduling mechanism.

## Logging and Troubleshooting

Winston provides structured operational logs accessible through Render's **Logs** tab. The current logs include booking IDs, reservation status and dates, patron names and reservation emails, Microsoft account IDs and email addresses, SKU IDs, account actions, and license outcomes. Numeric library card numbers are limited to their last four digits.

The logging layer extracts selected HTTP status codes, recognized Graph/OAuth/network codes, and Entra error identifiers instead of dumping complete request or response objects. Restrict log access and retention because the operational fields still contain patron information.

| Symptom | Recommended action |
| --- | --- |
| Entra `AADSTS7000222` | Create a replacement client secret, update `MICROSOFT_CLIENT_SECRET` in Render, deploy and test. |
| Entra `AADSTS7000215` | Verify the secret value rather than the Secret ID. |
| HTTP 401 | Verify credentials, tenant, and token configuration. |
| HTTP 403 | Review application permissions and administrator consent. |
| HTTP 429 or upstream timeouts | Review API throttling and service availability; upstream Axios requests have a 45-second default timeout. |
| Wrong Microsoft account selected | Inspect expected and actual Microsoft email addresses; the current mismatch warning does not stop assignment. |
| No license assigned | Check booking eligibility, available seats, SKU configuration, and disabled service plans. |
| Activation page loses connection | Retry or contact staff; a disconnected browser does not necessarily mean the server job failed. |
| Security audit fails | Review the report, update dependencies and lockfile in a test branch, and redeploy after tests pass. |

## Testing and Dependency Maintenance

With Node.js 22 installed, the equivalent local commands are:

```bash
npm ci
npm test
npm audit --omit=dev --audit-level=low
```

The tests use simulated service responses to cover shared jobs, completion, license cleanup, upstream failures, missing SKU configuration, public status privacy, and safe diagnostic logging. They do not prove live tenant configuration, real licensing behavior, or complete application security.

Keep the lockfile committed and update it together with the manifest when applying dependency patches. Avoid automatically forcing major-version upgrades during production builds. Review the resulting changes, run tests, and perform a controlled live synchronization before merging into `main`.

## Security and Known Limitations

> [!IMPORTANT]
> This application can create directory accounts and revoke real Microsoft licenses. It is designed around a specific library lending workflow. Review and address the following limitations before using it in a shared production tenant.

- **License revocation scope:** Cleanup checks users holding the configured SKU against a set of matched display names. It is not restricted to a managed patron group. Unrelated accounts using the same SKU may be affected. Do not use the current cleanup logic where this could revoke staff or other organizational licenses; isolate the lending environment or implement an explicit managed-account safeguard first.
- **Account matching:** The current lookup selects the first matching display-name prefix, not a verified unique patron identifier. Email mismatches are logged as warnings but do not prevent assignment. Identical names and email local parts can cause account collisions.
- **Booking completeness:** The current LibCal query requests at most 100 bookings and does not paginate. Microsoft user enumeration also does not follow additional result pages. Review coverage of all relevant reservations, date boundaries, and directory users before relying on automatic cleanup.
- **Reservation dates:** Eligibility currently uses returned booking status and required identity fields; it does not independently enforce each reservation's start and end timestamps. Expiration depends on the returned booking set and subsequent synchronization.
- **Public API access:** Add appropriate authentication, authorization, and rate limiting for administrative and state-changing routes. Preserve patron access to a suitably scoped activation mechanism when redesigning access controls.
- **Credential handling:** Keep API credentials and initial passwords outside source control. Track secret expiration, rotate credentials, and review the shared initial-password design.
- **Repeated processing:** Duplicate SKU entries can cause unnecessary repeated Graph operations. Per-product filtering and stronger idempotency are future improvements.
- **Adobe support:** Legacy Adobe code and configuration remain in the repository, but Adobe is disabled and is not an operational integration in the current Microsoft sync flow. It requires separate implementation and testing before use.

## License

The current `package.json` declares the ISC license. Review the repository's license terms and those of the credited upstream project when redistributing or adapting this code.

## Support and Contributions

For configuration assistance, contact your institution's LibCal or Microsoft Entra administrator. For hosting issues, consult the [Render documentation](https://render.com/docs). Bug reports and improvement proposals can be submitted through GitHub Issues. Please remove patron data, secrets, tokens, and account identifiers from public reports and log excerpts.
