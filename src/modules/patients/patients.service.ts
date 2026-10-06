import { Injectable, NotFoundException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { UpdateProfileDto } from '../../common/validation/profile.dto';
import type { AuthPrincipal } from '../../common/auth/access';
@Injectable()
export class PatientsService {
  constructor(private readonly users: UsersService) {}
  async own(userId: string) {
    const { patient } = await this.users.profile(userId);
    if (!patient) throw new NotFoundException();
    return patient;
  }
  async updateOwn(user: AuthPrincipal, input: UpdateProfileDto) {
    await this.own(user.id);
    return (await this.users.update(user.id, input, user)).patient;
  }
}
