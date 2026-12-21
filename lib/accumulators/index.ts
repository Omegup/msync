import type { App, Arr, AsLiteral, HKT, N, O, PRRec, RawObj, Rec, RORec, Replace, notArr } from '../../types'
import { add, subtract } from '../expression/arith'
import {
  $emptyRecord,
  $recordFromArray,
  $recordToArray,
  $reduce,
  type Reduce,
  first,
  array,
  concatArray,
  except,
  filter,
  filterDefined,
  mergeObjects,
  size,
} from '../expression/array'
import { field } from '../expression/object'
import { asExpr, asExprRaw } from '../expression/expr-base'
import { $ifNull, eq, ite, ne, not, sub } from '../expression/logic'
import { $map, $map1 } from '../expression/array'
import { $getField, nil, val, type AddO } from '../expression/val'
import { $let } from '../expression/logic'
import { ctx, root, type Field } from '../field'
import { $group_, $replaceWith_, $unwind_ } from '../aggregate/mongo-stages'
import { asGroupChain, type GroupChain } from '../aggregate/group/chain'
import { toParts } from '../aggregate/group/utils/sub-group'
import { link } from '../aggregate/prefix'
import { map1 } from '../utils/json'
import type { MapK } from '../utils/map-object'
import type {
  Accumulator,
  AccumulatorRaw,
  BoundExpr,
  BoundOp,
  Delta,
  DeltaAccumulator,
  DeltaAccumulatorX,
  DeltaAccumulatorXHKT,
  Expr,
  GVal,
  GroupOp,
  MergeOp,
  Part,
  RawStages,
} from '../types'

type Count<K extends string> = O<PRRec<K, number>>
type Kv<K extends string, V> = Rec<'k', K> & Rec<'v', V>
type CountPair<K extends string = string> = Kv<K, number>
type PushItem<V> = Rec<'k', string> & Rec<'v', AddO<V>> & Rec<'old', boolean>
type Sides<V> = Rec<'0', Arr<AddO<V>>> & Rec<'1', Arr<AddO<V>>>
type Dict<V> = O<PRRec<string, Sides<V>>>
const asAccumulator = <T, V, C = unknown>(x: RawObj) => x as AccumulatorRaw<T, V, C>

const $sum_ = <D extends O>(expr: Expr<number | N, D>): Accumulator<D, number> => ({
  raw: f => asAccumulator({ $sum: expr.raw(f).get() }),
})
/**
 * Unpacked `DeltaAccumulatorX` (chain API, exposes `G` / `Val`) that is also the packed
 * `DeltaAccumulator` (legacy API, `G` / `Val` hidden): one value, both APIs.
 */
export type DeltaAcc<Doc, T, G, Val> = DeltaAccumulatorX<Doc, T, G, Val> & DeltaAccumulator<Doc, T>

const delta = <Doc, T, G, Val>(x: DeltaAccumulatorX<Doc, T, G, Val>): DeltaAcc<Doc, T, G, Val> =>
  Object.assign(
    <R>(consume: <X extends GVal>(x: App<DeltaAccumulatorXHKT<Doc, T>, X>) => R) =>
      consume<{ readonly g: G; readonly val: Val }>(x),
    x,
  )

const sumOp = (): GroupOp<number, number, number> => ({
  group: <Doc extends O>(expr: Expr<number, Doc>) => $sum_<Doc>(expr),
  map: <DD, CC = unknown>(grouped: Expr<number, DD, CC>) => grouped,
  merge: (x, y) => add($ifNull(x, val(0)), y),
  empty: v => eq(v)(val(0)),
})

/** Delta `$sum`: value-level sum plus part contribution (`old` / `deleted`). */
export const $sum = <D extends O>(
  expr: Expr<number | N, D>,
): DeltaAcc<D, number, number, number> => {
  const value: Expr<number, Part<D>> = $ifNull(
    ite(
      root<Part<D>>().of('deleted').expr(),
      val(0),
      ite(
        root<Part<D>>().of('old').expr(),
        subtract(val(0), $ifNull(sub(expr, root<Part<D>>().of('v')), val(0))),
        sub(expr, root<Part<D>>().of('v')),
      ),
    ),
    val(0),
  )
  return delta<D, number, number, number>({
    ...sumOp(),
    value,
  })
}

