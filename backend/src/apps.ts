import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {appsSchema, knowledgeAppsSchema, type App} from './schema.js'

const here = fileURLToPath(new URL('.', import.meta.url))
export async function loadApps(): Promise<App[]> {
  const sample = process.env.USE_SAMPLE_DATA === 'true'
  const path = sample ? resolve(here, '../data/apps.sample.json') : resolve(here, '../data/apps.json')
  let raw: string
  try { raw = await readFile(path, 'utf8') }
  catch { throw new Error(sample ? 'Sample app data is missing' : 'Production app data is missing: backend/data/apps.json (run npm run sync-knowledge)') }
  const value: unknown = JSON.parse(raw)
  if (Array.isArray(value)) return appsSchema.parse(value)
  return knowledgeAppsSchema.parse(value).apps
}
