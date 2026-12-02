import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RoleEnum } from '../../../common/enums/roles.enum.js';
import { LoginDto } from './login.dto.js';
import { RegisterDto } from './register.dto.js';

describe('auth DTOs', () => {
  it('validates a login without the unused device fields', async () => {
    const errors = await validate(
      plainToInstance(LoginDto, {
        email: 'customer@example.com',
        password: 'StrongPassword123!',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires a valid login email', async () => {
    const errors = await validate(
      plainToInstance(LoginDto, { email: 'not-an-email', password: 'secret' }),
    );

    expect(errors.map((error) => error.property)).toContain('email');
  });

  it('treats phone as optional when registering', async () => {
    const errors = await validate(
      plainToInstance(RegisterDto, {
        email: 'customer@example.com',
        password: 'StrongPassword123!',
        confirm_password: 'StrongPassword123!',
        full_name: 'Demo Customer',
        role: RoleEnum.CUSTOMER,
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects an unknown role when registering', async () => {
    const errors = await validate(
      plainToInstance(RegisterDto, {
        email: 'customer@example.com',
        password: 'StrongPassword123!',
        confirm_password: 'StrongPassword123!',
        full_name: 'Demo Customer',
        role: 'SUPERUSER',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('role');
  });
});
