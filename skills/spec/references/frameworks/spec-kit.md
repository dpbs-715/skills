# Spec Kit

Read relevant project principles from `.specify/memory/constitution.md`
when making a project decision. Use the project's configured feature
selection, existing feature metadata, branch and requested ID to find the
right feature. Do not create or switch branches during lookup.

Use `spec list` for the conventional `specs/<feature>/` layout and
`spec resume <id>` for the selected feature. Read `spec.md` for behavior,
`plan.md` for the approach and `tasks.md` for implementation status.
Follow links into contracts, data models and research only as needed.
Treat checklists for requirement quality separately from engineering tasks.
An absent task list means unknown progress.

For custom layouts and authorized changes use the repository's existing
Spec Kit workflow. Never reinitialize it, regenerate tasks or create a
parallel native plan during recovery.
