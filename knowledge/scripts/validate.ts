import {readFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {appSchema, knowledgeAppsSchema} from '../../backend/src/schema.ts'

const catalogPath = resolve(dirname(fileURLToPath(import.meta.url)), '../apps.json')
const allowedAppFields = new Set(Object.keys(appSchema.shape))

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

async function main(): Promise<void> {
  let input: unknown
  try {
    input = JSON.parse(await readFile(catalogPath, 'utf8')) as unknown
  } catch (error) {
    console.error(`Cannot read or parse ${catalogPath}: ${error instanceof Error ? error.message : 'unknown error'}`)
    process.exitCode = 1
    return
  }

  const root = input && typeof input === 'object' && !Array.isArray(input)
    ? input as Record<string, unknown>
    : undefined
  if (root) {
    const unexpectedRootFields = Object.keys(root).filter(key => key !== 'apps')
    if (unexpectedRootFields.length) {
      console.error(`Unexpected catalog fields: ${unexpectedRootFields.join(', ')}`)
      process.exitCode = 1
    }
  }

  const rawApps = (root?.apps as unknown[] | undefined) ?? []
  const idLocations = new Map<string, number[]>()
  const recordLocations = new Map<string, number[]>()
  let failed = process.exitCode === 1
  rawApps.forEach((rawApp, index) => {
    if (!rawApp || typeof rawApp !== 'object' || Array.isArray(rawApp)) return
    const record = rawApp as Record<string, unknown>
    if (typeof record.id === 'string') {
      idLocations.set(record.id, [...(idLocations.get(record.id) ?? []), index])
    }
    const identity = stableJson(record)
    recordLocations.set(identity, [...(recordLocations.get(identity) ?? []), index])
  })
  for (const [id, locations] of idLocations) {
    if (locations.length > 1) {
      console.error(`Duplicate app ID ${JSON.stringify(id)} at ${locations.map(index => `apps[${index}]`).join(', ')}`)
      failed = true
    }
  }
  for (const locations of recordLocations.values()) {
    if (locations.length > 1) {
      console.error(`Duplicate app record at ${locations.map(index => `apps[${index}]`).join(', ')}`)
      failed = true
    }
  }

  const parsedCatalog = knowledgeAppsSchema.safeParse(input)
  if (!parsedCatalog.success) {
    for (const issue of parsedCatalog.error.issues) {
      console.error(`${issue.path.join('.') || '(root)'}: ${issue.message}`)
    }
    process.exitCode = 1
    console.error('Catalog validation failed.')
    return
  }

  rawApps.forEach((rawApp, index) => {
    const location = `apps[${index}]`
    if (!rawApp || typeof rawApp !== 'object' || Array.isArray(rawApp)) return
    const record = rawApp as Record<string, unknown>
    const unexpectedFields = Object.keys(record).filter(key => !allowedAppFields.has(key))
    if (unexpectedFields.length) {
      console.error(`${location}: unexpected fields: ${unexpectedFields.join(', ')}`)
      failed = true
    }

    const result = appSchema.safeParse(record)
    if (!result.success) {
      for (const issue of result.error.issues) {
        console.error(`${location}.${issue.path.join('.')}: ${issue.message}`)
      }
      failed = true
      return
    }

    try {
      if (new URL(result.data.link).protocol !== 'https:') {
        console.error(`${location}.link: must use HTTPS`)
        failed = true
      }
    } catch {
      console.error(`${location}.link: must be a valid HTTPS URL`)
      failed = true
    }
  })

  if (failed) {
    process.exitCode = 1
    console.error('Catalog validation failed.')
    return
  }

  console.info(`Catalog validation passed: ${parsedCatalog.data.apps.length} apps.`)
  console.info('Text length limits: none are defined for app catalog fields in the backend schema.')
}

await main()
