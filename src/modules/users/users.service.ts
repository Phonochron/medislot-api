import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseConflict } from '../../infrastructure/database/database-error';
import type { AuthPrincipal } from '../../common/auth/access';
import {
  AdminUpdateUserDto,
  UpdateProfileDto,
  UserListQueryDto,
} from '../../common/validation/profile.dto';
import { PaginatedResult } from '../../common/http/paginated-result';

const safeSelect = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  patient: {
    select: { id: true, fullName: true, birthDate: true, phoneNumber: true },
  },
  doctor: {
    select: { id: true, fullName: true, specialityId: true, bio: true },
  },
} satisfies Prisma.UserSelect;
type SafeUser = Prisma.UserGetPayload<{ select: typeof safeSelect }>;
function serialize(user: SafeUser) {
  return {
    ...user,
    patient: user.patient
      ? {
          ...user.patient,
          birthDate: user.patient.birthDate?.toISOString().slice(0, 10) ?? null,
        }
      : null,
  };
}

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService) {}
  // Translate known persistence failures without exposing SQL or credentials.
  private async execute<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const conflict = databaseConflict(error);
      if (conflict) throw conflict;
      if (
        error instanceof Prisma.PrismaClientInitializationError ||
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes(error.code))
      )
        throw new ServiceUnavailableException();
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      )
        throw new NotFoundException();
      throw error;
    }
  }
  principal(id: string) {
    return this.execute(() =>
      this.database.client.user.findUnique({
        where: { id },
        select: { id: true, role: true, isActive: true },
      }),
    );
  }
  credentials(email: string) {
    return this.execute(() =>
      this.database.client.user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true, isActive: true },
      }),
    );
  }
  async register(
    email: string,
    passwordHash: string,
    profile: { fullName: string; birthDate?: string; phoneNumber?: string },
  ) {
    return serialize(
      await this.execute(() =>
        this.database.client.user.create({
          data: {
            email,
            passwordHash,
            role: 'PATIENT',
            patient: {
              create: {
                ...profile,
                birthDate: profile.birthDate
                  ? new Date(`${profile.birthDate}T00:00:00Z`)
                  : undefined,
              },
            },
          },
          select: safeSelect,
        }),
      ),
    );
  }
  async profile(id: string) {
    const user = await this.execute(() =>
      this.database.client.user.findUnique({
        where: { id },
        select: safeSelect,
      }),
    );
    if (!user) throw new NotFoundException();
    return serialize(user);
  }
  async list(query: UserListQueryDto) {
    const [users, total] = await this.execute(() =>
      this.database.client.$transaction(
        [
          this.database.client.user.findMany({
            select: safeSelect,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          this.database.client.user.count(),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
    return new PaginatedResult(users.map(serialize), {
      ...query,
      total,
      totalPages: Math.ceil(total / query.limit),
    });
  }
  async update(
    id: string,
    input: UpdateProfileDto | AdminUpdateUserDto,
    actor: AuthPrincipal,
  ) {
    if ('isActive' in input && input.isActive === false && id === actor.id)
      throw new ConflictException({
        code: 'SELF_DEACTIVATION_NOT_ALLOWED',
        message: 'Cannot deactivate your own account',
      });
    return this.execute(() =>
      this.database.client.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id },
          select: { role: true },
        });
        if (!user) throw new NotFoundException();
        const { fullName, birthDate, phoneNumber } = input;
        const hasProfile =
          fullName !== undefined ||
          birthDate !== undefined ||
          phoneNumber !== undefined;
        if (
          (user.role === 'ADMIN' && hasProfile) ||
          (user.role === 'DOCTOR' &&
            (birthDate !== undefined || phoneNumber !== undefined))
        )
          throw new BadRequestException([
            'Profile fields are not applicable to this role',
          ]);
        const result = await tx.user.update({
          where: { id },
          data: {
            isActive: 'isActive' in input ? input.isActive : undefined,
            patient:
              user.role === 'PATIENT' && hasProfile
                ? {
                    update: {
                      fullName,
                      phoneNumber,
                      birthDate: birthDate
                        ? new Date(`${birthDate}T00:00:00Z`)
                        : undefined,
                    },
                  }
                : undefined,
            doctor:
              user.role === 'DOCTOR' && fullName !== undefined
                ? { update: { fullName } }
                : undefined,
          },
          select: safeSelect,
        });
        return serialize(result);
      }),
    );
  }
}
