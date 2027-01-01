---
name: filecab-review-gate
description: The Filecab review gate that runs before work goes to the owner - Claude code review, Codex review, security review and checks, then fixes, in a fixed order. Small changes need only the checks. Use when a wave, a feature or any code change is complete, before you report it to the owner.
---

# Review gate

Run this gate when a code change is complete. Report to the owner only after it passes.

## Small changes

A small change needs only step 1, the checks. Skip the Claude review, the Codex review and the recheck. Tell the owner in the report that the reviews were skipped.

A change is small when all of these are true:

- It changes the interface or the texts, or it fixes a bug in one feature.
- It does not change a public API, a shared contract, a database schema, a local collection schema or a dependency.
- It does not touch auth, sign-out, private data, synchronization, deletion of user data, fetch paths, the file system or rate limits.

The number of files does not matter. Texts, tests and props passed through components add many files to a small change.

The owner decides when the owner says that a change needs a review or needs none. When you are not sure, run the full gate.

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
