export * from './index'

import type { Model as BaseModel } from './index'
export type { Query } from './lib/types'
export type { PRRec, rawItem } from './types/json'

export type Model = BaseModel & {
  readonly deletedAt?: Date | null
}
