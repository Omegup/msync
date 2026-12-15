import type { App, Arr, HKT, KVEntry, N, O, PRRec, RORec, Rec, Replace, notArr } from '../../types'
import { ctx, type Field } from '../field'
import type { Expr } from '../types'
import { gte, add } from './arith'
import { field } from './object'
import { asBoolExpr, asExpr, asExprRaw } from './expr-base'
import { $let, eq, ite } from './logic'
import { val } from './val'

export const size = <T, D, C>(expr: Expr<Arr<T>, D, C>) =>
  asExpr<number, D, C>({
    raw: f => asExprRaw({ $size: expr.raw(f).get() }),
  })

export const filterDefined = <T, D, C = unknown>(expr: Expr<Arr<T | N>, D, C>) =>
  filter({
    expr,
    as: 'x',
    cond: ctx()('x').expr(),
  }) as Expr<Arr<T>, D, C>

export const filter = <T, D, K extends string, C = unknown>({
  as,
  cond,
  expr,
  limit,
}: {
  expr: Expr<Arr<T>, D, C>
  as: K
  cond: Expr<unknown, D, C & RORec<K, T>>
  limit?: Expr<number, D, C>
}) =>
  asExpr<Arr<T>, D, C>({
    raw: f =>
      asExprRaw({
        $filter: {
          input: expr.raw(f).get(),
          as,
          cond: cond.raw(f).get(),
          ...(limit ? { limit: limit.raw(f).get() } : {}),
        },
      }),
  })
export const sortArray = <T, D, C, K extends keyof T>({
  sortBy,
  expr,
  order,
}: {
  expr: Expr<Arr<T>, D, C>
  sortBy: K
  order?: 1 | -1
}) =>
  asExpr<Arr<T>, D, C>({
    raw: f =>
      asExprRaw({ $sortArray: { input: expr.raw(f).get(), sortBy: { [sortBy]: order ?? -1 } } }),
  })

export const isArray = <T extends notArr, D, C, F extends HKT<T | Arr<T>>>(
  expr: Expr<T | Arr<T>, D & (App<F, T> | App<F, Arr<T>>), C>,
) =>
  asBoolExpr<D & App<F, Arr<T>>, D & App<F, T>, C>({
    raw: f => asExprRaw<never, unknown, C>({ $isArray: expr.raw(f).get() }),
  })

export const inArray = <T, D, C>(item: Expr<T, D, C>, expr: Expr<Arr<T>, D, C>) =>
  asExpr<boolean, D, C>({
    raw: f => asExprRaw({ $in: [item.raw(f).get(), expr.raw(f).get()] }),
  })

export const array = <T, D, C = unknown>(...exprs: Expr<T, D, C>[]) =>
  asExpr<Arr<T>, D, C>({
    raw: f => asExprRaw(exprs.map(x => x.raw(f).get())),
  })

export const concatArray = <T, D, C>(...exprs: Expr<Arr<T>, D, C>[]) =>
  asExpr<Arr<T>, D, C>({
    raw: f => asExprRaw({ $concatArrays: exprs.map(x => x.raw(f).get()) }),
  })

export const $setUnion = <T, D, C>(...exprs: Expr<Arr<T>, D, C>[]) =>
  asExpr<Arr<T>, D, C>({
    raw: f => asExprRaw({ $setUnion: exprs.map(x => x.raw(f).get()) }),
  })

export const first = <T, D, C>(expr: Expr<Arr<T>, D, C>) =>
  asExpr<T | null, D, C>({
    raw: f => asExprRaw({ $first: expr.raw(f).get() }),
  })
export const firstSure = first as <T, D, C>(expr: Expr<Arr<T>, D, C>) => Expr<T, D, C>
export const last = <T, D, C>(expr: Expr<Arr<T>, D, C>) =>
  asExpr<T | null, D, C>({
    raw: f => asExprRaw({ $last: expr.raw(f).get() }),
  })

export const $arrayElemAt = <T, D, C>(expr: Expr<Arr<T>, D, C>, idx: Expr<number, D, C>) =>
  asExpr<T | null, D, C>({
    raw: f => asExprRaw({ $arrayElemAt: [expr.raw(f).get(), idx.raw(f).get()] }),
  })

export type NullToOBJ<N extends null> = N extends null ? O : N

export const mergeObjects = <T1, T2, D, C = unknown, N extends null = never>(
  ...exprs: readonly [Expr<T1 | N, D, C>, ...[...Expr<T1 | T2 | N, D, C>[], Expr<T2, D, C>]]
) =>
  asExpr<(T1 | NullToOBJ<N>) & T2, D, C>({
    raw: f => asExprRaw({ $mergeObjects: exprs.map(x => x.raw(f).get()) }),
  })

export const $objectToArray = <T extends O, D, C>(expr: Expr<T, D, C>) =>
  asExpr<Arr<KVEntry<T>>, D, C>({
    raw: f => asExprRaw({ $objectToArray: expr.raw(f).get() }),
  })

export const $arrayToObject = <T, D, C>(expr: Expr<Arr<KVEntry<T>>, D, C>) =>
  asExpr<O<Partial<T>>, D, C>({
    raw: f => asExprRaw({ $arrayToObject: expr.raw(f).get() }),
  })

export type RecEntry<K extends string, V> = Rec<'k', K> & Rec<'v', V>