/** Record keyed by K storing T (Count is the number special case). */
type DictOf<K extends string, T> = O<PRRec<K, T>>



const readField = <K extends string, V, D, C>(
  input: Expr<DictOf<K, V>, D, C>,
  key: Expr<string, D, C>,
): Expr<V | null, D, C> => {
  type E = Kv<K, V>
  type C1 = C & RORec<'fk', string>
  return $let<V | null, D, C, RORec<'fk', string>>(
    { fk: ['fk', key] },
    $let<V | null, D, C1, RORec<'hit', E | null>>(
      {
        hit: [
          'hit',
          first(
            filter({
              expr: $recordToArray<K, V, D, C1>(input),
              as: 'e',
              cond: asExpr<boolean, D, C1 & RORec<'e', E>>({
                raw: f =>
                  asExprRaw({
                    $eq: [
                      ctx<E>()('e').of('k').expr().raw(f).get(),
                      ctx<string>()('fk').expr().raw(f).get(),
                    ],
                  }),
              }),
            }),
          ),
        ],
      },
      ctx<E | null>()('hit').of<E, 'v', null, 3>('v').expr(),
    ),
  )
}

const putField = <K extends string, V, D, C>(
  key: Expr<string, D, C>,
  input: Expr<DictOf<K, V>, D, C>,
  value: Expr<V, D, C>,
): Expr<DictOf<K, V>, D, C> => {
  const entries: Expr<Arr<Kv<string, V>>, D, C> = array(
    field<Kv<string, V>, D, C>({ k: ['k', key], v: ['v', value] }),
  )
  return mergeObjects<DictOf<K, V>, DictOf<string, V>, D, C>(
    input,
    $recordFromArray<string, V, D, C>(concatArray(entries)),
  )
}

const dropField = <K extends string, V, D, C>(
  key: Expr<string, D, C>,
  input: Expr<DictOf<K, V>, D, C>,
): Expr<DictOf<K, V>, D, C> => {
  type E = Kv<K, V>
  type C1 = C & RORec<'fk', string>
  return $let<DictOf<K, V>, D, C, RORec<'fk', string>>(
    { fk: ['fk', key] },
    $recordFromArray<K, V, D, C1>(
      filter({
        expr: $recordToArray<K, V, D, C1>(input),
        as: 'e',
        cond: asExpr<boolean, D, C1 & RORec<'e', E>>({
          raw: f =>
            asExprRaw({
              $ne: [ctx<E>()('e').of('k').expr().raw(f).get(), ctx<string>()('fk').expr().raw(f).get()],
            }),
        }),
      }),
    ),
  )
}

const foldDict = <K extends string, T, D, C>(
  pairs: Expr<Arr<Kv<K, T>>, D, C>,
  init: Expr<DictOf<K, T> | N, D, C>,
  valueOp: MergeOp<T>,
): Expr<DictOf<K, T>, D, C> => {
  type M = DictOf<K, T>
  type Pair = Kv<K, T>
  type C1 = Replace<C, Reduce<Pair, M>>
  type C2 = C1 & RORec<'m', T>
  const acc = ctx<M>()('value').expr()
  const k = ctx<Pair>()('this').of('k').expr()
  const m = ctx<T>()('m').expr()
  return $reduce<Pair, M, D, C>(
    pairs,
    $ifNull(init, $emptyRecord<K, T, D, C>()),
    $let<M, D, C1, RORec<'m', T>>(
      {
        m: [
          'm',
          valueOp.merge<D, C1>($getField<M, K, D, C1>(acc, k), ctx<Pair>()('this').of('v').expr()),
        ],
      },
      ite<M, D, C2>(
        valueOp.empty(m),
        dropField<K, T, D, C2>(k, acc),
        putField<K, T, D, C2>(k, acc, m),
      ),
    ),
  )
}

const deleted = <D extends O>() => root<Part<D>>().of('deleted').expr()
const isOld = <D extends O>() => root<Part<D>>().of('old').expr()
const partV = <D extends O>() => root<Part<D>>().of('v')
const signed = <D extends O, C>() => ite<number, Part<D>, C>(isOld<D>(), val(-1), val(1))

const $pushAcc = <D extends O, T>(expr: Expr<T, D>): Accumulator<D, Arr<T>> => ({
  raw: f => asAccumulator({ $push: expr.raw(f).get() }),
})

