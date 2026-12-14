import type { Arr, ID, O, RORec, Rec, RecHKT } from '../../../../types'
import { array, filterDefined, mergeObjects } from '../../../expression/array'
import { field, type ExprsExact } from '../../../expression/concat'
import { eqTyped, ite, sub } from '../../../expression/logic'
import { nil, val } from '../../../expression/val'
import { root } from '../../../field'
import type { After, Deleted, DeletedFlags, Delta, Expr, Part as AccPart, RawStages, GroupOps, GroupOpHKT } from '../../../types'
import type {
  Accumulator,
  DeltaAccumulators,
  DeltaAccumulatorsX,
  DeltaAccumulatorsXHKT,
  DeltaAccumulatorXHKT,
  GVal,
  FieldMerge,
  Merges,
} from '../../../types/accumulator'
import type { HKT, I, StrKey } from '../../../../types'
import { mapExact0, mapExactToObject0, mergeExists, type MapK, type MapKFHKT } from '../../../utils/map-object'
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


interface GroupAccHKT<PartDoc, V extends O, G extends object> extends HKT<StrKey<V>> {
  readonly out: Accumulator<PartDoc, G[I<StrKey<V>, this> & keyof G]>
}

interface MapFnHKT<V extends O, G extends object> extends HKT<StrKey<V>> {
  readonly out: <D, C = unknown>(
    grouped: Expr<G[I<StrKey<V>, this> & keyof G], D, C>,
  ) => Expr<V[I<StrKey<V>, this>], D, C>
}

interface StoredExprHKT<Row, V extends O> extends HKT<StrKey<V>> {
  readonly out: Expr<V[I<StrKey<V>, this>], Row>
}

interface MergeFnHKT<V extends O> extends HKT<StrKey<V>> {
  readonly out: FieldMerge<V[I<StrKey<V>, this>]>
}

const groupDoc = <D, Grp, S extends object>(
  id: Expr<Grp, D>,
  fields: ExprsExact<S, D>,
): Expr<Rec<'_id', Grp> & O<S>, D> =>
  mergeObjects<Rec<'_id', Grp>, O<S>, D>(
    field<RORec<'_id', Grp>, D>({ _id: ['_id', id] }),
    field<S, D>(fields),
  )

type Same<V extends O> = Omit<V, never>

/** One shared-key $group over parts, then each field's map to the stored value. */
export const subGroup = <
  T extends O,
  Grp,
  V extends O,
  G extends Record<StrKey<V>, unknown>,
  Val extends Record<StrKey<V>, unknown>,
>(
  id: Expr<Grp, T>,
  args: DeltaAccumulatorsX<T, StrKey<V>, Same<V>, G, Val>,
): RawStages<unknown, Delta<T>, Rec<'_id', Grp> & V> => {
  type Part = AccPart<T>
  type Grouped = O<{ [K in keyof V & string]: G[K & keyof G] }>
  type Row = Rec<'_id', Grp> & Grouped
  type Mapped = Rec<'_id', Grp> & O<V>
  const groupId = sub(id, root<Part>().of('v'))
  const row = root<Row>()
  const groupedFields = root<Grouped>()
  const grouped = $group_<Grouped>()(
    groupId,
    mapExact0<V, DeltaAccumulatorsXHKT<T, StrKey<V>, Same<V>, G, Val>, GroupAccHKT<Part, V, G>>(args, d =>
      d.group(d.value),
    ),
  )
  const maps = mapExactToObject0<V, DeltaAccumulatorsXHKT<T, StrKey<V>, Same<V>, G, Val>, MapFnHKT<V, G>>(
    args,
    d => d.map,
  )
  const stored = mapExact0<V, DeltaAccumulatorsXHKT<T, StrKey<V>, Same<V>, G, Val>, StoredExprHKT<Row, V>>(
    args,
    (_d, k) => maps[k](groupedFields.of(k).expr()),
  )
  return link<Delta<T>, unknown>()
    .with<unknown, Part>(toParts<T>())
    .with<unknown, Row>(grouped)
    .with<unknown, Mapped>(
      $replaceWith_<Row, Mapped>(
        groupDoc<Row, Grp, V>(row.of<RORec<'_id', Grp>, '_id'>('_id').expr(), stored),
      ),
    ).stages
}

export const mergesOf = <V extends O, G extends object, Val extends object>(
  args: GroupOps<V, G, Val>,
): Merges<O<V>> =>
  mapExact0<V, GroupOpHKT<V, G, Val>, MergeFnHKT<V>>(args, d => d.merge)

/** Hidden `G` / `Val` records of an opened legacy bag. */
type Hidden<K extends string, X extends { readonly [P in K]: GVal }, H extends 'g' | 'val'> = {
  readonly [P in K]: X[P][H]
}

/**
 * Legacy (packed) bag -> unpacked: opens every field's hidden `G` / `Val` at once,
 * then `use` gets the `DeltaAccumulatorsX` bag with those `G` / `Val` records.
 */
export const openDelta =
  <T extends O, V extends O>(args: DeltaAccumulators<T, V>) =>
  <R>(use: <G extends Record<StrKey<V>, unknown>, Val extends Record<StrKey<V>, unknown>>(
      bag: DeltaAccumulatorsX<T, StrKey<V>, Same<V>, G, Val>,
    ) => R,
  ): R => {
    type K = StrKey<V>
    type Dom = { readonly [P in K]: GVal }
    return mergeExists<K, Dom, { readonly [P in K]: DeltaAccumulatorXHKT<T, V[P]> }>(args)(
      <X extends Dom>(bag: MapK<K, MapKFHKT<K, X, { readonly [P in K]: DeltaAccumulatorXHKT<T, V[P]> }>>) =>
        use<Hidden<K, X, 'g'>, Hidden<K, X, 'val'>>(bag),
    )
  }
