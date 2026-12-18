---
description: Run an independent local audit on the current branch diff before pushing
---

1. Inspect `git diff --stat` and `git diff` against `main`.
2. Run `npm run build && npm test` to confirm build and test integrity.
3. Verify any `VERIFIED:` claims in the walkthrough against actual test/diff evidence.
4. Confirm no protected files (`.github/workflows/**`, `.agents/**`) or sensitive floors were modified without human review.
