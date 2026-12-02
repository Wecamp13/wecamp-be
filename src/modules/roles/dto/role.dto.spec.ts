import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateRoleDto } from './update-role.dto.js';
import { QueryRoleDto } from './query-role.dto.js';

describe('role DTOs', () => {
  it('allows an empty UpdateRoleDto, matching the partial update in the service', async () => {
    const errors = await validate(plainToInstance(UpdateRoleDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('rejects a non-string description', async () => {
    const errors = await validate(
      plainToInstance(UpdateRoleDto, { description: 123 }),
    );

    expect(errors.map((error) => error.property)).toContain('description');
  });

  it('allows QueryRoleDto filters to be omitted', async () => {
    const errors = await validate(
      plainToInstance(QueryRoleDto, { page: 1, limit: 10 }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires page and limit', async () => {
    const errors = await validate(plainToInstance(QueryRoleDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit']),
    );
  });
});
