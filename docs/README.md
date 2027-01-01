# Evently documentation

**The frontend is built and runs as a demo. The backend's foundation (Phase 2) is built and tested on a local PostgreSQL. It has not run on Supabase, and no screen uses it yet.** Pages marked *Plan* describe what will exist.

## Start here

| You are | Read |
|---|---|
| Using the app | [User guide](USER_GUIDE.md) |
| Deciding what happens next | [Roadmap](IMPLEMENTATION_ROADMAP.md), then the [open decisions](SYSTEM_ARCHITECTURE.md#12-open-decisions) |
| An accountant | [GST and TDS research](COMPLIANCE_RESEARCH.md), then [accounting rules](BUSINESS_LOGIC_DOCUMENTATION.md#13-accounting) |
| A new developer | [Main README](../README.md), [Audit](PROJECT_AUDIT.md), [Architecture](SYSTEM_ARCHITECTURE.md), [`CLAUDE.md`](../CLAUDE.md) |

## All documents

| Document | Answers | State |
|---|---|---|
| [PROJECT_AUDIT.md](PROJECT_AUDIT.md) | What exists, and what is wrong with it? | Current |
| [USER_GUIDE.md](USER_GUIDE.md) | How do I do my work in the app? | Current |
| [FRONTEND_BACKEND_MAPPING.md](FRONTEND_BACKEND_MAPPING.md) | What does each screen need from the backend? | Plan |
| [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) | How do the parts fit, and why? | Foundation built, rest plan |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Which tables, and how is each company's data kept apart? | 25 tables built, rest plan |
| [API_DOCUMENTATION.md](API_DOCUMENTATION.md) | Which endpoints, permissions and errors? | 48 endpoints built, rest plan |
| [BUSINESS_LOGIC_DOCUMENTATION.md](BUSINESS_LOGIC_DOCUMENTATION.md) | What are the rules for money, stock and tax? | Plan, with today's rules marked |
| [COMPLIANCE_RESEARCH.md](COMPLIANCE_RESEARCH.md) | What do GST and TDS require, and how sure are we? | Needs professional review |
| [SECURITY_DOCUMENTATION.md](SECURITY_DOCUMENTATION.md) | How is data protected? | Plan, with what is built and tested |
| [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) | In what order, and when is a phase done? | Phase 2 built locally |
| [DEPLOYMENT.md](DEPLOYMENT.md) | How do I release it? | Frontend current, backend plan |
| [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) | What must be configured? | Current |
| [PRODUCTION_READINESS_CHECKLIST.md](PRODUCTION_READINESS_CHECKLIST.md) | Is it safe to go live? | Nothing ticked |
| [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) | What was done, and when? | Current |

## Reference codes

- **F1–F25** audit findings (F1, F2, F3 and F15 fixed), in the [audit](PROJECT_AUDIT.md#7-findings-to-fix-not-copy)
- **D1–D10**, **O1–O8** decisions made and open, in the [architecture](SYSTEM_ARCHITECTURE.md#11-decisions)
- **R1–R14** questions for a tax professional, in the [research](COMPLIANCE_RESEARCH.md#6-open-items-for-professional-review)

## Keeping them true

Change a document in the same pull request as the code it describes. When something planned is built and tested, change its status and add a log entry. Each fact lives in one document; others link to it.
