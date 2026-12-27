import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreatePrescriptionDto } from './create-prescription.dto.js';
import { CreatePrescriptionItemDto } from './create-prescription-item.dto.js';
import { QueryPrescriptionItemDto } from './query-prescription-item.dto.js';
import { UpdatePrescriptionDto } from './update-prescription.dto.js';
import { UpdatePrescriptionItemDto } from './update-prescription-item.dto.js';

const medicalRecordId = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const prescriptionId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const validateCreate = (payload: Record<string, unknown>) =>
  validate(plainToInstance(CreatePrescriptionDto, payload));

const validateUpdate = (payload: Record<string, unknown>) =>
  validate(plainToInstance(UpdatePrescriptionDto, payload));

const validateCreateItem = (payload: Record<string, unknown>) =>
  validate(plainToInstance(CreatePrescriptionItemDto, payload));

const validateUpdateItem = (payload: Record<string, unknown>) =>
  validate(plainToInstance(UpdatePrescriptionItemDto, payload));

const validateQuery = (payload: Record<string, unknown>) =>
  validate(plainToInstance(QueryPrescriptionItemDto, payload));

const invalidProperties = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.map((error) => error.property);

const createItemPayload = {
  medication_name: 'Amoxicillin',
  dosage: '250mg',
  frequency: 'twice daily',
  duration_days: 7,
};

const createPayload = {
  issued_at: '2026-12-24',
  items: [createItemPayload],
};

const bodyPipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

describe('Prescription DTOs', () => {
  describe('CreatePrescriptionDto', () => {
    it.each([1, 3])('accepts a body with %s item(s)', async (count) => {
      const errors = await validateCreate({
        ...createPayload,
        instructions: 'Give with food.',
        items: Array.from({ length: count }, () => createItemPayload),
      });
      expect(errors).toHaveLength(0);
    });

    it('accepts omitted or null instructions', async () => {
      expect(await validateCreate(createPayload)).toHaveLength(0);
      expect(
        await validateCreate({ ...createPayload, instructions: null }),
      ).toHaveLength(0);
    });

    it.each(['24-12-2026', '2026-13-01', '2026-02-30', ''])(
      'rejects issued_at %s',
      async (issued_at) => {
        const errors = await validateCreate({ ...createPayload, issued_at });
        expect(invalidProperties(errors)).toEqual(['issued_at']);
      },
    );

    it('requires issued_at and items', async () => {
      const errors = await validateCreate({});
      expect(invalidProperties(errors)).toEqual(['issued_at', 'items']);
    });

    it.each([
      [[]],
      [null],
      ['Amoxicillin'],
      [createItemPayload],
      [[null]],
      [[[]]],
      [['Amoxicillin']],
      [[createItemPayload, null]],
    ])('rejects items %j', async (items) => {
      const errors = await validateCreate({
        ...createPayload,
        items,
      });
      expect(invalidProperties(errors)).toEqual(['items']);
    });

    it('validates every item', async () => {
      const errors = await validateCreate({
        ...createPayload,
        items: [createItemPayload, { ...createItemPayload, duration_days: 0 }],
      });
      expect(errors[0].children).toMatchObject([
        { property: '1', children: [{ property: 'duration_days' }] },
      ]);
    });

    it('rejects medical_record_id in the body', async () => {
      await expect(
        bodyPipe.transform(
          { ...createPayload, medical_record_id: medicalRecordId },
          { type: 'body', metatype: CreatePrescriptionDto },
        ),
      ).rejects.toBeTruthy();
    });
  });

  describe('UpdatePrescriptionDto', () => {
    it('accepts instructions or issued_at', async () => {
      expect(await validateUpdate({ instructions: null })).toHaveLength(0);
      expect(await validateUpdate({ issued_at: '2026-12-25' })).toHaveLength(0);
    });

    it('rejects a null issued_at', async () => {
      const errors = await validateUpdate({ issued_at: null });
      expect(invalidProperties(errors)).toContain('issued_at');
    });
  });

  describe('CreatePrescriptionItemDto', () => {
    it('accepts a valid item', async () => {
      expect(await validateCreateItem(createItemPayload)).toHaveLength(0);
    });

    it.each(['medication_name', 'dosage', 'frequency'] as const)(
      'rejects a blank %s',
      async (field) => {
        const errors = await validateCreateItem({
          ...createItemPayload,
          [field]: '   ',
        });
        expect(invalidProperties(errors)).toContain(field);
      },
    );

    it.each([1, 400, 2147483647])(
      'accepts duration_days %s',
      async (duration_days) => {
        expect(
          await validateCreateItem({ ...createItemPayload, duration_days }),
        ).toHaveLength(0);
      },
    );

    it.each([0, -1, 1.5, '7', 2147483648])(
      'rejects duration_days %s',
      async (duration_days) => {
        const errors = await validateCreateItem({
          ...createItemPayload,
          duration_days,
        });
        expect(invalidProperties(errors)).toContain('duration_days');
      },
    );

    it('rejects prescription_id in the body', async () => {
      await expect(
        bodyPipe.transform(
          { ...createItemPayload, prescription_id: prescriptionId },
          { type: 'body', metatype: CreatePrescriptionItemDto },
        ),
      ).rejects.toBeTruthy();
    });
  });

  describe('UpdatePrescriptionItemDto', () => {
    it('accepts a partial item update', async () => {
      expect(
        await validateUpdateItem({ duration_days: 10, instructions: null }),
      ).toHaveLength(0);
    });

    it.each([400, 2147483647])(
      'accepts duration_days %s',
      async (duration_days) => {
        expect(await validateUpdateItem({ duration_days })).toHaveLength(0);
      },
    );

    it.each([0, 2147483648])(
      'rejects duration_days %s',
      async (duration_days) => {
        const errors = await validateUpdateItem({ duration_days });
        expect(invalidProperties(errors)).toContain('duration_days');
      },
    );
  });

  describe('QueryPrescriptionItemDto', () => {
    it('defaults page, limit, sort_by and sort_order', async () => {
      const dto = plainToInstance(QueryPrescriptionItemDto, {});
      expect(await validate(dto)).toHaveLength(0);
      expect(dto).toMatchObject({
        page: 1,
        limit: 10,
        sort_by: 'medication_name',
        sort_order: 'ASC',
      });
    });

    it('rejects an unknown sort field', async () => {
      const errors = await validateQuery({
        page: 1,
        limit: 10,
        sort_by: 'created_at',
      });
      expect(invalidProperties(errors)).toContain('sort_by');
    });
  });
});
