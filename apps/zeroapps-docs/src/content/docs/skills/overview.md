---
title: Skills
description: The installable agent skill for ZeroVault.
---

Zero ships an installable agent skill that teaches a coding agent the verified
commands and endpoints for ZeroVault:

- **zerovault**: manage secrets and environment variables for a project, and load
  them into a process, a .env file, or a CI job.

It lives in the public repo
[`juanibiapina/zero-skills`](https://github.com/juanibiapina/zero-skills), the
source of truth for Zero's agent skills.

## Install

```bash
npx skills add juanibiapina/zero-skills
```

This uses the open-source [skills CLI](https://github.com/vercel-labs/skills). It
finds the skill and installs it into your agent's skills directory. Add
`--list` to preview, `-a <agent>` to target a specific agent, and `--copy` to copy files instead of
symlinking.

## Per-agent install

Skills are per-agent; one `SKILL.md` serves all of them. Pass `-a` to pick where
they land:

| Agent | `-a` value | Installs to |
|---|---|---|
| Pi | `pi` | `.pi/skills/` |
| Claude Code | `claude-code` | `.claude/skills/` |
| Codex | `codex` | `.codex/skills/` |

Use `-g` for the user-level directory instead of the project, or omit `-a` to be
prompted.

## Read the skill

- [zerovault/SKILL.md](https://github.com/juanibiapina/zero-skills/blob/main/zerovault/SKILL.md)
