```text

Install https://github.com/dpbs-715/skills.git on my machine and verify the installation. Carry out the setup rather than only giving me commands.

Use ~/agent-skills unless I specify another location. You are authorized to download the repository, install its required project dependencies, and register skills, rules, and agents for tools already configured on this machine, following the repository configuration. First identify the current agent and runtime environment; ask me if you cannot determine the target tool.

Setup requirements:

1. Check the operating system, Git, Node.js, and pnpm. After cloning, read AGENTS.md, README.md, package.json, meta.template.ts, any existing local meta.ts, and the relevant setup scripts. Treat the checked-out version as authoritative. Use the Node and pnpm versions declared in package.json, preferably through an existing version manager. For missing tools, prefer installation for the current user through an existing package manager; do not replace my system's default runtime. Explain any permission or environment blockers. On native Windows, check path handling and symlink support in both the scripts and the target agent. If WSL is needed, confirm that the agent runs in the same environment.

2. Clone normally if the destination does not exist. If it already exists, verify that it belongs to this repository and inspect the working tree. Preserve local changes; do not use reset --hard or force overwrites. When updating an older checkout that still tracks meta.ts, back it up outside the checkout before pulling and restore it afterward as local configuration. Update an existing checkout only when it is clean and can be fast-forwarded. If the directory belongs to something else, use a new directory or ask me to choose.

3. Read scripts/lib/defaultTargets.ts and docs/linking.md. Let init create missing meta.ts overrides; never copy the template. Preserve an existing meta.ts. For a full legacy configuration, preview pnpm skills migrate and follow docs/upgrading-local-meta.md; do not apply the migration without approval. Before linking, select only the intended destinations in the local overrides and list the tool directories and configuration files this setup will write to. Create directories only when the selected tool needs them. Use the Codex skills location for the current environment to avoid duplicate discovery. For Antigravity, read docs/antigravity.md before configuring its targets. Use the full link command in step 5 to install skills, roles, and rules and merge host configuration.

4. Preserve skills, agents, and rules from other sources. Back up existing configuration files before modifying them. Inspect OpenCode merge entries such as instructions and permission.external_directory; if they conflict with existing explicit settings, explain the differences and let me choose. Do not delete files with matching names to bypass link conflicts, and do not edit generated/ by hand.

5. Run the following sequence from the repository directory, proceeding only after each step succeeds. If the repository implementation has changed, adapt the sequence to its actual documentation and scripts:
   pnpm install --frozen-lockfile
   pnpm skills init
   pnpm skills sync
   pnpm skills link
   pnpm skills status
   pnpm skills validate

   Note: sync uses only the local submodule commits pinned by the parent Git index. Do not run update as part of setup. Stop and report dirty or missing dependencies instead of forcing a checkout. Record the final main repository and submodule revisions. The entire knowledge/ vault and local/knowledge/ cache are private. Linking is independent of them. Do not copy the author's private notes or credentials.

6. Run `pnpm skills status`. Inspect skipped entries, conflicts, and errors in the link output and explain each one. Plain `link` does not grant permissions. Show the proposed grants and ask before adding any; never use `--permissions replace` without explicit approval of the settings it replaces. Confirm that the target tool directories contain valid links to this repository, that repository paths in generated files point to my actual installation, and that the team-workflow skill, ui-designer role source files, and its role-only skills are readable. Verify these outcomes before declaring success.

7. Verify skill discovery and role loading using the current tool's capabilities. Codex uses team-workflow to pass repository roles to generic subagents. Pi CLI needs a subagent extension to load role files. In Pi Roam, check Skills and AGENTS.md files in the session's Settings on the working machine; use the role index, not CLI agent profiles. In Antigravity, inspect Customizations in the App or IDE, or /skills and /agents in its CLI. Do not launch a model task or change permissions merely to test discovery. If verification requires a new session or restart, clearly distinguish installed files from runtime behavior still awaiting verification, and tell me what to do next.

Finish with a brief installation report: repository path and revision, tools actually configured, installation results for skills/rules/agents, verification results, conflicts or skipped entries, and whether I need to reopen the session. Include two usable example prompts. One should ask team-workflow to coordinate a UI designer and a frontend engineer, then report the role and work performed by each subagent. There is no need to create an application project, commit code, or push anything to verify this installation.

```
