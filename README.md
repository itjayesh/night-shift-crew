# Night Shift Crew

A crew of AI agents that pays down tech debt overnight, and nothing merges unless SonarQube says it is safe.

## How it works

```mermaid
flowchart LR
  A[Planner] --> B[Fixer]
  B --> C[Verifier]
  C -->|pass| D[Merge]
  C -->|fail| E[Close PR]
  E --> F[Reporter]
  D --> F[Reporter]
```

- Planner reads SonarQube issues and picks tonight's list.
- Fixer is Tirion running headless, one branch and draft PR per issue.
- Verifier runs tests and waits for the SonarQube quality gate, merges only on pass, otherwise closes the PR and records why.
- Reporter writes the morning report, listing what went wrong first.

## Crash safety

Every issue is a durable Omega run with checkpoints. If the machine dies, the crew resumes from the last saved step and never redoes finished work.

## Safety rails

- Draft PRs only.
- Never pushes to main.
- Nightly cost cap.
- Kill-switch file.

## Status

Work in progress during the hackathon (Dec 2026). Setup instructions coming.

## Built with

- Tirion (main build tool)
- Omega
- SonarQube Cloud

## Other AI tools used

- Claude Code (planning and review)
- Google Stitch (dashboard design)
