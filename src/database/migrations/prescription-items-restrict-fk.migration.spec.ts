import { describe, expect, it, vi } from 'vitest';
import { RestrictPrescriptionItemsFk1798416000000 } from './1798416000000-restrict-prescription-items-fk.js';

describe('prescription_items prescription_id foreign key migration', () => {
  it.each([
    ['up', 'RESTRICT'],
    ['down', 'CASCADE'],
  ] as const)(
    '%s replaces the foreign key with ON DELETE %s',
    async (direction, onDelete) => {
      const query = vi.fn<(sql: string) => Promise<void>>();
      const migration = new RestrictPrescriptionItemsFk1798416000000();

      await migration[direction]({ query } as never);

      expect(query).toHaveBeenCalledTimes(1);
      const sql = query.mock.calls[0][0];
      expect(sql).toContain(
        'DROP CONSTRAINT "FK_prescription_items_prescription_id"',
      );
      expect(sql).toContain(
        'ADD CONSTRAINT "FK_prescription_items_prescription_id"',
      );
      expect(sql).toContain('REFERENCES "prescriptions"("id")');
      expect(sql).toContain(`ON DELETE ${onDelete}`);
    },
  );
});