type KeyId<Grp, K extends string> = Rec<'g', Grp> & Rec<'k', K>
type SumRow<Grp, K extends string> = Rec<'_id', KeyId<Grp, K>> & Rec<'n', number>
type PairRow<K extends string> = Kv<K, number>
type Pushed<Grp, K extends string> = Rec<'_id', Grp> & Rec<'rows', Arr<PairRow<K>>>

/**
 * Count keys: a null key is counted under the key `'null'`, as the legacy `$countDict` did, so a
 * null never reaches `$arrayToObject` (which rejects it). The key type stays `K`.
 */
const keyOrNull = <K extends string, D, C>(k: Expr<K, D, C>): Expr<K, D, C> =>
  asExpr<K, D, C>({ raw: f => asExprRaw({ $ifNull: [k.raw(f).get(), 'null'] }) })

const pairsToCount = <K extends string, D, C>(
  rows: Expr<Arr<PairRow<K>>, D, C>,
): Expr<Count<K>, D, C> =>
  $recordFromArray<K, number, D, C>(
    filter({
      expr: rows,
      as: 'p',
      cond: ne(ctx<PairRow<K>>()('p').of('v').expr())(val(0)),
    }),
  )

interface ConstGroupOpHKT<Val, T, G> extends HKT<string> {
  readonly out: GroupOp<Val, T, G>
}

const ops1 = <F extends string, Val, T, G>(
  k: AsLiteral<F>,
  op: GroupOp<Val, T, G>,
): MapK<F, ConstGroupOpHKT<Val, T, G>> => map1(k, op)

/** Dict GroupOp: push `{k,v}` pairs; fold/merge with the value op's merge/empty (any stored T). */
const dictOp = <K extends string, VIn, T, G = T>(
  valueOp: GroupOp<VIn, T, G>,
): GroupOp<Kv<K, T>, DictOf<K, T>, Arr<Kv<K, T>>> => ({
  group: <Doc extends O>(expr: Expr<Kv<K, T>, Doc>) => $pushAcc(expr),
  map: <DD, CC = unknown>(grouped: Expr<Arr<Kv<K, T>>, DD, CC>) =>
    foldDict<K, T, DD, CC>(grouped, $emptyRecord<K, T, DD, CC>(), valueOp),
  merge: <D, CC>(a: Expr<DictOf<K, T> | N, D, CC>, b: Expr<DictOf<K, T>, D, CC>) =>
    foldDict($recordToArray($ifNull(b, $emptyRecord<K, T, D, CC>())), a, valueOp),
  empty: v => eq(v)($emptyRecord()),
})

/** Bind a previous bag entry: reuse its group/map/merge on that same stored field. */
export const $same = <
  K extends string,
  Val,
  T extends Val,
  G = T,
  NGrp extends notArr = notArr,
  OldGrp extends notArr = notArr,
  In extends Rec<K, Val> & O = Rec<K, Val> & O,
>(
  keyed: readonly [K, BoundExpr<Val, T, G, In>],
): BoundOp<In, T, G, Val, NGrp, OldGrp> => {
  const [, op] = keyed
  return {
    ...op,
    value: op.expr,
    rehydrate: (_newId, oldId) => oldId,
  }
}

/**
 * Dict over a previous bag entry: push `{k,v}` pairs, fold/merge with that op's merge.
 * `T` is the value op's stored type — so `$dict(k1, dictField)` nests.
 */
export const $dict = <
  K extends string,
  VK extends string,
  VIn,
  T,
  G = T,
  NGrp extends notArr = notArr,
  OldGrp extends notArr = notArr,
  In extends Rec<VK, T> & O = Rec<VK, T> & O,
>(
  key: Expr<K, In>,
  value: readonly [VK, BoundExpr<VIn, T, G, In>],
): BoundOp<In, DictOf<K, T>, Arr<Kv<K, T>>, Kv<K, T>, NGrp, OldGrp> => {
  const [, valueOp] = value
  const op = dictOp<K, VIn, T, G>(valueOp)
  const pair = field<Kv<K, T>, In>({
    k: ['k', key],
    v: ['v', valueOp.expr],
  })
  return {
    ...op,
    value: pair,
    rehydrate: (_newId, oldId) => oldId,
  }
}

