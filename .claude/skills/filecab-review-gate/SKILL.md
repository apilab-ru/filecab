---
name: filecab-review-gate
description: The Filecab review gate that runs before work goes to the owner - Claude code review, Codex review, security review and checks, then fixes, in a fixed order. Use when a wave or a feature is complete, before you report it to the owner.
---

# Review gate

Run this gate when an implementation wave is complete. Report to the owner only after it passes.

## Order

1. **Checks.** The `test-runner` agent runs the checks of the changed packages. Fix failures first; reviews of failing code waste tokens.
2. **Two reviews in parallel.**
   - `/code-review high` on the working tree.
   - The `codex-reviewer` agent: `codex review --uncommitted`, or `--base master` for a branch.
   - Add `/security-review` when the diff touches auth, fetch paths, file system, rate limits or user input.
3. **Merge the findings.** Remove duplicates. A finding that both reviewers report gets priority. Check each remaining finding in the code before you act on it.
4. **Fix.** Send each confirmed finding to the agent that owns the file, with `file:line` and the failure scenario only.
5. **Recheck.** The `test-runner` agent runs the checks again. Run `codex-reviewer` one more time on the fix diff.
6. **Stop rule.** At most 2 fix rounds. Then report the open findings to the owner, with the reason that each is open.

## Report to the owner

At most 20 lines: what changed, the check results, the fixed findings by reviewer, and the open findings. No raw review output.

## Scope

- Review only the changed code. Bugs that existed before go in a separate list.
- Style that `pnpm format` fixes is not a finding.
- Use `/code-review max` or `ultra` only when the owner asks.
