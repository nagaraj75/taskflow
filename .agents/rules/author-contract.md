---
trigger: always_on
---
# Author Contract

1. Declare intent (`goal`, `expectedPaths`, `acceptanceCriteria`) before modifying code.
2. Keep edits inside `expectedPaths`; any scope expansion must be explicitly justified.
3. Never edit protected audit/CI files (`.github/workflows/**`, `.agents/**`, `CODEOWNERS`, `policy.yaml`).
4. Never delete, `.skip`, or weaken tests to make a check pass.
5. List every verification performed in your walkthrough starting with `VERIFIED:` so the Claim Ledger can independently re-verify it.