/**
 * Like `$dict`, but requires a typed witness that old group id = f(newId, key).
 * That uniqueness lets `map` use `$arrayToObject` instead of `foldDict` (merge still folds).
 */
const dictOpUnique = <K extends string, VIn, T, G = T>(
  valueOp: GroupOp<VIn, T, G>,
): GroupOp<Kv<K, T>, DictOf<K, T>, Arr<Kv<K, T>>> => ({
  group: <Doc extends O>(expr: Expr<Kv<K, T>, Doc>) => $pushAcc(expr),
  map: <DD, CC = unknown>(grouped: Expr<Arr<Kv<K, T>>, DD, CC>) =>
    $recordFromArray<K, T, DD, CC>(
      filter({
        expr: grouped,
        as: 'p',
        cond: not(valueOp.empty(ctx<Kv<K, T>>()('p').of('v').expr())),
      }),
    ),
  merge: <D, CC>(a: Expr<DictOf<K, T> | N, D, CC>, b: Expr<DictOf<K, T>, D, CC>) =>
    foldDict($recordToArray($ifNull(b, $emptyRecord<K, T, D, CC>())), a, valueOp),
  empty: v => eq(v)($emptyRecord()),
})

export const $dictUnique = <
  K extends string,
  VK extends string,
  VIn,
  T,
  G,
  NGrp extends notArr,
  OldGrp extends notArr,
  In,
>(
  key: Expr<K, In>,
  value: readonly [VK, BoundExpr<VIn, T, G, In>],
  rehydrate: <D, C = unknown>(newId: Expr<NGrp, D, C>, key: Expr<K, D>) => Expr<OldGrp, D, C>,
): BoundOp<In, DictOf<K, T>, Arr<Kv<K, T>>, Kv<K, T>, NGrp, OldGrp> => {
  const [, valueOp] = value
  const op = dictOpUnique<K, VIn, T, G>(valueOp)
  const pair = field<Kv<K, T>, In>({
    k: ['k', key],
    v: ['v', valueOp.expr],
  })
  return {
    ...op,
    value: pair,
    rehydrate: newId => rehydrate(newId, key),
  }
}

/** Bind `$dict` to key/value exprs (value op defaults to sum). */
export const $dictOn = <In extends O, K extends string = string>(
  key: Expr<K, In>,
  valExpr: Expr<number, In>,
): BoundOp<In, DictOf<K, number>, Arr<Kv<K, number>>, Kv<K, number>, notArr, notArr> => {
  const op = dictOp<K, number, number, number>(sumOp())
  const pair = field<Kv<K, number>, In>({
    k: ['k', key],
    v: ['v', valExpr],
  })
  return {
    ...op,
    value: pair,
    rehydrate: (_newId, oldId) => oldId,
  }
}

const foldKeys = <D extends O, Grp extends notArr, F extends string, K extends string>(
  fieldName: AsLiteral<F>,
  grouped: RawStages<unknown, Delta<D>, SumRow<Grp, K>>,
): GroupChain<D, Grp, Rec<F, Count<K>>, Rec<F, Arr<CountPair<K>>>, Rec<F, CountPair<K>>, F> => {
  type Doc = Pushed<Grp, K>
  type Out = Rec<'_id', Grp> & Rec<F, Count<K>>
  const rows = root<Doc>().of('rows').expr()
  return asGroupChain<D, Grp, Rec<F, Count<K>>, Rec<F, Arr<CountPair<K>>>, Rec<F, CountPair<K>>, F>(
    link<Delta<D>>()
      .with<unknown, SumRow<Grp, K>>(grouped)
      .with<unknown, Doc>(
        $group_<Rec<'rows', Arr<PairRow<K>>>>()(root<SumRow<Grp, K>>().of('_id').of('g').expr(), {
          rows: [
            'rows',
            $pushAcc(
              field<PairRow<K>, SumRow<Grp, K>>({
                k: ['k', root<SumRow<Grp, K>>().of('_id').of('k').expr()],
                v: ['v', root<SumRow<Grp, K>>().of('n').expr()],
              }),
            ),
          ],
        }),
      )
      .with<unknown, Out>(
        $replaceWith_<Doc, Out>(
          mergeObjects<Rec<'_id', Grp>, Rec<F, Count<K>>, Doc>(
            field<RORec<'_id', Grp>, Doc>({ _id: ['_id', root<Doc>().of('_id').expr()] }),
            field<RORec<F, Count<K>>, Doc>(map1(fieldName, pairsToCount<K, Doc, unknown>(rows))),
          ),
        ),
      ).stages,
    ops1(fieldName, dictOp<K, number, number, number>(sumOp())),
  )
}

