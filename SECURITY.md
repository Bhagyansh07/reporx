# Security policy

## Reporting a vulnerability

Please report suspected vulnerabilities through GitHub's private security
advisory flow:

**Security → Advisories → New draft security advisory**

Do not open a public issue with exploit details, credentials, or sample data.
Include the affected route or component, reproduction steps, and the impact you
observed. You will get an acknowledgement as soon as possible.

## Scope

In scope:

- Authentication and authorization bypass
- Tenant isolation failures (one account reading another account's data)
- Import handling (zip-slip, zip bombs, path traversal, SSRF)
- Secret exposure in API responses, logs, UI, or build output
- Injection, unsafe deserialization, or command execution in scanners
- Broken access control on admin, run, proof, or report routes

Out of scope:

- Findings that require a compromised browser, host, or Supabase project
- Denial of service from intentionally oversized uploads beyond documented limits
- Missing hardening headers on non-production deployments
- Reports generated solely from automated scanners without a demonstrated impact

## Handling secrets

Never paste real credentials into an issue, pull request, screenshot, or test.
If a secret is exposed, rotate it in the provider console first, then open a
private advisory if the exposure is caused by this project.

Demo mode (`DEMO_MODE=true`) is intentionally open and must never be used with
real tenant data. Production deployments must run with `DEMO_MODE=false`,
Supabase JWT verification enabled, and only the reverse proxy exposed publicly.
