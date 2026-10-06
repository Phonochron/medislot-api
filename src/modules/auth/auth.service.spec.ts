import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { PasswordService } from './password.service';
import { AuthService } from './auth.service';

describe('AuthService orchestration', () => {
  const users = {
    credentials: jest.fn<UsersService['credentials']>(),
    profile: jest.fn<UsersService['profile']>(),
    register: jest.fn<UsersService['register']>(),
  };
  const passwords = {
    hash: jest.fn<PasswordService['hash']>(),
    verify: jest.fn<PasswordService['verify']>(),
  };
  const jwt = { signAsync: jest.fn<JwtService['signAsync']>() };
  const profile = {
    id: 'user',
    email: 'patient@example.invalid',
    role: 'PATIENT' as const,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    patient: null,
    doctor: null,
  };
  const service = new AuthService(
    users as unknown as UsersService,
    passwords as unknown as PasswordService,
    jwt as unknown as JwtService,
    new ConfigService({ JWT_EXPIRES_IN: '15m' }),
  );
  beforeEach(() => {
    jest.resetAllMocks();
  });
  it('passes a hash and explicit profile fields to persistence, never the plaintext password', async () => {
    passwords.hash.mockResolvedValue('hashed-password');
    users.register.mockResolvedValue(profile);
    await service.register({
      email: 'patient@example.invalid',
      password: 'private-password',
      fullName: 'Patient',
    });
    expect(users.register).toHaveBeenCalledWith(
      'patient@example.invalid',
      'hashed-password',
      { fullName: 'Patient' },
    );
  });
  it('performs password verification for nonexistent users and never signs failed login', async () => {
    users.credentials.mockResolvedValue(null);
    passwords.verify.mockResolvedValue(false);
    await expect(
      service.login({
        email: 'unknown@example.invalid',
        password: 'private-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(passwords.verify).toHaveBeenCalledWith(
      'private-password',
      undefined,
    );
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });
  it('does not sign a token if the account is deactivated during password verification', async () => {
    users.credentials.mockResolvedValue({
      id: 'user',
      passwordHash: 'hash',
      isActive: true,
    });
    passwords.verify.mockResolvedValue(true);
    users.profile.mockResolvedValue({ ...profile, isActive: false });
    await expect(
      service.login({
        email: 'patient@example.invalid',
        password: 'private-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });
});
