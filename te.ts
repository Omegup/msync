import type { Arr, Collection, O, Rec } from './types/extern'
import type { Model } from './lib/types/stream'
import type { Part } from './lib/types/accumulator'
import type { Expr } from './lib/types/expr'
import {
  $groupChain,
  $sum,
  $dictUnique,
  $dictOn,
  $countDictChain,
  $keys,
  $getField,
  root,
  field,
  map1,
  val,
  ite,
  staging,
  mergeId,
  mergeGroup,
  notNull,
} from './index'

type Doc = O<{
  _id: string
  grp: string
  k1: string
  k2: string
  amount: number
}>
type Kv<K extends string, V> = Rec<'k', K> & Rec<'v', V>
type DictOf<K extends string, T> = O<{ readonly [P in K]?: T }>

type Id3 = Rec<'g', string> & Rec<'k1', string> & Rec<'k2', string>
type Id2 = Rec<'g', string> & Rec<'k1', string>
type Spend0 = Rec<'spend', number>
type Spend1 = Rec<'spend', DictOf<string, number>>
type Spend1G = Rec<'spend', Arr<Kv<string, number>>>
type Spend1Val = Rec<'spend', Kv<string, number>>
type Spend2 = Rec<'spend', DictOf<string, DictOf<string, number>>>
type Spend2G = Rec<'spend', Arr<Kv<string, DictOf<string, number>>>>
type Spend2Val = Rec<'spend', Kv<string, DictOf<string, number>>>

type MixedV = Rec<'spend', number> & Rec<'byK1', DictOf<string, number>>
type MixedG = Rec<'spend', number> & Rec<'byK1', Arr<Kv<string, number>>>
type MixedVal = Rec<'spend', number> & Rec<'byK1', Kv<string, number>>

/** Nested `$dict` target: spend by grp → k1 → k2. */
type NestedSpendStats = O<{
  _id: string
  _grp: string
  spend?: DictOf<string, DictOf<string, number>>
}> &
  Model

/** Target for `$dictOn`+$sum: insert-by-`_grp`. */
type GrpStats = O<{
  _id: string
  _grp: string
  spend?: number
  byK1?: DictOf<string, number>
  _k1Keys?: Arr<string>
}> &
  Model

/** Target for `$countDict`: fold into existing `_id`. */
type DocWithCounts = O<{
  _id: string
  byK1?: DictOf<string, number>
  _k1Keys?: Arr<string>
}> &
  Model

type CountView = O<{ _id: string; k1: string }>
type DictOnView = O<{ _id: string; grp: string; k1: string; amount: number }>

const part = root<Part<DictOnView>>()
const deltaCount = ite(
  part.of('deleted').expr(),
  val(0),
  ite(part.of('old').expr(), val(-1), val(1)),
)

/**
 * `$dictUnique` — sum at finest key, then nest maps; rehydrate witnesses uniqueness.
 * Full stream → `mergeGroup`.
 */
export const makeNestedSpendByGrpStream = (
  docs: Collection<Doc & Model>,
  stats: Collection<NestedSpendStats>,
) =>
  staging<Doc & Model, '_id' | 'grp' | 'k1' | 'k2' | 'amount'>(
    {
      collection: docs,
      projection: {
        grp: ['grp', 1],
        k1: ['k1', 1],
        k2: ['k2', 1],
        amount: ['amount', 1],
      },
      match: notNull(root<Doc>().of('grp').expr()),
    },
    'nested-spend-by-grp',
  )
    .get()
    .out(
      $groupChain<Doc, Id3, Spend0>(
        field({
          g: ['g', root<Doc>().of('grp').expr()],
          k1: ['k1', root<Doc>().of('k1').expr()],
          k2: ['k2', root<Doc>().of('k2').expr()],
        }),
        map1('spend', $sum(root<Doc>().of('amount').expr())),
      )
        .group<Id2, Spend1, Spend1G, Spend1Val>(
          id =>
            field({
              g: ['g', id.of('g').expr()],
              k1: ['k1', id.of('k1').expr()],
            }),
          (prev, id) =>
            map1(
              'spend',
              $dictUnique(
                id.of('k2').expr(),
                prev['spend'],
                <D, C>(newId: Expr<Id2, D, C>, k: Expr<string, D>) =>
                  field<Id3, D, C>({
                    g: ['g', $getField(newId, 'g')],
                    k1: ['k1', $getField(newId, 'k1')],
                    k2: ['k2', k],
                  }),
              ),
            ),
        )
        .group<string, Spend2, Spend2G, Spend2Val>(
          id => id.of('g').expr(),
          (prev, id) =>
            map1(
              'spend',
              $dictUnique(
                id.of('k1').expr(),
                prev['spend'],
                <D, C>(newId: Expr<string, D, C>, k: Expr<string, D>) =>
                  field<Id2, D, C>({
                    g: ['g', newId],
                    k1: ['k1', k],
                  }),
              ),
            ),
        )
        .then(mergeGroup<string, Spend2, {}, NestedSpendStats>(stats, {})),
    )

/**
 * `$dictOn` + `$sum` share one first group (`grp`).
 * Full stream → `mergeGroup` (insert when missing).
 */
export const makeSpendWithKeyCountsStream = (
  docs: Collection<Doc & Model>,
  stats: Collection<GrpStats>,
) =>
  staging<Doc & Model, '_id' | 'grp' | 'k1' | 'amount'>(
    {
      collection: docs,
      projection: {
        grp: ['grp', 1],
        k1: ['k1', 1],
        amount: ['amount', 1],
      },
      match: notNull(root<DictOnView>().of('grp').expr()),
    },
    'spend-with-k1-counts',
  )
    .get()
    .out(
      $groupChain<DictOnView, string, MixedV, MixedG, MixedVal>(
        root<DictOnView>().of('grp').expr(),
        {
          spend: ['spend', $sum(root<DictOnView>().of('amount').expr())],
          byK1: ['byK1', $dictOn(part.of('v').of('k1').expr(), deltaCount)],
        },
      ).then(
        mergeGroup<string, MixedV, { _k1Keys: Arr<string> }, GrpStats>(stats, {
          _k1Keys: [
            '_k1Keys',
            $keys(root<O<{ byK1: DictOf<string, number> }>>().of('byK1').expr()),
          ],
        }),
      ),
    )

/**
 * `$countDict` — own `{_id,k}` → map chain; cannot share that first key with `$sum`.
 * Full stream → `mergeId` onto the document whose `_id` is the group key.
 */
export const makeCountDictStream = (
  docs: Collection<Doc & Model>,
  targets: Collection<DocWithCounts>,
) =>
  staging<Doc & Model, '_id' | 'k1'>(
    {
      collection: docs,
      projection: {
        k1: ['k1', 1],
      },
      match: notNull(root<CountView>().of('k1').expr()),
    },
    'count-dict-by-k1',
  )
    .get()
    .out(
      $countDictChain('byK1', root<CountView>().of('k1').expr())
        .chain(root<CountView>().of('_id').expr())
        .then(
          mergeId<
            string,
            Rec<'byK1', DictOf<string, number>>,
            { _k1Keys: Arr<string> },
            DocWithCounts
          >(targets, {
            _k1Keys: [
              '_k1Keys',
              $keys(root<O<{ byK1: DictOf<string, number> }>>().of('byK1').expr()),
            ],
          }),
        ),
    )
