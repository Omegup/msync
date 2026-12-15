import type { Timestamp } from '../../types'
import type { Arr, N, O, StrKey, jsonItem, notObj, rawItem } from '../../types'
import type { Expr } from '../types'
import { asExpr, asExprRaw } from './expr-base'

export const val = <T extends rawItem>(val: T): Expr<T, unknown> =>
  asExpr({
    raw: () =>
      asExprRaw<T, unknown, unknown>(
        (val && typeof val === 'object' && !(val instanceof Date)) ||
          (typeof val === 'string' && val[0] === '$')
          ? { $literal: val }
          : val,
      ),
  })

export const current: Expr<Timestamp, unknown> = asExpr({
  raw: () => asExprRaw<Timestamp, unknown, unknown>('$$CLUSTER_TIME'),
})
export const $rand: Expr<number, unknown> = asExpr({
  raw: () => asExprRaw<number, unknown, unknown>({ $rand: {} }),
})
export const nil = val(null)

export const $getField: {
  <T, K extends StrKey<T>, D, C = unknown>(expr: Expr<T, D, C>, field: K | Expr<K, D, C>): Expr<T[K], D, C>
  <T, K extends StrKey<T>, D, C = unknown>(
    expr: Expr<T | N, D, C>,
    field: K | Expr<K, D, C>,
  ): Expr<T[K] | null, D, C>
} = <T, K extends StrKey<T>, D, C = unknown>(expr: Expr<T | N, D, C>, field: K | Expr<K, D, C>) =>
  asExpr<T[K] | null, D, C>({
    raw: f =>
      asExprRaw({
        $getField: {
          field: typeof field === 'string' ? field : field.raw(f).get(),
          input: expr.raw(f).get(),
        },
      }),
  })

export type AddO<T> = T extends notObj ? T : T extends Array<infer U> ? Arr<AddO<U>> : O<{[K in keyof T]: AddO<T[K]>}> 

export const func = <T extends jsonItem, A extends readonly jsonItem[], D, C = unknown>(
  f: (...args: A) => T,
  ...args: { [X in keyof A]: Expr<AddO<A[X]>, D, C> }
) =>
  asExpr<AddO<T>, D, C>({
    raw: field =>
      asExprRaw({
        $function: {
          body: f.toString(),
          args: args.map(x => x.raw(field).get()),
          lang: 'js',
        },
      }),
  })

