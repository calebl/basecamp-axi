# basecamp-axi vision

## Purpose

The easiest, cheapest way for any AI agent to work in Basecamp. It wraps the official Basecamp command-line tool in output that agents read quickly and act on safely.

## Audience

People who run AI agents, such as Claude Code, Codex or OpenCode, against their Basecamp accounts.

## Direction

In 1-2 years:

- A small open-source tool, installable as a package or an agent skill.
- It covers everyday Basecamp work: to-dos, cards, messages, chats, check-ins and files.
- Its published benchmark against the raw Basecamp tool stays current as Basecamp changes.

For now it stays a quiet tool: it is not promoted publicly.

## Principles

1. Measure it: every claim is backed by the benchmark.
2. Safe by default: secrets hidden, destructive actions need a confirm flag, and changes can be repeated safely.
3. Thin wrapper: build on the official Basecamp tool and never fork it.
4. Follow the AXI standard it is built on.
5. Small and dependable over feature-complete.

## Non-goals

Replacing Basecamp's own tool or app, a hosted service, and features for people rather than agents.
