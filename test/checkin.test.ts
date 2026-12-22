import { test } from "node:test";
import assert from "node:assert/strict";
import { run, verbs } from "./fake-basecamp.js";

// Intent: SCR-377 part basecamp-axi-checkins - read check-in questions and post answers.
const today = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

const question = { id: 555, title: "What did you work on today?", paused: false, answers_count: 12, schedule: { frequency: "every_day" }, app_url: "https://3.basecamp.com/1/buckets/99/questions/555" };

test("checkin questions lists a project's questions with status", () => {
  const { stdout, status, calls } = run(["checkin", "questions", "--in", "99"], {
    "checkins questions": { ok: true, data: [question, { ...question, id: 556, title: "Any blockers?", paused: true }], summary: "2 check-in questions" },
  });
  assert.equal(status, 0);
  assert.deepEqual(calls[0]!.slice(0, 2), ["checkins", "questions"]);
  assert.ok(calls[0]!.includes("--in") && calls[0]!.includes("99"));
  assert.match(stdout, /555,What did you work on today\?,active/);
  assert.match(stdout, /556,Any blockers\?,paused/);
});

test("checkin questions without a project fails with a hint and calls nothing", () => {
  const { stdout, status, calls } = run(["checkin", "questions"], {});
  assert.equal(status, 2);
  assert.equal(calls.length, 0);
  assert.match(stdout, /needs a project/);
});

test("checkin reminders is account-wide: no project is forwarded and the wrapped question is unpacked", () => {
  const { stdout, status, calls } = run(["checkin", "reminders", "--in", "99"], {
    "checkins reminders": {
      ok: true,
      data: [{ group_on: "2026-12-22", question: { id: 555, title: "What did you work on today?", bucket: { id: 99, name: "Bench" } } }],
    },
  });
  assert.equal(status, 0);
  assert.ok(!calls[0]!.includes("--in"), "reminders must not take --in");
  assert.match(stdout, /555,What did you work on today\?,99,Bench,2026-12-22/);
});

test("checkin reminders reports an empty feed plainly", () => {
  const { stdout, status } = run(["checkin", "reminders"], { "checkins reminders": { ok: true, summary: "0 pending check-in reminders" } });
  assert.equal(status, 0);
  assert.match(stdout, /0 check-in questions are due/);
});

test("checkin answers reads one question's answers as plain text, filtered by person", () => {
  const { stdout, status, calls } = run(["checkin", "answers", "555", "--by", "me", "--in", "99"], {
    "checkins answers": {
      ok: true,
      data: [{ id: 801, group_on: "2026-12-21", created_at: "2026-12-21T15:00:00Z", creator: { name: "Caleb" }, content: "<div>Shipped the <strong>export</strong> screen</div>" }],
    },
  });
  assert.equal(status, 0);
  assert.deepEqual(calls[0]!.slice(0, 5), ["checkins", "answers", "555", "--limit", "25"]);
  assert.ok(calls[0]!.join(" ").includes("--by me"));
  assert.match(stdout, /801,Caleb,2026-12-21/);
  assert.match(stdout, /Shipped the \*\*export\*\* screen/);
});

test("checkin answers with no question lists across all projects without needing --in", () => {
  const { status, calls } = run(["checkin", "answers"], { "checkins answers": { ok: true, summary: "0 check-in answers across all projects" } });
  assert.equal(status, 0);
  assert.ok(calls[0]!.includes("--all-projects"));
  assert.ok(!calls[0]!.includes("--in"));
});

test("checkin answer posts once after confirming no answer exists for the day", () => {
  const { stdout, status, calls } = run(["checkin", "answer", "555", "Wired up the export screen.", "--in", "99"], {
    "checkins answers": { ok: true, summary: "0 answers" },
    "checkins answer create": { ok: true, data: { id: 900, creator: { name: "Caleb" }, parent: { title: "What did you work on today?" }, content: "<p>Wired up the export screen.</p>" } },
  });
  assert.equal(status, 0);
  assert.deepEqual(verbs(calls), ["checkins answers", "checkins answer"]);
  assert.deepEqual(calls[1]!.slice(0, 5), ["checkins", "answer", "create", "555", "Wired up the export screen."]);
  assert.match(stdout, /answered:/);
  assert.match(stdout, /id: 900/);
});

test("checkin answer refuses a duplicate for the same day and posts nothing", () => {
  const { stdout, status, calls } = run(["checkin", "answer", "555", "Again", "--in", "99"], {
    "checkins answers": { ok: true, data: [{ id: 801, group_on: todayIso, created_at: `${todayIso}T12:00:00Z` }] },
  });
  assert.equal(status, 1);
  assert.deepEqual(verbs(calls), ["checkins answers"]);
  assert.match(stdout, /already answered question 555/);
  assert.match(stdout, /checkin update 801/);
});

test("checkin answer --again skips the duplicate check", () => {
  const { status, calls } = run(["checkin", "answer", "555", "Second", "--again", "--in", "99"], {
    "checkins answer create": { ok: true, data: { id: 901 } },
  });
  assert.equal(status, 0);
  assert.deepEqual(verbs(calls), ["checkins answer"]);
});

test("checkin answer --date forwards the day, and a malformed date is rejected before any call", () => {
  const ok = run(["checkin", "answer", "555", "Back-filled", "--date", "2026-12-01", "--in", "99"], {
    "checkins answers": { ok: true, data: [{ id: 801, group_on: "2026-12-02" }] },
    "checkins answer create": { ok: true, data: { id: 902 } },
  });
  assert.equal(ok.status, 0);
  assert.deepEqual(ok.calls[1]!.slice(5, 7), ["--date", "2026-12-01"]);
  const bad = run(["checkin", "answer", "555", "x", "--date", "yesterday", "--in", "99"], {});
  assert.equal(bad.status, 2);
  assert.equal(bad.calls.length, 0);
});

test("checkin answer reads the text from --body-file", () => {
  const { status, calls } = run(["checkin", "answer", "555", "--body-file", "a.md", "--again", "--in", "99"], { "checkins answer create": { ok: true, data: { id: 903 } } }, { "a.md": "Line one\n\nLine two" });
  assert.equal(status, 0);
  assert.equal(calls[0]![4], "Line one\n\nLine two");
});

test("checkin answer with no text fails before any call", () => {
  const { status, calls } = run(["checkin", "answer", "555", "--in", "99"], {});
  assert.equal(status, 2);
  assert.equal(calls.length, 0);
});

test("checkin update replaces an answer's text", () => {
  const { stdout, status, calls } = run(["checkin", "update", "801", "Fixed text", "--in", "99"], {
    "checkins answer update": { ok: true, data: { id: 801, content: "<p>Fixed text</p>" } },
  });
  assert.equal(status, 0);
  assert.deepEqual(calls[0]!.slice(0, 5), ["checkins", "answer", "update", "801", "Fixed text"]);
  assert.match(stdout, /updated:/);
});

test("checkin on a project without Check-ins enabled maps to TOOL_DISABLED", () => {
  const { stdout, status } = run(["checkin", "questions", "--in", "99"], {
    "checkins questions": { ok: false, error: "Questionnaire not found: 99", code: "not_found" },
  });
  assert.equal(status, 1);
  assert.match(stdout, /Check-ins tool is not enabled in project 99/);
});
