# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report vulnerabilities privately through GitHub's
[private vulnerability reporting](https://github.com/ReyanshBarmeda/RayFlow/security/advisories/new)
(Security → Report a vulnerability). Include:

- A description of the issue and its impact
- Steps to reproduce
- Affected version, operating system, and whether you used the web or desktop
  build
- Any suggested fix, if you have one

You can expect an acknowledgement within a few days and a fix or mitigation as
soon as practical. Please give the project a reasonable window to ship a fix
before disclosing the issue publicly.

## Scope

RayFlow runs every recording and edit locally. It does not have a backend,
user accounts, or telemetry, and it does not upload your recordings. The most
relevant areas for security reports are therefore:

- Electron hardening (context isolation, sandbox, preload surface, IPC
  handlers in `electron/main.ts`)
- The Content-Security-Policy in `index.html`
- File handling in the `file:save` IPC path

## Supported versions

Only the latest release on the `main` branch receives security fixes.