export const $countDictChain = <D extends O, F extends string, K extends string = string>(
  fieldName: AsLiteral<F>,
  expr: Expr<K, D>,
) => ({
  chain<Grp extends notArr>(
    id: Expr<Grp, D>,
  ): GroupChain<D, Grp, Rec<F, Count<K>>, Rec<F, Arr<CountPair<K>>>, Rec<F, CountPair<K>>> {
    return foldKeys(
      fieldName,
      link<Delta<D>>()
        .with<unknown, Part<D>>(toParts<D>())
        .with<unknown, SumRow<Grp, K>>(
          $group_<Rec<'n', number>>()(
            field<KeyId<Grp, K>, Part<D>>({
              g: ['g', sub(id, partV<D>())],
              k: ['k', keyOrNull(sub(expr, partV<D>()))],
            }),
            {
              n: ['n', $sum_(ite(deleted<D>(), val(0), signed<D, unknown>()))],
            },
          ),
        ).stages,
    )
  },
})

export const $countDictArrayChain = <D extends O, F extends string, K extends string = string>(
  fieldName: AsLiteral<F>,
  expr: Expr<Arr<K>, D>,
) => ({
  chain<Grp extends notArr>(
    id: Expr<Grp, D>,
  ): GroupChain<D, Grp, Rec<F, Count<K>>, Rec<F, Arr<CountPair<K>>>, Rec<F, CountPair<K>>> {
    type Kept = Rec<'g', Grp> & Rec<'d', number>
    type Row = Kept & Rec<'ks', Arr<K>>
    type Flat = Kept & Rec<'ks', K>
    return foldKeys(
      fieldName,
      link<Delta<D>>()
        .with<unknown, Part<D>>(toParts<D>())
        .with<unknown, Row>(
          $replaceWith_(
            field<Row, Part<D>>({
              g: ['g', sub(id, partV<D>())],
              ks: ['ks', sub(expr, partV<D>())],
              d: ['d', ite(deleted<D>(), val(0), signed<D, unknown>())],
            }),
          ),
        )
        .with<unknown, Flat>($unwind_<Kept, 'ks', K>('ks'))
        .with<unknown, SumRow<Grp, K>>(
          $group_<Rec<'n', number>>()(
            field<KeyId<Grp, K>, Flat>({
              g: ['g', root<Flat>().of('g').expr()],
              k: ['k', keyOrNull(root<Flat>().of('ks').expr())],
            }),
            { n: ['n', $sum_(root<Flat>().of('d').expr())] },
          ),
        ).stages,
    )
  },
})


type CountHit<K extends string> = Rec<'k', K> & Rec<'d', number>
type CountKeys<K extends string> = Rec<'ks', Arr<K>> & Rec<'d', number>

const bumpCount = <K extends string, D, C>(
  acc: Expr<Count<K>, D, C>,
  k: Expr<K, D, C>,
  d: Expr<number, D, C>,
): Expr<Count<K>, D, C> => {
  type C1 = C & RORec<'n', number>
  const key = $ifNull<string, D, C>(k, val('null'))
  return $let<Count<K>, D, C, RORec<'n', number>>(
    {
      n: [
        'n',
        $ifNull(add($ifNull(readField<K, number, D, C>(acc, key), val(0)), d), val(0)),
      ],
    },
    ite<Count<K>, D, C1>(
      eq(ctx<number>()('n').expr())(val(0)),
      dropField<K, number, D, C1>(key, acc),
      putField<K, number, D, C1>(key, acc, ctx<number>()('n').expr()),
    ),
  )
}

const foldCountHits = <K extends string, D, C>(
  hits: Expr<Arr<CountHit<K>>, D, C>,
  init: Expr<Count<K> | N, D, C>,
): Expr<Count<K>, D, C> => {
  type H = CountHit<K>
  type C1 = Replace<C, Reduce<H, Count<K>>>
  const item = ctx<H>()('this')
  return $reduce<H, Count<K>, D, C>(
    hits,
    $ifNull(init, $emptyRecord<K, number, D, C>()),
    bumpCount<K, D, C1>(ctx<Count<K>>()('value').expr(), item.of('k').expr(), item.of('d').expr()),
  )
}