export const $emptyRecord = <K extends string, V, D = unknown, C = unknown>() =>
  asExpr<O<PRRec<K, V>>, D, C>({
    raw: () => asExprRaw({}),
  })

export const $recordToArray = <K extends string, V, D, C>(expr: Expr<O<PRRec<K, V>>, D, C>) =>
  asExpr<Arr<RecEntry<K, V>>, D, C>({
    raw: f => asExprRaw({ $objectToArray: expr.raw(f).get() }),
  })

export const $recordFromArray = <K extends string, V, D, C>(expr: Expr<Arr<RecEntry<K, V>>, D, C>) =>
  asExpr<O<PRRec<K, V>>, D, C>({
    raw: f => asExprRaw({ $arrayToObject: expr.raw(f).get() }),
  })

export const anyElementTrue = <D, C = unknown>(expr: Expr<Arr<boolean>, D, C>) =>
  asExpr<boolean, D, C>({
    raw: f => asExprRaw({ $anyElementTrue: expr.raw(f).get() }),
  })

export type Reduce<T, V> = RORec<'value', V> & RORec<'this', T>
export const $reduce = <T, V, D, C>(
  input: Expr<Arr<T>, D, C>,
  initialValue: Expr<V, D, C>,
  inExpr: Expr<V, D, Replace<C, Reduce<T, V>>>,
) =>
  asExpr<V, D, C>({
    raw: f =>
      asExprRaw({
        $reduce: {
          input: input.raw(f).get(),
          initialValue: initialValue.raw(f).get(),
          in: inExpr.raw(f).get(),
        },
      }),
  })

const indexOfArray = <T, D, C>(array: Expr<Arr<T>, D, C>, item: Expr<T, D, C>) =>
  asExpr<number, D, C>({
    raw: f =>
      asExprRaw({
        $indexOfArray: [array.raw(f).get(), item.raw(f).get()],
      }),
  })
type DiffArr<T> = Rec<'out' | 'except', Arr<T>>
export const slice = <T, D, C>(
  array: Expr<Arr<T>, D, C>,
  start: Expr<number, D, C>,
  end: Expr<number, D, C>,
) =>
  asExpr<Arr<T>, D, C>({
    raw: f =>
      asExprRaw({
        $slice: [array.raw(f).get(), start.raw(f).get(), end.raw(f).get()],
      }),
  })
export const except = <T, D, C>(a: Expr<Arr<T>, D, C>, b: Expr<Arr<T>, D, C>) => {
  type C1 = Replace<C, Reduce<T, DiffArr<T>>>
  type C2 = C1 & RORec<'indexInExcept', number>
  const value = ctx<DiffArr<T>>()('value')
  const out = value.of('out').expr()
  const except = value.of('except').expr()
  const curr = ctx<T>()('this').expr()
  const indexInExcept = ctx<number>()('indexInExcept').expr()
  return $let<Arr<T>, D, C, RORec<'res', DiffArr<T>>>(
    {
      res: [
        'res',
        $reduce<T, DiffArr<T>, D, C>(
          a,
          field({ out: ['out', array<T, D>()], except: ['except', b] }),
          $let<DiffArr<T>, D, C1, RORec<'indexInExcept', number>>(
            {
              indexInExcept: ['indexInExcept', indexOfArray<T, D, C1>(except, curr)],
            },
            ite<DiffArr<T>, D, C2>(
              gte(indexInExcept, val(0)),
              field({
                out: ['out', out],
                except: [
                  'except',
                  concatArray<T, D, C2>(
                    ite<Arr<T>, D, C2>(
                      eq(indexInExcept)(val(0)),
                      array<T, D>(),
                      slice<T, D, C2>(except, val(0), indexInExcept),
                    ),
                    slice<T, D, C2>(except, add(indexInExcept, val(1)), size(except)),
                  ),
                ],
              }),
              field({
                out: ['out', concatArray<T, D, Reduce<T, DiffArr<T>>>(out, array(curr))],
                except: ['except', except],
              }),
            ),
          ),
        ),
      ],
    },
    ctx<DiffArr<T>>()('res').of('out').expr(),
  )
}

// exclusif
export const range = <D, C>(
  start: Expr<number, D, C>,
  end: Expr<number, D, C>,
  step?: Expr<number, D, C>,
) =>
  asExpr<Arr<number>, D, C>({
    raw: f =>
      asExprRaw({ $range: [start.raw(f).get(), end.raw(f).get(), step?.raw(f).get() ?? 1] }),
  })

export const $map0 = <K extends string, T, R, D, C>({
  as,
  expr,
  input,
}: {
  input: Expr<Arr<T>, D, C>
  as: K
  expr: Expr<R, D, RORec<K, T> & C>
}) =>
  asExpr<Arr<R>, D, C>({
    raw: f =>
      asExprRaw({
        $map: {
          input: input.raw(f).get(),
          as,
          in: expr.raw(f).get(),
        },
      }),
  })
export const $map1 = <T, R, D, C>(
  ex: Expr<Arr<T>, D, C>,
  map: (i: Field<unknown, T, RORec<'item', T>>) => Expr<R, D, RORec<'item', T> & C>,
) => $map0({ input: ex, as: 'item', expr: map(ctx<T>()('item')) })
export const $map = <T, R, D, C = unknown>(
  ex: Expr<Arr<T>, D, C>,
  map: (i: Expr<T, D, RORec<'item', T>>) => Expr<R, D, RORec<'item', T> & C>,
) => $map1(ex, i => map(i.expr()))
