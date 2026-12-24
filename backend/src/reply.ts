import type {App} from './schema.js'

export function makeReply(app: App, why: string): string {
  const features = app.features?.slice(0, 4) ?? []
  const featureSection = features.length ? `\n\nMain features:\n${features.map(feature => `- ${feature}`).join('\n')}` : ''
  return `Hi! I'm Base. I think **${app.name}** might fit what you're looking for.\n\n${why.replace(/[\r\n]+/g, ' ').trim().slice(0, 300)}${featureSection}\n\nLink: ${app.link}\n\n---\n*I'm u/Base_Bot, the official bot of this community. I only recommend\napps from the developer who runs it. I'm automated and can be wrong.*`
}
