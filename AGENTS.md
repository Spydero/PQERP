# Maintaining project records

- When changing application behaviour, append a dated entry to [development change notes](docs/change-notes.md). Record what changed, the affected workflow, which checks ran and any remaining gaps. Link the applicable milestone for decisions and acceptance criteria.
- When changing a database model, migration, posting path or report's use of stored evidence, update the affected rows in the [database workflow map](docs/database-workflows.md) in the same change. Check model and field names against the Prisma schema, and check joins, posting rules and retries against the implementation.
