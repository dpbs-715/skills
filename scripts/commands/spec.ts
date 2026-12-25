import { discoverSpec } from '../lib/spec/discovery.ts'
import { configureSpec, selectWorkspace } from '../lib/spec/workspace.ts'

const usage = 'Invalid arguments. See pnpm skills spec --help'
const optionsByAction = new Map([
  ['init', ['--disable', '--framework', '--storage', '--owner', '--directory']],
  ['discover', []], ['list', ['--all', '--use']], ['resume', ['--use']],
  ['new', ['--title']], ['archive', ['--use']],
  ['decision', ['--what', '--why', '--phase', '--evidence', '--result', '--use']],
])

async function execute([action, ...args]: string[]) {
  const allowed = optionsByAction.get(action)
  if (!allowed) throw new Error(usage)
  const needsId = !['init', 'discover', 'list'].includes(action)
  const id = needsId ? args.shift() : undefined
  if (needsId && (!id || id.startsWith('-'))) throw new Error(usage)
  const options = new Map<string, string>()
  while (args.length) {
    const key = args.shift()!
    const value = ['--disable', '--all'].includes(key) ? 'true' : args.shift()
    if (!['--cwd', '--workspace', ...allowed].includes(key) || !value || value.startsWith('--') || options.has(key))
      throw new Error(usage)
    options.set(key, value)
  }
  const scope = await selectWorkspace(options.get('--cwd') ?? process.cwd(), options.get('--workspace'))
  if (action === 'init') {
    if (!scope) throw new Error('No matching workspace. Register it through project-init first.')
    const disable = options.has('--disable')
    if ((disable && allowed.some(key => key !== '--disable' && options.has(key)))
      || (!options.has('--storage') && (options.has('--owner') || options.has('--directory')))) throw new Error(usage)
    return configureSpec(scope, {
      disable, framework: options.get('--framework'), storage: options.get('--storage'),
      owner: options.get('--owner'), directory: options.get('--directory'),
    })
  }
  const discovery = await discoverSpec(scope, options.get('--use'))
  if (action === 'discover') return discovery
  if (!scope || !discovery.enabled) throw new Error('Spec is disabled for this workspace')
  const { framework } = discovery
  if (!framework) throw new Error(`Multiple frameworks. Select --use for an existing plan: ${discovery.candidates.join(', ')}`)
  if (framework !== 'native') {
    if (action !== 'list' && action !== 'resume') throw new Error(`${framework} is read-only in Spec`)
    const { readExternal } = await import('../lib/spec/external.ts')
    return readExternal(scope.checkout, framework, id)
  }
  const { listPlans, resumePlan, createPlan, archivePlan, recordDecision } = await import('../lib/spec/plans.ts')
  if (action === 'list') return listPlans(scope, options.has('--all'))
  if (!id) throw new Error(usage)
  if (action === 'resume') return resumePlan(scope, id)
  if (action === 'new') return createPlan(scope, id, options.get('--title') ?? id)
  if (action === 'archive') return archivePlan(scope, id)
  if (action === 'decision') return recordDecision(scope, id, {
    decision: options.get('--what'), why: options.get('--why'), phase: options.get('--phase'),
    evidence: options.get('--evidence'), result: options.get('--result'),
  })
  throw new Error(usage)
}

export async function run(args: string[]) {
  console.log(JSON.stringify(await execute(args), null, 2))
}
