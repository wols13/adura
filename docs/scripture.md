# Scripture imports

The operator tool imports only the pinned snapshots defined in `src/scripture/sources.ts`.
It does not download archives or call a Bible API. Keep the original archives and their
notices in durable storage outside Git, including the comparison archives. Retain backups
of both that storage and PostgreSQL. All five imports currently cover the common 66 books.

The BSB source is the publisher's USJ v5.24 release. WEB, KJV, ASV and LSV use the
specified eBible USFX snapshots. `sources.ts` lists exact filenames, download locations,
sizes and digests for source archives; `REFERENCES` lists comparison archive filenames,
sizes and digests. The BSB comparison archive is `BSB_usx.zip` from the same publisher
release, saved locally as `publisher-BSB-v5.24-usx.zip`. The other comparison archives
are the corresponding eBible `<source>_vpl.zip` files. A digest identifies the pinned
bytes; it does not independently authenticate their origin. Review rights, notices and
the selected editions before publication.

## Database setup

The migration history includes a baseline for the original scaffold followed by additive
scripture migrations. Apply it with `npx prisma migrate deploy --config prisma7.config.ts`
only to a new, empty database after explicitly setting `DATABASE_URL`. An existing database
with scaffold tables requires a separately reviewed Prisma baselining procedure; do not
apply the baseline blindly. Test restores before using a database for production.

## Operator workflow

Place the pinned source and comparison archives in one directory. For example:

```powershell
npx tsx scripts\scripture.ts validate BSB C:\path\to\archives
```

Validation checks archive bounds and digests, source structure, common-book coverage,
verse and note-only counts, and comparisons with the pinned alternate export. No database
is touched by `validate`. Comparison exports are from the same publishers and are not
independent proof of textual correctness. BSB comparison preserves word boundaries.
For eBible, brackets are ignored only in the comparison, not in imported content. Title-
affected VPL verses are reported separately. For WEB Psalm 68:32, the structured source's
spacing is intentionally retained rather than changed to match the alternate export.

After review, explicitly target the intended database:

```powershell
$env:ADURA_SCRIPTURE_DATABASE_URL = '<explicit PostgreSQL connection string>'
npx tsx scripts\scripture.ts import BSB C:\path\to\archives '<operator>' --confirm-write
npx tsx scripts\scripture.ts activate BSB '<release-id>' '<operator>' --confirm-write
```

Import parses and validates before opening a database transaction. A successful transaction
stores source documents, structured verses, the validation report and a
validated release; it does **not** activate it. Reimporting the same source and parser
revision is idempotent. Increment `PARSER_REVISION` when a parser change could affect
stored content, so the same source can form a separate release. Activation is an atomic
version switch, serialized per version, with an append-only audit event. To return to a
previously active release:

```powershell
npx tsx scripts\scripture.ts rollback BSB '<previous-release-id>' '<operator>' --confirm-write
```

PostgreSQL triggers reject mutation of validated releases, their content and audit events.
This is not a substitute for restricting database credentials and operator access. The
operator name is supplied locally, not authenticated; no web administration endpoint is
provided. Protect the connection string and do not commit it. The tool does not delete
releases or archives.

`resolvePassages` defaults to KJV, reads the active release without substituting versions,
and reports missing references and note-only verses separately. The reader-facing results
omit section headings and notes attached to those headings; both remain in the original
source documents. Verse notes remain available. Coverage and resolution use the 66-book chapter map.
Verse numbering varies by edition: missing numeric references are reported as unresolved,
not asserted to be deliberate omissions.

## Verification

`npm test` runs lightweight tests without source files. To run snapshot and integration
tests, use a **disposable, isolated local PostgreSQL server** with all migrations applied:

```powershell
$env:ADURA_SCRIPTURE_ARCHIVES = 'C:\path\to\archives'
$env:ADURA_TEST_DATABASE_URL = '<isolated local PostgreSQL connection string>'
$env:ADURA_TEST_DB_ACK = 'isolated-disposable'
npm test
```

Integration tests import and activate all five versions and create test records. They do
not clean up the database; never point them at a database containing data you need.
