import type { Arr, ID, IdHKT, O, RORec, Rec, RecHKT } from '../../../../types'
import { array, filterDefined, mergeObjects } from '../../../expression/array'
import { field, type ExprsExact } from '../../../expression/object'
import { eqTyped, ite, sub } from '../../../expression/logic'
import { nil, val } from '../../../expression/val'
import { root } from '../../../field'
import type { After, Deleted, DeletedFlags, Delta, Expr, Part as AccPart, RawStages, GroupOps, GroupOpHKT, DeltaAccumulator } from '../../../types'
import type {
  Accumulator,
  DeltaAccumulatorsX,
  DeltaAccumulatorsXHKT,
  DeltaAccumulatorXHKT,
  GVal,
  FieldMerge,
  Merges,
} from '../../../types/accumulator'
import type { HKT, I, StrKey } from '../../../../types'
import { mapExact0, mapExact1, mapExactToObject1, mergeExists, type MapK, type MapKFHKT, type MapO } from '../../../utils/map-object'
import { $group_, $replaceWith_, $unwind_ } from '../../mongo-stages'
import { link } from '../../prefix'

export const toParts = <T extends O>(): RawStages<unknown, Delta<T>, AccPart<T>> => {
  type Extra = ID & Deleted
  type Part = AccPart<T>
  type AfterKeep = Rec<'after', T> & Extra
  type BeforeKeep = Rec<'before', T> & Extra

  const part = filterDefined<Part, Delta<T>>(
    array<Part | null, Delta<T>>(
      ite<Part | null, null, T, RecHKT<'after', unknown, Extra>>(
        eqTyped<null, T, RecHKT<'after', unknown, Extra>>(root<After<T>>().of('after').expr(), nil),
        nil,
        field<Part, AfterKeep>({
          v: ['v', root<AfterKeep>().of('after').expr()],
          old: ['old', val(false)],
          deleted: [
            'deleted',
            root<AfterKeep>()
              .of<Deleted, 'deleted', null>('deleted')
              .of<DeletedFlags, 'after', null>('after')
              .expr(),
          ],
        }),
      ),
      ite<Part | null, null, T, RecHKT<'before', unknown, Extra>>(
        eqTyped<null, T, RecHKT<'before', unknown, Extra>>(
          root<Rec<'before', T | null> & Extra>().of('before').expr(),
          nil,
        ),
        nil,
        field<Part, BeforeKeep>({
          v: ['v', root<BeforeKeep>().of('before').expr()],
          old: ['old', val(true)],
          deleted: [
            'deleted',
            root<BeforeKeep>()
              .of<Deleted, 'deleted', null>('deleted')
              .of<DeletedFlags, 'before', null>('before')
              .expr(),
          ],
        }),
      ),
    ),
  )

  return link<Delta<T>, unknown>()
    .with<unknown, Rec<'part', Arr<Part>>>(
      $replaceWith_(
        field({
          part: ['part', part],
        }),
      ),
    )
    .with<unknown, Rec<'part', Part>>($unwind_<O, 'part', Part>('part'))
    .with<unknown, Part>($replaceWith_(root<Rec<'part', Part>>().of('part').expr())).stages
}


export interface GroupAccHKT<PartDoc, K extends string, G extends RORec<K>>
  extends HKT<K> {
  readonly out: Accumulator<PartDoc, G[I<K, this>]>
}

export interface MapFnHKT<K extends string, V extends RORec<K>, G extends RORec<K>>
  extends HKT<K> {
  readonly out: <D, C = unknown>(grouped: Expr<G[I<K, this>], D, C>) => Expr<V[I<K, this>], D, C>
}

export interface StoredExprHKT<Row, K extends string, V extends RORec<K>> extends HKT<K> {
  readonly out: Expr<V[I<K, this>], Row>
}

export interface MergeFnHKT<K extends string, V extends RORec<K>> extends HKT<K> {
  readonly out: FieldMerge<V[I<K, this>]>
}

