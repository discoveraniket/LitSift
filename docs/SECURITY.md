# Security

> Security expectations for development, deployment, and user data.

## Security objectives

- Keep credentials out of source control.
- Make provider data flow explicit.
- Protect local research workspaces from accidental modification.
- Fail safely when provider or filesystem operations fail.

## Secrets management

- Use `.env.local` for local environment values.
- Use application settings for user-managed provider keys.
- Never commit real API keys, tokens, or credentials.
- Never include secrets in screenshots or issue reports.

## Local data

- Workspace files remain under user control.
- Browser permissions govern workspace access.
- Local storage and IndexedDB may contain configuration or session data.
- Research documents may be sensitive and should be treated accordingly.

## External providers

- Document what content is sent to each provider.
- Use the least data necessary for a request.
- Review provider retention and privacy terms.
- Do not assume local processing when a hosted endpoint is selected.

## File-system safety

- Validate workspace handles and permissions.
- Keep rename/delete operations explicit.
- Avoid broad or destructive filesystem operations.
- Preserve manifest consistency during cascaded changes.

## Dependency and build hygiene

- Keep lockfiles committed.
- Review dependency updates.
- Run CI checks before merging.
- Keep generated output out of source control.

## Vulnerability reporting

<!-- TODO: Add the preferred private reporting channel. -->

- Do not publish an undisclosed vulnerability publicly.
- Include affected version, impact, and reproduction steps.
- Do not include live credentials or private documents.

## Security review checklist

- [ ] Secrets scan completed.
- [ ] `.env` files ignored.
- [ ] Provider data flow reviewed.
- [ ] Destructive file operations reviewed.
- [ ] Dependencies audited.
