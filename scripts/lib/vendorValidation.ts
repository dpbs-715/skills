import { access, lstat, readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'

import { createGitRunner } from './git.ts'
import { isRepoPath, localMarkdownReferences, withoutFencedExamples } from './markdownReferences.ts'
import type { VendorSkillMeta } from './metaTypes.ts'
import { validateMetadata } from './skillMetadata.ts'
import { GENERATED_SKILLS_DIR, SKILL_FILE } from './skillRendering.ts'
import { pathExists } from './utils.ts'
import type { ValidationIssue } from './validation.ts'
import { syncInfo, vendorBundle, type VendorBundle } from './vendor.ts'
import { checkPackageCheckout, inspectRevision } from './vendorRevision.ts'

async function checkReferences(root: string, dir: string, file: string, text: string, issues: ValidationIssue[]): Promise<void> {
  const path = relative(root, file)
  for (const reference of localMarkdownReferences(text, file, root)) {
    try { await access(reference.path) }
    catch {
      issues.push({ code: 'missing-markdown-reference', path, message: `Missing ${relative(root, reference.path)}; check the upstream link and package selection.` })
    }
  }
  // Inline code may describe a user-provided asset rather than a hard dependency.
  const paths = withoutFencedExamples(text).matchAll(/`((?:\.\/)?(?:references?|scripts|assets)\/[\w./-]+\.\w+)`/g)
  for (const target of new Set(Array.from(paths, match => match[1]))) {
    let found = false
    for (let base = dirname(file); isRepoPath(dir, base); base = dirname(base)) {
      const candidate = join(base, target)
      if (isRepoPath(dir, candidate) && await pathExists(candidate)) {
        found = true
        break
      }
    }
    if (!found) issues.push({ code: 'possible-resource-reference', severity: 'warning', path, message: `Unresolved inline example ${target}; check whether the task supplies this file.` })
  }
}

async function checkBundle(root: string, name: string, bundle: VendorBundle, sha: string, issues: ValidationIssue[]) {
  const dir = join(root, GENERATED_SKILLS_DIR, bundle.outputSkill)
  const fix = `Run pnpm skills sync --vendor ${name}.`
  const files = new Set<string>()
  if (await pathExists(dir)) {
    if (!(await lstat(dir)).isDirectory()) throw new Error(`Not a generated directory: ${dir}`)
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
      const file = join(entry.parentPath, entry.name)
      if (entry.isFile()) files.add(relative(dir, file))
      else if (!entry.isDirectory()) issues.push({ code: 'unexpected-generated-resource', path: relative(root, file), message: `Unexpected link or special file. ${fix}` })
    }
  }
  const sync = join(dir, 'SYNC.md')
  const info = files.delete('SYNC.md') ? await readFile(sync, 'utf8') : ''
  // Older bundles recorded the day of publication. It is not part of the lock.
  if (info.replace(/- \*\*Synced:\*\* \d{4}-\d{2}-\d{2}\n$/, '') !== syncInfo(bundle, sha)) {
    issues.push({ code: 'invalid-sync-info', path: relative(root, sync), message: `Missing or stale provenance. Expected ${bundle.source} at ${sha}, recorded ${/Git SHA:\*\* `([^`]+)`/.exec(info)?.[1] ?? 'none'}. ${fix}` })
  }
  for (const [file, source] of bundle.files) {
    const output = join(dir, file)
    const path = relative(root, output)
    const expected = await readFile(source)
    if (file === SKILL_FILE) validateMetadata(expected.toString(), bundle.outputSkill, relative(root, source), issues)
    if (!files.delete(file)) {
      issues.push({ code: file === SKILL_FILE ? 'missing-generated-skill' : 'missing-generated-resource', path, message: `Missing copy of ${relative(root, source)}. ${fix}` })
      continue
    }
    const actual = await readFile(output)
    if (!actual.equals(expected))
      issues.push({ code: file === SKILL_FILE ? 'stale-generated-skill' : 'stale-generated-resource', path, message: `Differs from ${relative(root, source)}. ${fix}` })
    if (file.toLowerCase().endsWith('.md')) await checkReferences(root, dir, output, actual.toString(), issues)
  }
  for (const file of files)
    issues.push({ code: 'unexpected-generated-resource', path: relative(root, join(dir, file)), message: `No matching package file. ${fix}` })
}

export async function validateVendors(root: string, vendors: Record<string, VendorSkillMeta>, issues: ValidationIssue[]) {
  const git = createGitRunner(root, { offline: true })
  for (const [name, vendor] of Object.entries(vendors)) {
    const path = `vendor/${name}`
    let revision
    try {
      revision = await inspectRevision(root, path, git)
      await checkPackageCheckout(path, vendor, git)
    }
    catch (error) {
      issues.push({ code: 'invalid-vendor', path, message: `${error}; check the submodule and run pnpm skills init.` })
      continue
    }
    if (revision.lock !== revision.head)
      issues.push({ code: 'unlocked-vendor', path, message: `HEAD ${revision.head} differs from index ${revision.lock}; preserve local commits and restore the locked checkout.` })
    if (revision.changes)
      issues.push({ code: 'dirty-vendor', path, message: `Local changes: ${revision.changes.split('\n')[0]}; preserve them and restore a clean checkout before syncing.` })
    for (const skill of Object.keys(vendor.skills)) {
      try {
        const bundle = await vendorBundle(root, name, vendor, skill)
        await checkBundle(root, name, bundle, revision.head, issues)
      }
      catch (error) {
        issues.push({ code: 'invalid-vendor', path: join(path, vendor.skillsDir ?? 'skills', skill), message: `${error}; check required files and source mapping before syncing.` })
      }
    }
  }
}
