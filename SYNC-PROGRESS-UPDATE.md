# Microsoft 365 sync progress update

Deploy this branch using the existing Render service and environment variables. No new packages or environment variables required. Keep the patron URL `https://microsoftsync.greenburghlibrary.org/sync`.

- Browser GET `/sync` starts or joins an in-memory sync job and redirects to its progress page. Refreshing that page does not start another job. Non-HTML clients (or `/sync?wait=1`) receive the original blocking plain-text response and status code, so existing HTTP schedulers can continue to use it. Browser-like schedulers should use `?wait=1` if they need completion status.
- The public status endpoint reports only generic stages and timestamps, no patron information. In-memory jobs are lost on restart; the user can retry. A single running job is shared by concurrent callers on one process. Completed job history is bounded and pruned on subsequent starts.
- Failed upstream calls and individual sync errors now produce a failure state rather than a false success. Cleanup is skipped for a SKU if an assignment fails, to avoid revoking from an incomplete active-user set. No SKU configuration, booking filter, account matching, or normal successful assignment logic was changed. Axios requests have a 45-second timeout per request.
- Render's initial cold-start screen remains outside app control. A static frontend on a separately hosted page or paid always-on instance would address that separately.
- The public sync trigger already existed and remains public; no authentication changes. This is a global sync, not individual verification. Existing booking logs and other pre-existing backend behavior are unchanged.

## Test before production
`node tests/sync-progress.test.js` uses only mock services. `node --check index.js` and `node --check public/sync.js` check syntax. Live Microsoft and LibCal API behavior and Render browser rendering are not tested here. Deploy to a test branch first and check a warm activation, a cold activation, two simultaneous browser tabs, refreshing the redirected page, and existing scheduled sync calls. Confirm the assigned license in Microsoft before using this in production.
