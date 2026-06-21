# Security Policy

## Reporting a vulnerability

Please report security issues **privately** — do not open a public issue for an
unpatched vulnerability.

- Preferred: open a [GitHub Security Advisory](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
  on this repository ("Report a vulnerability").
- Or email the maintainer listed on the repository profile.

Include steps to reproduce and the impact you observed. You'll get an
acknowledgement, and a fix or mitigation timeline once the report is triaged.

## Supported versions

This is a small self-hosted project. Security fixes are applied to the latest
release on the `main` branch. Run the latest image.

## Threat model & operator responsibilities

This app is designed to be exposed directly to the internet, but it assumes:

- **You serve it over HTTPS.** Always terminate TLS at a reverse proxy. Tokens
  and passwords must never cross plain HTTP.
- **One instance is one household.** There is no public sign-up and no tenant
  isolation: every member can read and edit every list, by design. Don't treat
  separate users as security boundaries from each other.
- **Set `TRUSTED_PROXY_COUNT`** to your real proxy hop count so login rate
  limiting keys on the true client IP (see the README Security section).
- **Single worker.** The login throttle is in-memory and per-process; run one
  worker (the default) so its counters are authoritative.

For SSO, 2FA, or per-application access control, place a forward-auth proxy
(Authelia / Authentik) in front of the app rather than relying on app-level
controls.

## What the app does on its own

Persistent signing key, login rate-limiting with per-user lockout, forced
first-login password change, immediate session revocation on password change /
admin reset / account deletion, constant-time login (no username enumeration),
bcrypt password hashing, and a strict same-origin Content-Security-Policy plus
standard security headers on every response.