const foldCountKeys = <K extends string, D, C>(
  rows: Expr<Arr<CountKeys<K>>, D, C>,
  init: Expr<Count<K> | N, D, C>,
): Expr<Count<K>, D, C> => {
  type R = CountKeys<K>
  type C1 = Replace<C, Reduce<R, Count<K>>>
  type CInner = C1 & RORec<'d', number>
  type C2 = Replace<CInner, Reduce<K, Count<K>>>
  const row = ctx<R>()('this')
  return $reduce<R, Count<K>, D, C>(
    rows,
    $ifNull(init, $emptyRecord<K, number, D, C>()),
    $let<Count<K>, D, C1, RORec<'d', number>>(
      { d: ['d', row.of('d').expr()] },
      $reduce<K, Count<K>, D, C1 & RORec<'d', number>>(
        row.of('ks').expr(),
        ctx<Count<K>>()('value').expr(),
        bumpCount<K, D, C2>(
          ctx<Count<K>>()('value').expr(),
          ctx<K>()('this').expr(),
          ctx<number>()('d').expr(),
        ),
      ),
    ),
  )
}

const mergeCounts = <K extends string, D, C>(
  a: Expr<Count<K> | N, D, C>,
  b: Expr<Count<K>, D, C>,
): Expr<Count<K>, D, C> =>
  foldCountHits(
    $map1<Kv<K, number>, CountHit<K>, D, C>($recordToArray<K, number, D, C>(b), e =>
      field<CountHit<K>, D, RORec<'item', Kv<K, number>> & C>({
        k: ['k', e.of('k').expr()],
        d: ['d', e.of('v').expr()],
      }),
    ),
    a,
  )

const countDelta = <D extends O>() =>
  ite<number, Part<D>, unknown>(deleted<D>(), val(0), signed<D, unknown>())

/**
 * Old `$countDict(expr)` shape: one `$group` over parts, push key deltas, reduce to a count map.
 *
 * @deprecated Kept only for backward compatibility. Use
 * `$countDictChain(fieldName, expr).chain(id)` instead: it is a two-group chain (first by
 * `{ group, key }` with a ±1 `$sum`, then by `group` into the map), so the database counts per
 * key and never accumulates an array of every key delta per group.
 */
export const $countDict = <D extends O, K extends string = string>(
  expr: Expr<K, D>,
): DeltaAcc<D, Count<K>, Arr<CountHit<K> | N>, CountHit<K> | N> => {
  const hit = field<CountHit<K>, Part<D>>({
    k: ['k', sub(expr, partV<D>())],
    d: ['d', countDelta<D>()],
  })
  return delta<D, Count<K>, Arr<CountHit<K> | N>, CountHit<K> | N>({
    ...dictOp<K, number, number, number>(sumOp()),
    group: <Doc extends O>(e: Expr<CountHit<K> | N, Doc>) => $pushAcc(e),
    map: <DD, CC = unknown>(grouped: Expr<Arr<CountHit<K> | N>, DD, CC>) =>
      foldCountHits(filterDefined(grouped), $emptyRecord<K, number, DD, CC>()),
    merge: (a, b) => mergeCounts(a, b),
    empty: v => eq(v)($emptyRecord()),
    value: ite<CountHit<K> | N, Part<D>>(deleted<D>(), nil, hit),
  })
}

/**
 * Old `$countDictArray(expr)` shape: push key-array deltas, reduce each key into the count map.
 *
 * @deprecated Kept only for backward compatibility. Use
 * `$countDictArrayChain(fieldName, expr).chain(id)` instead: it unwinds each key into its own row
 * and runs the same two-group chain (by `{ group, key }`, then by `group`), so the database counts
 * per key and never accumulates an array of every key-array delta per group.
 */
