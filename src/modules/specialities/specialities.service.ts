import { MetadataCacheService } from '../../infrastructure/cache/metadata-cache.service';
import { specialityCacheKey } from '../../infrastructure/cache/metadata-cache.policy';
import { decodeSpecialities } from '../../infrastructure/cache/metadata-codecs';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseOperation } from '../../infrastructure/database/database-operation';
import {
  PaginationDto,
  paginationMeta,
} from '../../common/validation/pagination.dto';
import { PaginatedResult } from '../../common/http/paginated-result';
import { CreateSpecialityDto, UpdateSpecialityDto } from './specialities.dto';
@Injectable()
export class SpecialitiesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly cache: MetadataCacheService,
  ) {}
  async list(query: PaginationDto) {
    const all = await this.cache.remember(
      {
        key: specialityCacheKey,
        ttl: 1800,
        decode: decodeSpecialities,
        cacheable: (rows) => rows.length <= 1000,
      },
      () =>
        databaseOperation(() =>
          this.database.client.speciality.findMany({
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1001,
          }),
        ),
    );
    if (all.length <= 1000)
      return new PaginatedResult(
        all.slice((query.page - 1) * query.limit, query.page * query.limit),
        paginationMeta(query, all.length),
      );
    // Large catalogues bypass caching and preserve database pagination.
    const [rows, total] = await databaseOperation(() =>
      this.database.client.$transaction(
        [
          this.database.client.speciality.findMany({
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          this.database.client.speciality.count(),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
    return new PaginatedResult(rows, paginationMeta(query, total));
  }
  async create(input: CreateSpecialityDto) {
    const result = await databaseOperation(() =>
      this.database.client.speciality.create({ data: input }),
    );
    await this.cache.invalidate(specialityCacheKey);
    return result;
  }
  async update(id: string, input: UpdateSpecialityDto) {
    const result = await databaseOperation(() =>
      this.database.client.speciality.update({ where: { id }, data: input }),
    );
    await this.cache.invalidate(specialityCacheKey);
    return result;
  }
  async remove(id: string) {
    await databaseOperation(() =>
      this.database.client.$transaction(async (tx) => {
        const exists = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM specialities WHERE id=${id}::uuid FOR UPDATE`;
        if (!exists.length) throw new NotFoundException();
        if (await tx.doctor.count({ where: { specialityId: id } }))
          throw new ConflictException({
            code: 'SPECIALITY_IN_USE',
            message: 'Speciality is referenced by a doctor',
          });
        await tx.speciality.delete({ where: { id } });
      }),
    );
    await this.cache.invalidate(specialityCacheKey);
  }
}
