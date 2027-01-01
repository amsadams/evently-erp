import { z } from "zod";

/** Paging, sorting and search, as documented. Names not listed are refused, so nothing reaches SQL unchecked. */
export function listQuery<const S extends readonly [string, ...string[]], F extends z.ZodRawShape>(sortable: S, filters: F) {
  const sorts = sortable.flatMap((s) => [s, `-${s}`]);
  return z.strictObject({
    search: z.string().trim().max(100).optional(),
    sort: z.enum(sorts as [string, ...string[]]).default(sortable[0]),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    ...filters,
  });
}
/** Matches text anywhere. "%" and "_" typed by a user are ordinary characters. */
export const contains = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
export const sortBy = (sort: string) => ({ field: sort.replace(/^-/, ""), direction: sort.startsWith("-") ? "desc" as const : "asc" as const });

export class Paged<T> { constructor(readonly data: T, readonly meta: Record<string, unknown>) {} }
export const paged = <T>(data: T[], q: { page: number; pageSize: number }, total: number) =>
  new Paged(data, { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) });
