import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MedicalRecordEntity } from '../../modules/medical-records/entities/medical-record.entity.js';
import { PrescriptionItemEntity } from '../../modules/prescriptions/entities/prescription-item.entity.js';
import { PrescriptionEntity } from '../../modules/prescriptions/entities/prescription.entity.js';
import PrescriptionSeeder, {
  PRESCRIPTION_ITEM_FIXTURES,
  PRESCRIPTION_SEED_ID,
} from './prescription.seed.js';

const record = {
  id: '7c125d08-1861-476a-a712-0df2bf4d3150',
  // 25 December in Asia/Ho_Chi_Minh, still 24 December in UTC.
  examined_at: new Date('2026-12-24T18:00:00.000Z'),
};

function setup(
  medicalRecord: typeof record | null,
  prescription: { id: string } | null,
  itemIds: string[] = [],
) {
  const manager = {
    findOne: vi.fn((entity: unknown) =>
      Promise.resolve(
        entity === MedicalRecordEntity ? medicalRecord : prescription,
      ),
    ),
    find: vi.fn(() => Promise.resolve(itemIds.map((id) => ({ id })))),
    insert: vi.fn(() => Promise.resolve()),
  };
  const dataSource = {
    transaction: (work: (m: typeof manager) => Promise<void>) => work(manager),
  } as unknown as DataSource;
  return { insert: manager.insert, dataSource };
}

describe('PrescriptionSeeder', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Asia/Ho_Chi_Minh');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('has three valid items with unique fixed ids', () => {
    expect(PRESCRIPTION_ITEM_FIXTURES).toHaveLength(3);
    expect(new Set(PRESCRIPTION_ITEM_FIXTURES.map((i) => i.id)).size).toBe(3);
    for (const item of PRESCRIPTION_ITEM_FIXTURES) {
      expect(item.prescription_id).toBe(PRESCRIPTION_SEED_ID);
      expect(item.duration_days).toBeGreaterThan(0);
    }
  });

  it('adds the prescription and its items to the seeded medical record', async () => {
    const { insert, dataSource } = setup(record, null);

    await new PrescriptionSeeder().run(dataSource);

    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenNthCalledWith(
      1,
      PrescriptionEntity,
      expect.objectContaining({
        id: PRESCRIPTION_SEED_ID,
        medical_record_id: record.id,
        issued_at: '2026-12-25',
      }),
    );
    expect(insert).toHaveBeenNthCalledWith(
      2,
      PrescriptionItemEntity,
      PRESCRIPTION_ITEM_FIXTURES,
    );
  });

  it('adds nothing when everything is already seeded', async () => {
    const { insert, dataSource } = setup(
      record,
      { id: PRESCRIPTION_SEED_ID },
      PRESCRIPTION_ITEM_FIXTURES.map((item) => item.id),
    );

    await new PrescriptionSeeder().run(dataSource);

    expect(insert).not.toHaveBeenCalled();
  });

  it('adds only the missing item', async () => {
    const [first, second, third] = PRESCRIPTION_ITEM_FIXTURES;
    const { insert, dataSource } = setup(record, { id: PRESCRIPTION_SEED_ID }, [
      first.id,
      third.id,
    ]);

    await new PrescriptionSeeder().run(dataSource);

    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(PrescriptionItemEntity, [second]);
  });

  it('keeps another prescription that the medical record already has', async () => {
    const { insert, dataSource } = setup(record, { id: 'another' });

    await new PrescriptionSeeder().run(dataSource);

    expect(insert).not.toHaveBeenCalled();
  });

  it('fails clearly when the medical record is missing', async () => {
    const { insert, dataSource } = setup(null, null);

    await expect(new PrescriptionSeeder().run(dataSource)).rejects.toThrow(
      'Run MedicalRecordSeeder first',
    );
    expect(insert).not.toHaveBeenCalled();
  });
});
