import { loadConfig } from './configLoader.ts'

export { initConfig, loadConfig } from './configLoader.ts'
export type { SkillsConfig } from './metaTypes.ts'

export const {
  agentOnlySkills,
  alwaysOnInstructionSkills,
  installableSkills,
  linkTargets,
  localSkillSources,
  vendors,
} = await loadConfig()
