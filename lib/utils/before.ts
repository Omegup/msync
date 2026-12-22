import type { BeforeHKT, O, doc } from '../../types'
import { root } from '../field'
import type { Before, EnvelopeStages, RawStages } from '../types'

export const asBefore = <Q extends O, S extends Q, R extends Q, C = unknown>(
  f: EnvelopeStages<Q, S, R, C>,
): RawStages<Before<Q>, Before<S>, Before<R>, C> =>
  f<BeforeHKT<O>>(
    <T extends O>() => root<Before<T>>().of('before'),
    <T extends doc>() => root<Before<T>>().of('_id'),
  )
