## Summary

<!-- What changed and why? -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Tests
- [ ] Documentation
- [ ] Maintenance

## Validation

- [ ] I ran `node --test tests/security.cjs tests/unit.cjs tests/smoke.cjs` when relevant.
- [ ] If `package.json` changed, `package-lock.json` is committed together (`npm run test:lockfile` passes) and `express` remains in production `dependencies`.
- [ ] I checked the diff for accidental secrets and credentials.
- [ ] I ran the built-in self-test at `?selftest=1`.
- [ ] I checked light and dark themes and a narrow viewport.
- [ ] I checked offline behavior if PWA resources changed.

## Privacy and security

- [ ] No analytics, third-party tracking, or unnecessary external requests were added.
- [ ] User-controlled content is rendered safely (no unsafe `innerHTML` usage).
- [ ] Imported files and user input are validated.
- [ ] Security-sensitive changes include regression tests for affected attack surfaces.
- [ ] CI workflows use read-only permissions and full-SHA-pinned third-party actions.

## Screenshots / recordings

<!-- Add genuine captures for visible UI changes. Use demo data only. -->

