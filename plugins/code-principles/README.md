# Code principles skill

Actionable principles for writing, refactoring and debugging code, distilled from Clean Code and The Pragmatic Programmer.

## Claude Code plugin

```bash
claude plugin marketplace add curlycodelabs/skills
claude plugin install code-principles@curlycode
```

Ask Claude to write, refactor or debug code, or to apply clean code principles. The skill loads its rules on names, functions, comments, errors, tests and debugging, with deeper guidance in `references/principles.md`.

## Any other agent

The skill is plain Markdown: copy the `skills/code-principles` folder into the skills folder your agent reads.
