import {z} from 'zod'

export const appSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  link: z.string().url(),
  description: z.string().min(1).optional(),
  mainFeatures: z.array(z.string().min(1)).optional(),
  useCases: z.array(z.string().min(1)).optional(),
  targetUsers: z.array(z.string().min(1)).optional(),
  limitations: z.array(z.string().min(1)).optional(),
  // Keep support for the earlier catalog shape while retaining the teammate's fields above.
  summary: z.string().min(1).optional(),
  features: z.array(z.string().min(1)).optional(),
  not_for: z.array(z.string()).optional().default([]),
})
export const appsSchema = z.array(appSchema).min(1).refine(
  apps => new Set(apps.map(app => app.id)).size === apps.length,
  'App IDs must be unique',
)
export type App = z.infer<typeof appSchema>
export const knowledgeAppsSchema = z.object({apps: appsSchema})
export const knowledgePostsSchema = z.object({
  posts: z.array(z.object({
    id: z.string().min(1).max(40),
    text: z.string().max(2000),
    category: z.enum(['match', 'off_topic', 'near_miss', 'not_request']),
  })).length(20),
})
export const requestSchema = z.object({
  postId: z.string().min(1).max(40).refine(value => value.trim().length > 0, 'postId must not be blank'),
  title: z.string().max(300),
  body: z.string().max(2000),
}).strict()
export const modelResultSchema = z.object({match: z.boolean(), appId: z.string().nullable(), why: z.string().max(1000)}).strict()
export function isEmptyPost(title: string, body: string): boolean {
  return !title.trim() && !body.trim()
}
