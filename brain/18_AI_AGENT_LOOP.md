# 18 — AI Agent Loop

Status: 🟢 ACTIVE. This is how every task gets done. No giant one-shot leaps.

## The loop

```
1. LOAD CONTEXT
   Read 00_MASTER_RULES + the spec file for the task
2. PICK ONE TASK
   From 15_MICROTASKS.md, status TODO or IN_PROGRESS
3. PLAN
   Files to touch, approach, test, rollback. 5 lines max.
4. WRITE THE TEST FIRST (or the fixture)
   If the task has no observable behavior, say why.
5. IMPLEMENT
   Smallest change that satisfies the acceptance criteria.
6. VERIFY
   Run the test. Run the type check. Run the demo-mode path.
7. RECORD
   Update 15_MICROTASKS (DONE), 16_CHANGELOG, 17_DECISIONS if changed.
8. STOP
   One task per cycle. Report what changed and what is next.
```

## Rules of engagement

1. **Read before write.** Open the file. Do not guess its contents.
2. **One task, one diff.** If the diff grows past ~200 lines, split the task.
3. **No invented APIs.** A call that is not in `07_API_CONTRACT.md` does not exist.
4. **No invented data.** Prices, limits, and provider behavior come from `05_DATA_SOURCES.md` or are marked `[UNVERIFIED]`.
5. **Demo mode always.** Every implementation runs keyless. Test it.
6. **Three strikes.** Same error three times → stop, summarize, hand back.
7. **Never delete user work.** Unfamiliar file or uncommitted change → investigate, ask.
8. **Secrets never printed.** Not in logs, not in diffs, not in test output.
9. **Contract changes are two-sided.** Pydantic + `lib/types.ts` + `07_API_CONTRACT.md`, same commit.
10. **No scope creep.** New idea → `17_DECISIONS.md` → ask. Do not build.

## Output shape for each cycle

```
Task: T-0XX
Changed: path/a.py, path/b.ts
Test: pytest tests/test_x.py -q  → 4 passed
Demo mode: verified (no keys)
Next: T-0XY
Blocked by: none | [reason]
```

## When stuck

- Re-read the spec file for the task.
- Check `09_ERROR_HANDLING.md` for the expected failure mode.
- Reduce to the smallest reproduction.
- If still stuck after 3 attempts: write the state, the attempts, and a concrete question. Stop.

## Context budget

- Load only the spec files the task needs, not the whole docs tree.
- Long files: grep for the section, read that range.
- Do not paste entire logs into the conversation; summarize and link the path.
