export class PaginatedResult<T> {
  constructor(
    readonly data: T[],
    readonly meta: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    },
  ) {}
}