export const $countDictArray = <D extends O, K extends string = string>(
  expr: Expr<Arr<K>, D>,
): DeltaAcc<D, Count<K>, Arr<CountKeys<K> | N>, CountKeys<K> | N> => {
  const hit = field<CountKeys<K>, Part<D>>({
    ks: ['ks', sub(expr, partV<D>())],
    d: ['d', countDelta<D>()],
  })
  return delta<D, Count<K>, Arr<CountKeys<K> | N>, CountKeys<K> | N>({
    ...dictOp<K, number, number, number>(sumOp()),
    group: <Doc extends O>(e: Expr<CountKeys<K> | N, Doc>) => $pushAcc(e),
    map: <DD, CC = unknown>(grouped: Expr<Arr<CountKeys<K> | N>, DD, CC>) =>
      foldCountKeys(filterDefined(grouped), $emptyRecord<K, number, DD, CC>()),
    merge: (a, b) => mergeCounts(a, b),
    empty: v => eq(v)($emptyRecord()),
    value: ite<CountKeys<K> | N, Part<D>>(deleted<D>(), nil, hit),
  })
}

const emptySides = <V, D, C>() =>
  field<Sides<V>, D, C>({
    '0': ['0', array<AddO<V>, D, C>()],
    '1': ['1', array<AddO<V>, D, C>()],
  })

const applyPushDelta = <V, D, C>(
  acc: Field<D, Dict<V>, C>,
  item: Field<D, PushItem<V>, C>,
) => {
  type Sv = Sides<V>
  type Av = Arr<AddO<V>>
  type C1 = C & RORec<'sides', Sv>
  type C2 = C1 & RORec<'rm' | 'add', Av>
  type C3 = C2 & RORec<'rm2', Av>
  type C4 = C3 & RORec<'add2', Av>
  const k = item.of('k').expr()
  const itemV = item.of('v').expr()
  const oldFlag = item.of('old').expr()
  const sides = ctx<Sv>()('sides')
  const rm = ctx<Av>()('rm').expr()
  const addR = ctx<Av>()('add').expr()
  const rm2 = ctx<Av>()('rm2').expr()
  const add2 = ctx<Av>()('add2').expr()
  return $let<Dict<V>, D, C, RORec<'sides', Sv>>(
    {
      sides: ['sides', $ifNull($getField<Dict<V>, string, D, C>(acc.expr(), k), emptySides<V, D, C>())],
    },
    $let<Dict<V>, D, C1, RORec<'rm' | 'add', Av>>(
      {
        rm: ['rm', ite<Av, D, C1>(oldFlag, sides.of('0').expr(), sides.of('1').expr())],
        add: ['add', ite<Av, D, C1>(oldFlag, sides.of('1').expr(), sides.of('0').expr())],
      },
      $let<Dict<V>, D, C2, RORec<'rm2', Av>>(
        {
          rm2: ['rm2', except<AddO<V>, D, C2>(rm, array(itemV))],
        },
        $let<Dict<V>, D, C3, RORec<'add2', Av>>(
          {
            add2: [
              'add2',
              ite<Av, D, C3>(
                eq<number, D, C3>(size<AddO<V>, D, C3>(rm2))(size<AddO<V>, D, C3>(rm)),
                concatArray<AddO<V>, D, C3>(addR, array(itemV)),
                addR,
              ),
            ],
          },
          putField<string, Sv, D, C4>(
            k,
            acc.expr(),
            field<Sv, D, C4>({
              '0': ['0', ite<Av, D, C4>(oldFlag, rm2, add2)],
              '1': ['1', ite<Av, D, C4>(oldFlag, add2, rm2)],
            }),
          ),
        ),
      ),
    ),
  )
}

const foldPush = <V, D, C>(
  items: Expr<Arr<PushItem<V>>, D, C>,
  init: Expr<Dict<V> | N, D, C>,
): Expr<Dict<V>, D, C> => {
  type Item = PushItem<V>
  type M = Dict<V>
  type C1 = Replace<C, Reduce<Item, M>>
  return $reduce<Item, M, D, C>(
    items,
    $ifNull(init, $emptyRecord<string, Sides<V>, D, C>()),
    applyPushDelta<V, D, C1>(ctx<M>()('value'), ctx<Item>()('this')),
  )
}

