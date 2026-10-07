export const doctorCacheKey = (id: string): string =>
  `doctor:${id.toLowerCase()}`;
export const specialityCacheKey = 'specialities:list';
export function directoryCacheKey(query: {
  page: number;
  limit: number;
  name?: string;
  specialityId?: string;
  availableFrom?: string;
  availableTo?: string;
}): string | null {
  if (query.page > 5 || query.name || query.availableFrom || query.availableTo)
    return null;
  return `doctors:directory:${query.specialityId?.toLowerCase() ?? 'all'}:name-none:${query.page}:${query.limit}:createdAt-desc,id-desc`;
}
