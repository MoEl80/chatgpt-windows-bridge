# Changelog

## December 2026 local tunnel integration

- Store the file-based bridge-key header reference in the generated tunnel profile so doctor and the runtime use consistent authentication.
- Add a credential-free integration test using the official tunnel-client local dev proxy, including read-only tool discovery and authenticated fixture reads.

## December 2026 installer and launcher follow-up

- Use a shell-free scheduled-task launcher with bounded server and tunnel logs.
- Refuse task-name collisions across checkouts; allow an explicit distinct task name.
- Check actual tunnel readiness before setup reports success and distinguish configuration-only setup.
- Add launcher logging tests and an opt-in real Windows task installation/restart/removal test.

## December 2026 runtime follow-up

- Bound concurrent jobs, retained completed results and per-job logs; rotate audit/access logs. Report truncated output and log failures separately.
- Use exclusive temporary files for staged writes.
- Add resource-retention regression tests.

## December 2026 hardening update

- Pin allowed roots for the lifetime of the server, refuse redirected roots, and return HTTP 503 when they are unavailable. Validate roots before listening.
- Refuse multiply-linked files and ambiguous Windows paths (device names, alternate data streams and trailing dots/spaces).
- Reject invalid UTF-8 edits without changing bytes, and check the original hash on every edit.
- Default unspecified access to read-only, require configuration for the launcher, and run regression tests during setup.
- Clear completed wait timers and report job-stop failures rather than claiming successful termination.
- Update transitive cross-spawn to 7.1.2 to resolve reported Windows command/argument injection advisories.
- Add real Windows regression tests; document job-output log sensitivity and application-level filesystem race limitations.

## November 2026 hardening update

Changes since the first public version, after independent reviews:

**Setup (`setup.ps1`)**
- A fresh install asks for an access level and no longer silently defaults to full access to the whole PC:
  1. read-only, one folder (recommended);
  2. full tools, with the direct file tools and default working directory limited to one folder;
  3. full Windows-user access (advanced).
- `config.json` is written as UTF-8 without a BOM, and a BOM is tolerated when it is read.
- Setup stops with an error if the local health check or `tunnel-client doctor` fails, instead of printing "All set".
- Setup checks OpenAI's current public `tunnel-client` release, installs or updates it, and verifies the ZIP against `SHA256SUMS.txt`.
- Re-running setup stops the running copy before changing binaries or config; uninstall stops the whole process tree.
- The launcher `.vbs` is written as UTF-16 so folder paths with non-English letters work.

**Server and launcher (`server.mjs`, `start.mjs`)**
- Roots resolve NTFS junctions and reparse points (realpath), so a junction inside an allowed folder cannot be used to reach another folder through the direct file tools.
- The direct file tools refuse `.state` and `config.json`. **In full mode, `run` remains an unrestricted shell as your Windows user. Roots do not sandbox it, and it can read `.state`.**
- `expected_sha256` is rechecked after staging, immediately before replacement. This is optimistic concurrency protection, not a lock.
- `edit_file` is capped at 50 MB; `read_file` keeps its 50 MB cap.
- `calls.log` stores tool metadata and a SHA256/length fingerprint for shell commands, not the raw command text.
- UTF-8 decoding of command output handles split characters and flushes at the end.
- `start.mjs` exits with an error on a port conflict or when required tunnel files or secrets are missing, so the task can restart it. A tunnel-client spawn error triggers a restart with backoff.
- `test.mjs` uses `fileURLToPath`, so setup and tests work in folders with spaces or Unicode.

**Validation, on a real Windows PC**
- `npm ci`, PowerShell parser checks and Node syntax checks passed.
- `node test.mjs` reported ALL PASS. It covers Git Bash, PowerShell, UTF-8 output, space/Unicode paths, read/write/edit, stale-SHA refusal, binary round trip, secret-file refusal, read-only mode, background jobs, and a real NTFS junction escape test.
