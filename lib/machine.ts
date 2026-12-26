import type { Frame, Iterator, HasJob } from './types'
import { firstWorksMerge } from './utils/merge/combiners'
import type { Settled } from './utils/once'

export class Machine<Result = unknown> {
  private sources: Iterator<Result, HasJob>[]

  constructor(root?: Iterator<Result, HasJob>) {
    this.sources = root ? [root] : []
  }

  add(x: Iterator<Result, HasJob>): void {
    this.sources.push(x)
  }

  runner(): Iterator<Result, HasJob> {
    const items = this.sources.filter(x => x)
    if (items.length === 1) {
      return items[0]!
    }
    return firstWorksMerge<Result, HasJob, Iterator<Result, HasJob>[]>(items)
  }

  start(cb?: (info: HasJob) => void | boolean): Promise<never> {
    const run = this.runner()
    return runCont(run, cb)
  }
}

export const wrap = <Result>(root: Machine<Result>): Machine<Result> => root

const runCont = async <T, Info>(
  it: Iterator<T, Info>,
  cb?: (info: Info) => void | boolean,
): Promise<never> => {
  while (true) {
    const { next } = it()
    const res = await new Promise<Settled<Frame<T, Info>>>(resolve => next.once(resolve))
    if (!res.ok) {
      console.error(res.error)
      process.exit(1)
    }
    const { cont, info } = res.value
    cb?.(info)
    it = cont
  }
}
