# Transfer and clean up release artifacts

Use the project's verified release workflow when it already handles these
steps. Confirm the selected host, release version, artifact and rollback paths,
and authorization before writing anything. This guide does not authorize a
service switch, a change to an SSH route, or deletion of other releases.

## Plan large transfers before downtime

1. Fix the release version and build in an isolated, task-owned directory. Record
   each complete artifact's size and SHA-256. For a multi-service release, plan
   the whole set before the first upload rather than staging during a stop.
2. Check local and remote space for the full files, partial transfers, and any
   basis or rollback copies, including quota and filesystem overhead. Estimate
   full-transfer time from the total size and known throughput (or a small
   authorized measurement). Allow time for verification. A task deadline is
   different from the SSH connection timeout or the tool's first wait interval.
3. Prefer delta transfer when the selected server has an authorized, immutable
   old artifact with a SHA-256 known from its release record. Use that file only
   as a read-only basis; do not make a running or rollback file the destination.
   Recompressed archives may share few blocks, so treat savings as an estimate.
   Without a trustworthy basis, choose an upload that can reuse partial bytes.
4. Check the actual sender and receiver capabilities, including their versions.
   If the helper is not supported, report the prerequisite and use the project's
   verified alternative or explicitly agree to a full upload. Do not silently
   switch to a non-resumable command, increase privileges, or install software.
5. Keep transfers outside live and watched paths. Verify the SHA-256 of every
   complete staged artifact and the availability of the rollback artifacts
   before stopping or switching a service. A successful upload is not yet a
   successful release.

## Reusable uploader

The optional `scripts/upload-artifact.mjs` next to this skill stages one regular
file per call. It uses local Node.js and OpenSSH, a local rsync with the needed
options, and a Linux target with GNU rsync, GNU coreutils (including
`sha256sum`, `stat`, `realpath`, `df`, and `mv`), `awk`, and `flock`. It does not
install a script or agent on the target. An rsync sender compatible with these
options can work without being GNU rsync; an openrsync receiver is not assumed
to preserve interrupted in-place writes even if it accepts the same flags.

First follow [SSH execution](ssh.md) and [authentication](authentication.md),
including strict verification and unattended access for each jump hop. From
the installed `server-ops` skill directory, an example invocation is:

```sh
node scripts/upload-artifact.mjs \
  --host app-test --expected-hostname app-test-01 \
  --file ./build/app.jar --staging-dir /srv/releases/staging/release-42 \
  --timeout-seconds 1800
```

- Pass the exact SSH alias and the known hostname when available. For a
  verified task connection, pass `--control-socket <socket>`; the helper will
  not open a new connection if that master disappears. Do not supply credentials
  to the helper. It uses the same SSH route but does not check all jump-host
  settings itself.
- `--staging-dir` must already be an authorized, canonical `0700` directory
  owned by the SSH account, outside live and watched locations. Use a separate
  directory for each release. The alias, artifact basename, and remote path
  components use ASCII letters, digits, dots, underscores or hyphens; the alias
  and basename start with a letter or digit. Paths must be absolute on the
  remote side and cannot contain symlinks, `.` or `..` components. Do not use a
  project-wide or shared staging directory as a deletion target.
- For a verified basis, pass `--basis-file <absolute-remote-path>` and
  `--basis-sha256 <known-sha256>` together. The helper checks the hash before
  copying the basis into this upload's slot; it never alters the old file. A
  resumed upload uses its existing partial instead of copying the basis again.
- `--timeout-seconds` bounds each staging or transfer command, not the entire
  invocation. Set it for the expected transfer and checksum cost, and give the
  caller enough time for the identity probe, upload and verification. Disk
  checks are a minimum estimate, not a reservation.
- Each artifact gets its own private slot keyed by its name and content hash.
  The helper writes only to the slot's `.partial` file, then gives it the
  artifact name within that slot only after SHA-256 verification. It will not
  overwrite a completed file or adopt a slot owned by another operation. Keep
  the source file unchanged and do not clean a slot concurrently with upload.
- The JSON result shows `state`, `bytes`, `sha256`, and the verified slot paths
  (`remote.directory`, `marker`, `partialFile`, and `readyFile` as applicable).
  Keep an inventory of those exact paths and the local build files. Use
  `readyFile` only as a **staged** source for the separately authorized release.
  `rsyncBytesSent`, if present, measures rsync protocol bytes, not SSH overhead.

### After a failure or interruption

A local timeout or SSH disconnect does not prove that the receiver stopped.
Do not automatically retry. Restore the same verified connection, then add
`--inspect` to the same invocation using the unchanged source file. This is
read-only on the target:

- `absent` or `empty`: no partial bytes are available; check the original error
  before attempting a transfer.
