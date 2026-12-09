# ArcticShift Security Threat Model

## Purpose
This document identifies security boundaries and verification work for ArcticShift. It is a threat-model and implementation checklist, not a certification or claim that every control has already been verified.

## Assets
- Auth0 sessions and user identity.
- Workspace membership and role assignments.
- Connector credentials and service installation client secrets.
- Database records containing projects, integrations, pipelines and job history.
- External service API tokens and installation endpoints.
- Job metrics, audit events and operational metadata.

## Trust boundaries
1. Browser to ArcticShift application.
2. ArcticShift server to PostgreSQL.
3. ArcticShift server to the external execution service.
4. External execution workers to customer databases and warehouses.
5. Workspace A to workspace B.

## Threats and required controls

| Threat | Required control | Verification |
|---|---|---|
| Cross-workspace data access | Scope every read/write by active workspace and verify resource ownership through project/integration/pipeline relationships | Negative API tests using two workspaces |
| Unauthorized mutations | Enforce OWNER/ADMIN/DEVELOPER/VIEWER policy server-side | Role matrix tests for every mutation route |
| Credential disclosure | Encrypt secrets at rest; never return raw connector config or installation secrets; redact logs | API response inspection and log scanning |
| Secret leakage to AI | Redact secrets before any explanation provider; send only error code and sanitized context | Unit tests with sentinel secrets |
| SSRF through self-managed URL | HTTPS policy, host/IP allowlists, redirect validation, DNS resolution checks and explicit private-network configuration | Test loopback, link-local, private IPv4/IPv6 and redirect targets |
| CSRF/session abuse | Use Auth0-supported session protections, same-site cookies and origin checks for state-changing requests | Browser/API security tests |
| Malicious JSON | Validate connector payloads and size limits; never execute user-supplied values | Fuzz/negative schema tests |
| Brute force/resource exhaustion | Rate limit login-adjacent and expensive discovery, test, run and AI endpoints | Load and throttling tests |
| Dependency compromise | Lock dependency versions, scan advisories, review CI actions | Dependency scan reports |
| Audit tampering | Server-generated audit events for sensitive actions; restrict access to audit history | Mutation and authorization tests |
| Encryption-key loss | Secure backup, documented rotation/re-encryption procedure | Recovery drill in non-production |
| Data overwrite | Require explicit sync modes and warn for overwrite behavior | Pipeline configuration and destination verification |

## Existing foundations observed
- Auth0-backed sessions.
- Workspace membership lookup in the shared authorization helper.
- Workspace-scoped database lookups in key resource APIs.
- Encrypted service installation client credentials.
- Server-side connector creation.
- Zod request validation.
- Audit event persistence for important creation actions.

These foundations still require a route-by-route audit and automated negative tests.

## Required release gates
- No cross-workspace reads or writes in automated tests.
- No raw secrets in browser responses, application logs or AI prompts.
- Self-managed endpoint policy reviewed for DNS rebinding and redirect behavior.
- Dependency scan has no unresolved critical/high findings or documented accepted exceptions.
- Backup and encryption-key recovery process documented and rehearsed.
- Production environment uses HTTPS, secure cookie settings and managed secret storage.

## Incident response checklist
1. Disable the affected installation or integration.
2. Revoke exposed service credentials at the upstream provider.
3. Rotate the affected credential and re-encrypt stored configuration through a controlled migration.
4. Review audit events and sanitized request IDs.
5. Identify affected workspaces and jobs.
6. Restore service only after access and connector tests pass.
