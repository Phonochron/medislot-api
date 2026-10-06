import { Injectable } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';

// Valid cost-12 hash, used to perform comparable work for unknown accounts.
const DUMMY_HASH =
  '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
@Injectable()
export class PasswordService {
  hash(password: string) {
    return hash(password, 12);
  }
  async verify(password: string, passwordHash?: string) {
    const matches = await compare(password, passwordHash ?? DUMMY_HASH);
    return (
      passwordHash !== undefined &&
      Buffer.byteLength(password, 'utf8') <= 72 &&
      matches
    );
  }
}
