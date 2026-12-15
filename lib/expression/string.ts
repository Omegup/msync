import type { Arr, N } from '../../types'
import { ctx } from '../field'
import type { Expr } from '../types'
import { floor, multiply } from './arith'
import { $reduce, range } from './array'
import { asExpr, asExprRaw } from './expr-base'
import { $rand, val } from './val'

export const concat: {
  <D, C>(...expr: Expr<string, D, C>[]): Expr<string, D, C>
  <D, C>(...expr: Expr<string | N, D, C>[]): Expr<string | null, D, C>
} = <D, C>(...expr: Expr<string | N, D, C>[]) =>
  asExpr<string, D, C>({
    raw: f => asExprRaw({ $concat: expr.map(e => e.raw(f).get()) }),
  })

export const $substr = <D, C>(
  expr: Expr<string, D, C>,
  start: Expr<number, D, C>,
  length: Expr<number, D, C>,
) =>
  asExpr<string, D, C>({
    raw: f =>
      asExprRaw({
        $substrCP: [expr.raw(f).get(), start.raw(f).get(), length.raw(f).get()],
      }),
  })
export const $indexOfCP = <D, C>(
  expr: Expr<string, D, C>,
  substring: Expr<string, D, C>,
  start?: Expr<number, D, C>,
  end?: Expr<number, D, C>,
) =>
  asExpr<number, D, C>({
    raw: f =>
      asExprRaw({
        $indexOfCP: [
          expr.raw(f).get(),
          substring.raw(f).get(),
          ...(start ? [start.raw(f).get()] : []),
          ...(end ? [end.raw(f).get()] : []),
        ],
      }),
  })
export const $split = <D, C>(expr: Expr<string, D, C>, delimiter: Expr<string, D, C>) =>
  asExpr<Arr<string>, D, C>({
    raw: f => asExprRaw({ $split: [expr.raw(f).get(), delimiter.raw(f).get()] }),
  })
export const padLeft = <D, C>(expr: Expr<string, D, C>, pad: string) =>
  asExpr<string, D, C>({
    raw: f =>
      asExprRaw({
        $let: {
          vars: {
            x: {
              $concat: [{ $literal: pad }, expr.raw(f).get()],
            },
          },
          in: { $substrCP: ['$$x', { $subtract: [{ $strLenCP: '$$x' }, pad.length] }, pad.length] },
        },
      }),
  })
export const regex = <D, C>(
  expr: Expr<string, D, C>,
  regex: Expr<string, D, C>,
  options?: Expr<string, D, C>,
) =>
  asExpr<boolean, D, C>({
    raw: f =>
      asExprRaw({
        $regexMatch: {
          input: expr.raw(f).get(),
          regex: regex.raw(f).get(),
          options: options?.raw(f).get(),
        },
      }),
  })
export const str = <D, C>(expr: Expr<unknown, D, C>) =>
  asExpr<string, D, C>({
    raw: f => asExprRaw({ $toString: expr.raw(f).get() }),
  })
export const toInt = <D, C>(expr: Expr<unknown, D, C>) =>
  asExpr<number, D, C>({
    raw: f => asExprRaw({ $toInt: expr.raw(f).get() }),
  })

export const rand = $reduce<number, string, unknown, unknown>(
  range(val(0), val(17)),
  val(''),
  concat(
    ctx<string>()('value').expr(),
    $substr(
      val('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'),
      floor(multiply($rand, val(62))),
      val(1),
    ),
  ),
)
