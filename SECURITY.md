# Security Policy

## Supported versions

AgentTrace is pre-1.0. Security fixes land on `main` and in the latest `0.1.x` release.

## Reporting a vulnerability

Please report privately through GitHub's **Security → Advisories → Report a vulnerability** flow on [shivang-jindal/agenttrace](https://github.com/shivang-jindal/agenttrace/security/advisories). Do not open a public issue.

Include: affected version/commit, reproduction steps, impact, and any suggested fix. We aim to acknowledge within a few days.

## Threat model

AgentTrace is a local developer tool, not a multi-tenant service.

- The HTTP API has **no authentication** and binds to `127.0.0.1` by default. Exposing it publicly is a misconfiguration, not a supported deployment.
- Hook payloads and imported logs are **untrusted input**. They are validated, normalized, redacted, and stored as data; the UI renders them as text, never as HTML.
- Redaction is best-effort pattern matching. A missed secret is a bug worth reporting, but it is not a guarantee that arbitrary content is safe to share.
- The SQLite database and exports are **sensitive files**. Protect them with filesystem permissions and review them before sharing.

## In scope

- SQL injection or path traversal in the API/static server.
- Stored or reflected XSS in the UI or exported Markdown.
- Redaction bypasses for common credential formats.
- Crashes or denial of service from malformed log input.
- Dependency vulnerabilities that affect runtime behavior.

## Out of scope

- The API being reachable when deliberately bound to `0.0.0.0` without your own auth proxy.
- Secrets that remain because you shared the raw database or an export.
- Cost estimates differing from your invoice.
