import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateUserDto } from './create-user.dto.js';
import { UpdateUserDto } from './update-user.dto.js';

const validCreatePayload = {
  email: 'john.doe@gmail.com',
  password: 'StrongPassword123!',
  full_name: 'John Doe',
  role_ids: ['3fa85f64-5717-4562-b3fc-2c963f66afa6'],
};

const validateCreate = (payload: Record<string, unknown>) =>
  validate(plainToInstance(CreateUserDto, payload));

const validateUpdate = (payload: Record<string, unknown>) =>
  validate(plainToInstance(UpdateUserDto, payload));

const invalidProperties = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.map((error) => error.property);

describe('User DTOs', () => {
  describe('CreateUserDto', () => {
    it('accepts a valid password', async () => {
      const errors = await validateCreate(validCreatePayload);

      expect(errors).toHaveLength(0);
    });

    it.each([
      ['shorter than 8 characters', 'Abcdef1'],
      ['without uppercase letters', 'strongpassword123!'],
      ['without lowercase letters', 'STRONGPASSWORD123!'],
      ['without numbers', 'StrongPasswordOnly!'],
    ])('rejects a password %s', async (_label, password) => {
      const errors = await validateCreate({
        ...validCreatePayload,
        password,
      });

      expect(invalidProperties(errors)).toContain('password');
    });
  });

  describe('UpdateUserDto', () => {
    it('accepts an update without a password', async () => {
      const errors = await validateUpdate({ full_name: 'Updated Name' });

      expect(errors).toHaveLength(0);
    });

    it('accepts a valid password', async () => {
      const errors = await validateUpdate({
        password: 'StrongPassword123!',
      });

      expect(errors).toHaveLength(0);
    });

    it.each([
      ['shorter than 8 characters', 'Abcdef1'],
      ['without uppercase letters', 'strongpassword123!'],
      ['without lowercase letters', 'STRONGPASSWORD123!'],
      ['without numbers', 'StrongPasswordOnly!'],
    ])('rejects a password %s', async (_label, password) => {
      const errors = await validateUpdate({ password });

      expect(invalidProperties(errors)).toContain('password');
    });
  });
});
