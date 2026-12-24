import {copyFile, mkdir, access, readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {knowledgeAppsSchema} from '../src/schema.js'

const source = resolve(process.cwd(), '../knowledge/apps.json')
const target = resolve(process.cwd(), 'data/apps.json')
try {
  await access(source)
} catch {
  console.error('knowledge/apps.json is not available yet; teammate input is required.')
  process.exitCode = 1
}
if (process.exitCode !== 1) {
  const parsed = knowledgeAppsSchema.parse(JSON.parse(await readFile(source, 'utf8')))
  await mkdir(resolve(process.cwd(), 'data'), {recursive: true})
  await copyFile(source, target)
  console.info(`Validated and synchronized ${parsed.apps.length} apps to backend/data/apps.json`)
}
