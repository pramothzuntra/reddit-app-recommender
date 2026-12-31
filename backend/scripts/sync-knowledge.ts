import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {appSchema, knowledgeAppsSchema} from '../src/schema.js'

const source = resolve(process.cwd(), '../knowledge/apps.json')
const target = resolve(process.cwd(), 'data/apps.json')
const sourceText = await readFile(source, 'utf8')
const input = JSON.parse(sourceText) as unknown
const allowedAppFields = new Set(Object.keys(appSchema.shape))
if (!input || typeof input !== 'object' || Array.isArray(input)) {
  throw new Error('Catalog root must be an object.')
}
const root = input as Record<string, unknown>
const extraRootFields = Object.keys(root).filter(key => key !== 'apps')
if (extraRootFields.length) throw new Error(`Unexpected catalog fields: ${extraRootFields.join(', ')}`)
if (!Array.isArray(root.apps)) throw new Error('Catalog apps must be an array.')
for (const [index, app] of root.apps.entries()) {
  if (!app || typeof app !== 'object' || Array.isArray(app)) continue
  const unexpectedFields = Object.keys(app).filter(key => !allowedAppFields.has(key))
  if (unexpectedFields.length) {
    throw new Error(`Unexpected fields at apps[${index}]: ${unexpectedFields.join(', ')}`)
  }
}
const parsed = knowledgeAppsSchema.parse(input)
const ids = new Set<string>()
const records = new Set<string>()

for (const [index, app] of parsed.apps.entries()) {
  if (new URL(app.link).protocol !== 'https:') {
    throw new Error(`apps[${index}].link must use HTTPS`)
  }
  if (ids.has(app.id)) throw new Error(`Duplicate app ID: ${app.id}`)
  ids.add(app.id)
  const record = JSON.stringify(app, Object.keys(app).sort())
  if (records.has(record)) throw new Error(`Duplicate app record at apps[${index}]`)
  records.add(record)
}

await mkdir(resolve(process.cwd(), 'data'), {recursive: true})
let destinationText: string | undefined
try {
  destinationText = await readFile(target, 'utf8')
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

if (destinationText === sourceText) {
  console.info('Catalog already synchronized; no files updated.')
} else {
  await writeFile(target, sourceText, 'utf8')
  console.info('Updated backend/data/apps.json from knowledge/apps.json.')
}
console.info(`Validated and synchronized ${parsed.apps.length} apps.`)
