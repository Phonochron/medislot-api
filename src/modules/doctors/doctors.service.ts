import { MetadataCacheService } from '../../infrastructure/cache/metadata-cache.service';
import {
  doctorCacheKey,
  directoryCacheKey,
} from '../../infrastructure/cache/metadata-cache.policy';
import {
  decodeDoctor,
  decodeDirectory,
} from '../../infrastructure/cache/metadata-codecs';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseOperation } from '../../infrastructure/database/database-operation';
import { PasswordService } from '../auth/password.service';
import { PaginatedResult } from '../../common/http/paginated-result';
import { paginationMeta } from '../../common/validation/pagination.dto';
import { dateRange } from '../../common/validation/time';
import {
  AdminUpdateDoctorDto,
  CreateDoctorDto,
  DoctorDirectoryQueryDto,
  UpdateDoctorProfileDto,
} from './doctors.dto';
import { privateDoctorSelect, publicDoctorSelect } from './doctor.select';
@Injectable()
export class DoctorsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly passwords: PasswordService,
    private readonly cache: MetadataCacheService,
  ) {}
  async list(query: DoctorDirectoryQueryDto) {
    const range = dateRange(query.availableFrom, query.availableTo, true);
    const where: Prisma.DoctorWhereInput = {
      user: { isActive: true },
      specialityId: query.specialityId,
      fullName: query.name
        ? {
            contains: query.name.replace(/[\\%_]/g, '\\$&'),
            mode: 'insensitive',
          }
        : undefined,
      schedules: range
        ? {
            some: {
              status: 'AVAILABLE',
              startTime: { gte: range.start },
              endTime: { lte: range.end },
              appointments: { none: { status: 'CONFIRMED' } },
            },
          }
        : undefined,
    };
    const load = async () => {
      const [rows, total] = await databaseOperation(() =>
        this.database.client.$transaction(
          [
            this.database.client.doctor.findMany({
              where,
              select: publicDoctorSelect,
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              skip: (query.page - 1) * query.limit,
              take: query.limit,
            }),
            this.database.client.doctor.count({ where }),
          ],
          { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
        ),
      );
      return new PaginatedResult(rows, paginationMeta(query, total));
    };
    const key = directoryCacheKey(query);
    return key
      ? this.cache.remember(
          {
            key,
            ttl: 60,
            decode: decodeDirectory,
            cacheable: (result) => result.meta.total > 0,
          },
          load,
        )
      : load();
  }
  async publicDetail(id: string) {
    // Active visibility is checked on every request, even for cached metadata.
    const active = await databaseOperation(() =>
      this.database.client.doctor.findFirst({
        where: { id, user: { isActive: true } },
        select: { id: true },
      }),
    );
    if (!active) throw new NotFoundException();
    return this.cache.remember(
      { key: doctorCacheKey(id), ttl: 300, decode: decodeDoctor },
      async () => {
        const doctor = await databaseOperation(() =>
          this.database.client.doctor.findFirst({
            where: { id, user: { isActive: true } },
            select: publicDoctorSelect,
          }),
        );
        if (!doctor) throw new NotFoundException();
        return doctor;
      },
    );
  }
  async own(userId: string) {
    const doctor = await databaseOperation(() =>
      this.database.client.doctor.findUnique({
        where: { userId },
        select: privateDoctorSelect,
      }),
    );
    if (!doctor) throw new NotFoundException();
    return doctor;
  }
  async create(input: CreateDoctorDto) {
    const { email, password, ...profile } = input;
    const passwordHash = await this.passwords.hash(password);
    return databaseOperation(() =>
      this.database.client.$transaction(async (tx) => {
        await this.lockSpeciality(tx, profile.specialityId);
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            role: 'DOCTOR',
            doctor: { create: profile },
          },
          select: { doctor: { select: privateDoctorSelect } },
        });
        return user.doctor!;
      }),
    );
  }
  async updateOwn(userId: string, input: UpdateDoctorProfileDto) {
    const own = await this.own(userId);
    return this.update(own.id, input);
  }
  async update(
    id: string,
    input: AdminUpdateDoctorDto | UpdateDoctorProfileDto,
  ) {
    const result = await databaseOperation(() =>
      this.database.client.$transaction(async (tx) => {
        if ('specialityId' in input && input.specialityId)
          await this.lockSpeciality(tx, input.specialityId);
        return tx.doctor.update({
          where: { id },
          data: input,
          select: privateDoctorSelect,
        });
      }),
    );
    await this.cache.invalidate(doctorCacheKey(id));
    return result;
  }
  private async lockSpeciality(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM specialities WHERE id=${id}::uuid FOR KEY SHARE`;
    if (!rows.length) throw new NotFoundException();
  }
}
