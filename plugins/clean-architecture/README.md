# Clean architecture skill

Architectural principles for boundaries, dependency direction and system structure, distilled from Clean Architecture.

## Claude Code plugin

```bash
claude plugin marketplace add curlycodelabs/skills
claude plugin install clean-architecture@curlycode
```

Ask Claude to design or restructure a system, place business logic, draw component boundaries or apply hexagonal or ports-and-adapters ideas. The skill loads its rules, with deeper guidance in `references/architecture.md`.

## Any other agent

The skill is plain Markdown: copy the `skills/clean-architecture` folder into the skills folder your agent reads.