- `partial`: record the exact path and size. If nonempty, it can serve as the
  basis for rsync to resume; it is not a verified artifact. Rerun only after
  checking the failure and confirming the previous attempt is no longer active.
- `ready`: the staged file matches the local SHA-256; do not upload it again.
- A busy slot, unverified host, or unknown result is not a signal to start
  another upload or clean up. Resolve the specific blocker first. If you cannot
  use `--inspect`, check only the previously identified paths through SSH.

A different local file or digest is a different transfer. Do not reuse the old
slot by renaming or editing its marker. On a checksum failure, keep it out of
release, inspect the cause, and report which task-owned partials remain.

## Stage independent artifacts in bounded waves

Use the verified project runbook when it already coordinates staging.
Otherwise, the release owner can run separate invocations of the single-file
uploader in small groups on the verified host, before downtime:

1. Fix the list of expected files, sizes and SHA-256 digests before starting.
   Keep the source files unchanged and give each upload a distinct slot in
   this release's private staging directory. Never run two writers for the
   same slot. Check combined space for all artifacts, partials and rollback
   copies. Choose a concurrency limit from the shared link, SSH session
   capacity, remote disk and checksum load. Start with one transfer when
   capacity is unknown; try two if measurements show headroom. More workers
   do not increase the capacity of a shared link.
2. Start at most that many uploads at a time. For each artifact record the
   elapsed time, file bytes, `rsyncBytesSent` if present, exit status, and
   receipt or error. Keep expected hashes and exact slot paths with the
   results. The owner waits for every started invocation. On the first
   failure, stop launching new work and let the other started invocations
   settle; do not treat an interrupted local process as proof that its
   remote receiver stopped.
3. For each affected slot with a failed or unknown result, reverify the same
   host and use the read-only [inspection procedure](#after-a-failure-or-interruption)
   with the same source and staging arguments. Do not retry blindly, clean
   up a busy or unknown slot, or upload an already verified file again.
4. Before any service stop or switch, match every expected artifact to a
   `ready` receipt or inspection with the expected SHA-256 and exact staged
   `readyFile`. Verify the rollback copies are available and intact. A
   missing result, wrong hash, or unavailable rollback copy blocks the
   switch. The release owner performs any separately authorized activation;
   switch services in order, not concurrently, where they share dependencies
   or host resources.

For example, with a limit of two and artifacts A, B and C, start A and B
first. If both verify, stage C and check all three results and the rollback
copies before switching. If A times out while B is running, wait for B and
record its result; leave C queued. Inspect A before deciding whether to
resume it. Even if B is ready, do not switch while A or C is unverified.

Keep transfer metrics and receipts with the task. For longer retention,
follow the [per-host runbook rules](inventory.md#per-host-runbooks). Preserve
the evidence needed for recovery, cleanup and release tracing without copying
the upload transcript into project knowledge. Update the matching local release
record after verified cleanup. Record expiry never deletes release artifacts.

## Clean up only this release's temporary files

Keep a short list as you work: exact local or remote path, what created it,
and whether it is needed for resume, runtime, rollback, or the release record.
Before deleting, show this list in the task context and check current use,
ownership, and authorization. A staging slot can contain a `.upload-key`
marker, a `.partial` file, and a verified staged artifact; identify each from
this task rather than treating a matching name as evidence of ownership.

| State | Keep | Eligible for cleanup when authorized |
| --- | --- | --- |
| Transfer interrupted or outcome unknown | Local source, resumable partial and its slot, any needed backup | Do not remove a pending transfer or anything whose use is unknown |
| Release pending, failed, or rolled back | Artifacts still needed for retry or rollback, running files, release record | Only confirmed task files for an explicitly abandoned attempt, after checking nothing uses them |
| Release healthy and verified | Running artifacts, rollback artifacts required by the project, release record | Task-owned isolated build output, abandoned partials, and staged duplicates no longer needed |

List the exact files and directories to remove. If deletion is not already
in the authorized scope, leave them and report what remains. Remove only the
listed files and verified task-owned directories; remove an empty slot only
when none of its contents are needed. Do not recurse into a shared release
root, use wildcard deletion, follow symlinks, or apply a blanket retention
policy. Verify each removal and report any failure. The helper does not carry
out this cleanup.

## Report helper defects locally

The helper reports a stage (`phase`), reason (`code`), and native exit status
when known, without printing raw tool diagnostics. Normal access, disk space,
and connection failures are operational errors, not automatically skill defects.
For a reproducible defect in the helper or this guide, use the existing
`skill-feedback` rule even if a workaround succeeds. Reproduce in a safe fixture
first. Use operation `Upload artifact` and the stable phase/code or observable
failure; identify the maintained source and versions, and omit hostnames,
paths, release identifiers, credentials, and raw logs. Keep feedback in the
opted-in local queue; the helper does not collect or transmit reports itself.