const pushItemsFromDict = <V, D, C>(dict: Expr<Dict<V>, D, C>) => {
  type Item = PushItem<V>
  type Sv = Sides<V>
  type Entry = Kv<string, Sv>
  type C1 = Replace<C, Reduce<Entry, Arr<Item>>>
  type C2 = C1 & RORec<'k', string> & RORec<'sides', Sv>
  type C3 = C2 & RORec<'item', AddO<V>>
  const entry = ctx<Entry>()('this')
  return $reduce<Entry, Arr<Item>, D, C>(
    $recordToArray<string, Sv, D, C>(dict),
    array<Item, D, C>(),
    $let<Arr<Item>, D, C1, RORec<'k', string> & RORec<'sides', Sv>>(
      {
        k: ['k', entry.of('k').expr()],
        sides: ['sides', $ifNull(entry.of('v').expr(), emptySides<V, D, C1>())],
      },
      concatArray<Item, D, C2>(
        ctx<Arr<Item>>()('value').expr(),
        $map<AddO<V>, Item, D, C2>(ctx<Sv>()('sides').of('0').expr(), x =>
          field<Item, D, C3>({
            k: ['k', ctx<string>()('k').expr()],
            v: ['v', x],
            old: ['old', val(false)],
          }),
        ),
        $map<AddO<V>, Item, D, C2>(ctx<Sv>()('sides').of('1').expr(), x =>
          field<Item, D, C3>({
            k: ['k', ctx<string>()('k').expr()],
            v: ['v', x],
            old: ['old', val(true)],
          }),
        ),
      ),
    ),
  )
}

export const $pushDict = <D extends O, V>(
  key: Expr<string, D>,
  value: Expr<AddO<V>, D>,
): DeltaAcc<D, Dict<V>, Arr<PushItem<V> | N>, PushItem<V> | N> => {
  const item = field<PushItem<V>, Part<D>>({
    k: ['k', sub(key, partV<D>())],
    v: ['v', sub(value, partV<D>())],
    old: ['old', isOld<D>()],
  })
  const valueExpr: Expr<PushItem<V> | N, Part<D>> = ite<PushItem<V> | N, Part<D>>(
    deleted<D>(),
    nil,
    item,
  )
  const map = <DD, CC = unknown>(grouped: Expr<Arr<PushItem<V> | N>, DD, CC>) =>
    foldPush(filterDefined(grouped), $emptyRecord<string, Sides<V>>())
  return delta<D, Dict<V>, Arr<PushItem<V> | N>, PushItem<V> | N>({
    value: valueExpr,
    group: <Doc extends O>(expr: Expr<PushItem<V> | N, Doc>) => $pushAcc(expr),
    map,
    merge: (a, b) => foldPush(pushItemsFromDict($ifNull(b, $emptyRecord<string, Sides<V>>())), a),
    empty: v => eq(v)($emptyRecord()),
  })
}

export const $keys = <D extends O, K extends string = string, C = unknown>(
  expr: Expr<Count<K>, D, C>,
): Expr<Arr<K>, D, C> =>
  $map1<Kv<K, number>, K, D, C>($recordToArray<K, number, D, C>(expr), e => e.of('k').expr())

export const $entries = <D extends O, V, C = unknown>(
  expr: Expr<Dict<V>, D, C>,
): Expr<Arr<Rec<'k', string> & Rec<'v', AddO<V>>>, D, C> => {
  type Entry = Rec<'k', string> & Rec<'v', AddO<V>>
  type Sv = Sides<V>
  type KvSides = Kv<string, Sv>
  type C1 = Replace<C, Reduce<KvSides, Arr<Entry>>>
  type C2 = C1 & RORec<'k', string>
  type C3 = C2 & RORec<'item', AddO<V>>
  const row = ctx<KvSides>()('this')
  return $reduce<KvSides, Arr<Entry>, D, C>(
    $recordToArray<string, Sv, D, C>(expr),
    array<Entry, D, C>(),
    $let<Arr<Entry>, D, C1, RORec<'k', string>>(
      {
        k: ['k', row.of('k').expr()],
      },
      concatArray<Entry, D, C2>(
        ctx<Arr<Entry>>()('value').expr(),
        $map<AddO<V>, Entry, D, C2>(
          $ifNull(
            $getField($ifNull(row.of('v').expr(), emptySides<V, D, C2>()), '0'),
            array<AddO<V>, D, C2>(),
          ),
          x =>
            field<Entry, D, C3>({
              k: ['k', ctx<string>()('k').expr()],
              v: ['v', x],
            }),
        ),
      ),
    ),
  )
}
