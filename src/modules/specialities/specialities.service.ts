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
  constructor(private readonly database: DatabaseService) {}
  async list(query: PaginationDto) {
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
  create(input: CreateSpecialityDto) {
    return databaseOperation(() =>
      this.database.client.speciality.create({ data: input }),
    );
  }
  update(id: string, input: UpdateSpecialityDto) {
    return databaseOperation(() =>
      this.database.client.speciality.update({ where: { id }, data: input }),
    );
  }
  async remove(id: string) {
    return databaseOperation(() =>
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
  }
}
