import type { O } from '../../../types'
import type { DeltaStages, Expr, LinStages } from '../../types'
import { set } from '../../update/updater'
import {
  $replaceWith1,
  $replaceWith_,
  $set1,
  $set_,
  type SetDoc,
  type SetFields,
  type SetOut,
} from '../mongo-stages'
import { $replaceWithDelta, $setDelta } from './$set-delta'

/** `Q` only bounds the document. What stays untouched is computed from the written keys. */
export type $Set<VV extends O, Q extends O> = <R extends Q, C = unknown>(
  fields: SetFields<VV, R, C>,
) => DeltaStages<SetOut<R, VV>, R, SetDoc<R, VV>, C> & LinStages<SetOut<R, VV>, R, SetDoc<R, VV>, C>

export const $set =
  <VV extends O, Q extends O = O>(): $Set<VV, Q> =>
  <R extends Q, C = unknown>(fields: SetFields<VV, R, C>) => {
    const updater = set<VV>()<R, R, C>(fields)
    return {
      delta: $setDelta<R, SetDoc<R, VV>, C>(updater, $set1),
      raw: $set1<SetOut<R, VV>, R, SetDoc<R, VV>, C>(updater),
      lin: $set_<VV>()<R, C>(fields),
    }
  }

export const $replaceWith = <T extends O, V extends O>(
  expr: Expr<V, T>,
): DeltaStages<O, T, V> & LinStages<O, T, V> => ({
  delta: $replaceWithDelta(expr),
  raw: $replaceWith1(expr),
  lin: $replaceWith_(expr),
})
