import { DESCRIPTION, TOP_HELP } from "./cli.js";

export const SKILL_DESCRIPTION =
  "Operate Basecamp through the basecamp-axi CLI - projects, todos and their subtasks, todolists, cards (kanban), messages, comments, " +
  "file uploads to Docs & Files, campfire chat, check-ins, people, search, cross-project reports, timesheet entries, hill charts, archiving or trashing recordings, and URL parsing. Use whenever a task touches Basecamp: " +
  "checking what is assigned to you, listing or creating todos, creating subtasks, completing or reassigning work, reading or replying to " +
  "messages and comments, moving cards, uploading files, posting to chat, reading check-in questions and posting check-in answers, logging or correcting time, moving hill chart dots and posting progress updates, or resolving a Basecamp link.";

export function extractCommandsBlock(): string {
  const match = TOP_HELP.match(/^(commands\[\d+\]:\n(?: {2}.*\n)+)/m);
  if (!match) throw new Error("Could not find commands block in TOP_HELP");
  return (match[1] as string).trimEnd();
}

export function createSkillMarkdown(): string {
  return `---
name: basecamp-axi
description: ${JSON.stringify(SKILL_DESCRIPTION)}
user-invocable: false
---

# basecamp-axi

${DESCRIPTION}

You do not need basecamp-axi installed globally - invoke it with \`npx -y basecamp-axi <command>\`.
If basecamp-axi output shows a follow-up command starting with \`basecamp-axi\`, run it as \`npx -y basecamp-axi ...\` instead.

basecamp-axi requires the [\`basecamp\`](https://github.com/basecamp/basecamp-cli) CLI installed and authenticated (\`basecamp auth login\`).
If a command fails with an authentication error, ask the user to run \`basecamp auth login\` themselves.

## When to use

Use basecamp-axi whenever a task touches Basecamp: seeing what is assigned to you or overdue; listing, viewing, creating, completing, or reassigning todos; creating their subtasks; browsing todolists; listing, viewing, creating, or moving kanban cards; reading or posting messages; reading or adding comments; uploading files to Docs & Files; posting to Campfire chat; logging, listing, changing, or deleting timesheet entries; reading a hill chart, moving its dots, and posting or reading progress updates; looking up people and mention handles; searching the account; or turning a Basecamp URL into ids.

## Workflow

1. Run \`npx -y basecamp-axi\` with no arguments for a dashboard - your open assignments with due dates, plus suggested next commands.
2. Most commands are project-scoped. Put \`--in <project id|name>\` AFTER the command (\`npx -y basecamp-axi todo list --in 48189809\`), or set \`BASECAMP_PROJECT\`, or rely on a \`.basecamp/config.json\` with \`project_id\`. Cross-project commands need no \`--in\`: \`report assigned\`, \`report overdue\`, \`timesheet report\`, \`search\`, \`project list\`, \`people\`, \`url parse\`.
3. Have only a bare recording id and no project or type? Run \`show <id>\` - it needs no project, reports what the item is and which project it is in, and suggests the right view command. Have a Basecamp link? Run \`url parse "<url>"\` first - it returns the project id, recording id, and the exact command to open it.
4. Drill in command-first: \`todo list\`, \`todo view <id>\`, \`message view <id>\`, \`card list\`, \`comment list <id>\`.
5. Comments are flat: comment on the parent todo, message, or card - never on another comment. A \`#__recording_<id>\` URL fragment is a comment id; reply to the recording in the path instead.
6. Long bodies are truncated with a marker showing total size; pass \`--full\` to the same view command when you need everything.
7. Every response ends with contextual next-step hints under \`help:\` - follow them.

## Commands

\`\`\`
${extractCommandsBlock()}
\`\`\`

Installed copies also inherit the SDK built-in \`update\` command (\`basecamp-axi update --check\`).

Run \`npx -y basecamp-axi --help\` for global flags, or \`npx -y basecamp-axi <command> --help\` for per-command usage.

## Tips

- Output is TOON-encoded and token-efficient; pipe through grep/head only when a list is very long.
- \`todo done\` and \`todo reopen\` are idempotent: an already-done todo reports \`already done (no-op)\` with exit 0.
- Subtasks are real checklist items under a todo or card, not separate todos. Create several in one call: \`subtask create <todo|card id> "Book venue" "Send invites" "Order cake"\` - never loop over titles. To complete one that already exists, run \`subtask list <todo|card id>\` for its id, then \`subtask done <subtask id>...\` (\`subtask reopen\` undoes it); \`todo view\` does not show subtasks.
- A \`TRASHED\` error means someone put the item in the trash. Stop and tell the user; do not recreate it, and restore it with \`recording restore\` only if they ask. Basecamp silently ignores some writes on trashed items, so basecamp-axi checks first.
- \`upload <file> --in <project>\` puts one file in the project's Docs & Files root. To attach a file to a comment, use \`comment create <id> "<text>" --attach <file>\` (repeatable) rather than uploading first.
- Message bodies and comment text accept Markdown. Mention people with \`[@Name](mention:<sgid>)\`; \`people view <id>\` prints the exact handle and \`people list --fields sgid\` adds the sgid column. The \`person:<id>\` form is not reliable.
- For multi-line text, write it to a UTF-8 file and pass \`--body-file <path>\` (messages, comments) or \`--description-file <path>\` (todos).
- Cards: column names are resolved to ids automatically (\`card move <id> --to Done\`); pass \`--card-table <id>\` only when a project has several tables.
- A \`TOOL_DISABLED\` error means the project has that Basecamp tool turned off; \`project view <id>\` lists the enabled tools. A \`DEPENDENCY_OUTDATED\` error means the installed \`basecamp\` CLI lacks a flag or command; ask the user to run \`basecamp upgrade\`.
- \`recording trash|archive|restore <id> --in <project>\` and \`timesheet delete <entry id|url>\` need \`--confirm\`. Timesheet deletion accepts one entry at a time. Without confirmation they print what would change and exit 0 without touching anything; rerun with \`--confirm\` to apply. Trash is reversible with \`recording restore\`; a deleted timesheet entry is gone for good.
- Timesheet: \`timesheet create <item id> --hours 1:30\` logs time on a to-do, message, card, or other item; \`timesheet list --in <project>\` or \`--item <id>\` lists entries; \`timesheet report\` is account-wide. \`timesheet update\` with values that already match is a no-op. A \`FORBIDDEN\` error usually means Timesheet is off for the account.
- Hill charts: \`hill view --in <project>\` shows each tracked todolist at 0-100 (50 is the top of the hill). \`hill update --dot "Design=60" --note "..."\` moves dots and posts a progress update; \`hill track <todolist>\` puts a list on the hill first. \`hill updates\` reads past progress updates.
- Unknown flags are rejected with the list of valid flags - fix the flag rather than retrying blindly.
- Exit codes: 0 success (including no-ops), 1 error, 2 usage error.
`;
}
