# Production readiness checklist

Everything that must be true before a real company uses Evently. Tick an item only with evidence: a test run, a screenshot or a signed note, linked from the [development log](DEVELOPMENT_LOG.md).

**2 January 2027: nothing is ticked. The app is a demo.**

## Must have

### Tenant isolation and access
- [ ] Isolation test covers every endpoint and passes
- [ ] Every tenant table has forced RLS, checked by an automatic test
- [ ] API database role can't bypass RLS
- [ ] Every default role tested against every endpoint
- [ ] Escalation, self-approval and last-owner rules tested
- [ ] Second factor on for platform administrators
- [ ] Outside penetration test done and serious findings fixed

### Money and tax
- [ ] Accountant has approved the posting table and worked examples
- [ ] Accountant has approved every active tax rule; no open item R1 to R12 affects a feature in use
- [ ] Trial balance matches customers, vendors, stock and tax
- [ ] Issued documents can't be changed, even directly as the API role
- [ ] 50 invoices issued at once give 50 different numbers with no gap
- [ ] Repeated requests and webhooks create one record
- [ ] Audit findings F1 to F25 each have a passing test or a written decision

### Stock
- [ ] Balances equal the sum of movements
- [ ] Simultaneous reservations can't overbook
- [ ] Every dispatch reconciles before it closes

### Security
- [ ] All [required tests](SECURITY_DOCUMENTATION.md#13-tests-that-must-pass) pass
- [ ] No secret in the frontend build, Git history or logs
- [ ] CORS, CSP, HSTS and rate limits checked on the live address
- [ ] Storage buckets private, upload checks active
- [ ] Dependency scan has no open high or critical finding

### Recovery and operations
- [ ] Full restore practised, time recorded
- [ ] Storage files backed up separately
- [ ] Rollback practised on staging
- [ ] Alerts reach a named person for downtime, errors, queue age and webhook failures
- [ ] Incident steps read by everyone on call

### Product
- [ ] No demo data, demo accounts or "simulate" buttons in production
- [ ] Existing Playwright suite passes against the API
- [ ] Five main workflows pass end to end
- [ ] Load targets met
- [ ] Works on a mid-range Android phone and an iPhone

### Integrations
- [ ] Each one offered has been verified live with a small real transaction
- [ ] Unverified ones are hidden or labelled
- [ ] The app keeps working when a provider is down

### Legal
- [ ] Terms, privacy notice and data processing terms reviewed by a lawyer
- [ ] Data protection duties reviewed, including staff location
- [ ] Retention periods set
- [ ] Support contact and breach process published

## Should have soon after

- [ ] Nonce-based CSP in place of `'unsafe-inline'`
- [ ] Status page
- [ ] Accessibility review of new screens
- [ ] Quarterly tax rule review in someone's calendar

## Sign-off

| Area | Name | Date | Evidence |
|---|---|---|---|
| Product | | | |
| Engineering | | | |
| Security | | | |
| Accounting and tax | | | |
| Legal | | | |