export const groupDoc = <D, Grp, V extends object, K extends StrKey<V> = StrKey<V>>(
  id: Expr<Grp, D>,
  fields: ExprsExact<V, D, unknown, IdHKT, K>,
): Expr<Rec<'_id', Grp> & O<V>, D> =>
  mergeObjects<Rec<'_id', Grp>, O<V>, D>(
    field<RORec<'_id', Grp>, D>({ _id: ['_id', id] }),
    field<V, D, unknown, K>(fields),
  )

/** One shared-key $group over parts, then each field's map to the stored value. */
export const subGroup = <
  T extends O,
  Grp,
  V extends Rec<K>,
  G extends RORec<K> = V,
  Val extends RORec<K> = V,
  K extends string = StrKey<V>,
>(
  id: Expr<Grp, T>,
  args: DeltaAccumulatorsX<T, K, V, G, Val>,
): RawStages<unknown, Delta<T>, Rec<'_id', Grp> & V> => {
  type Part = AccPart<T>
  type Grouped = O<{ readonly [P in K]: G[P] }>
  type Row = Rec<'_id', Grp> & Grouped
  type Mapped = Rec<'_id', Grp> & V
  const groupId = sub(id, root<Part>().of('v'))
  const row = root<Row>()
  const groupedFields = root<Grouped>()
  const grouped = $group_<Grouped>()(
    groupId,
    mapExact1<K, DeltaAccumulatorsXHKT<T, K, V, G, Val>, GroupAccHKT<Part, K, G>>(args, d =>
      d.group(d.value),
    ),
  )
  const maps = mapExactToObject1<K, DeltaAccumulatorsXHKT<T, K, V, G, Val>, MapFnHKT<K, V, G>>(
    args,
    d => d.map,
  )
  const stored = mapExact1<K, DeltaAccumulatorsXHKT<T, K, V, G, Val>, StoredExprHKT<Row, K, V>>(
    args,
    (_d, k) => maps[k](groupedFields.of(k).expr()),
  )
  return link<Delta<T>, unknown>()
    .with<unknown, Part>(toParts<T>())
    .with<unknown, Row>(grouped)
    .with<unknown, Mapped>(
      $replaceWith_<Row, Mapped>(
        groupDoc<Row, Grp, V, K>(row.of<RORec<'_id', Grp>, '_id'>('_id').expr(), stored),
      ),
    ).stages
}

export const mergesOf = <
  K extends string,
  V extends Rec<K>,
  G extends RORec<K>,
  Val extends RORec<K>,
>(
  args: GroupOps<K, V, G, Val>,
): Merges<V, K> =>
  mapExact0<V, GroupOpHKT<K, V, G, Val>, MergeFnHKT<K, V>, K>(args, d => d.merge)

/** Hidden `G` / `Val` records of an opened legacy bag. */
type Hidden<K extends string, X extends { readonly [P in K]: GVal }, H extends 'g' | 'val'> = {
  readonly [P in K]: X[P][H]
}

interface DeltaAccumulatorHKT<Doc, V> extends HKT<StrKey<V>> {
  readonly out: DeltaAccumulator<Doc, V[I<StrKey<V>, this>]>
}

/** Packed per-field delta bag (legacy API). */
type DeltaAccumulators<
  Doc,
  V,
  K extends StrKey<V> = StrKey<V>,
> = MapO<V, DeltaAccumulatorHKT<Doc, V>, K>


/**
 * Legacy (packed) bag -> unpacked: opens every field's hidden `G` / `Val` at once,
 * then `use` gets the `DeltaAccumulatorsX` bag with those `G` / `Val` records.
 */
export const openDelta =
  <T extends O, V extends Rec<K>, K extends StrKey<V> = StrKey<V>>(
    args: DeltaAccumulators<T, V, K>,
  ) =>
  <R>(
    use: <G extends RORec<K>, Val extends RORec<K>>(
      bag: DeltaAccumulatorsX<T, K, V, G, Val>,
    ) => R,
  ): R => {
    type Dom = { readonly [P in K]: GVal }
    type F = { readonly [P in K]: DeltaAccumulatorXHKT<T, V[P]> }
    return mergeExists<K, Dom, F>(args)(<X extends Dom>(bag: MapK<K, MapKFHKT<K, X, F>>) =>
      use<Hidden<K, X, 'g'>, Hidden<K, X, 'val'>>(bag),
    )
  }
