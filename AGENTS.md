# Maintaining project records

- When changing application behaviour, append a dated entry to [development change notes](docs/change-notes.md). Record what changed, the affected workflow, which checks ran and any remaining gaps. Link the applicable milestone for decisions and acceptance criteria.
- When changing a database model, migration, posting path or report's use of stored evidence, update the affected rows in the [database workflow map](docs/database-workflows.md) in the same change. Check model and field names against the Prisma schema, and check joins, posting rules and retries against the implementation.
- At milestone close or after a change to a shipped workflow, check the README, the roadmap’s opening status and milestone row, and the affected milestone guide. Update the current summaries in the same change. Review permissions, the screenshot walkthrough and the standards guide when the change affects their content.
- Keep dated planning decisions as history. In the milestone acceptance record, identify the tested revision, environment, checks actually run and remaining release work. Link to that record from other guides so readers can find the current result.
