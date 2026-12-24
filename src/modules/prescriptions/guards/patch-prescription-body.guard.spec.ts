import { BadRequestException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import { describe, expect, it, vi } from 'vitest';
import { PatchPrescriptionBodyGuard } from './patch-prescription-body.guard.js';
import { PatchPrescriptionItemBodyGuard } from './patch-prescription-item-body.guard.js';

function contextWithBody(body: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ body }),
    }),
  } as ExecutionContext;
}

const i18n = { t: vi.fn((key: string) => key) } as unknown as I18nService;

describe('Patch prescription body guards', () => {
  const prescriptionGuard = new PatchPrescriptionBodyGuard(i18n);
  const itemGuard = new PatchPrescriptionItemBodyGuard(i18n);

  it('accepts a prescription patch with at least one editable field', () => {
    expect(
      prescriptionGuard.canActivate(
        contextWithBody({ issued_at: '2026-12-24' }),
      ),
    ).toBe(true);
  });

  it('rejects an empty prescription patch body', () => {
    expect(() => prescriptionGuard.canActivate(contextWithBody({}))).toThrow(
      BadRequestException,
    );
  });

  it('rejects medical_record_id on a prescription patch', () => {
    expect(() =>
      prescriptionGuard.canActivate(
        contextWithBody({
          issued_at: '2026-12-24',
          medical_record_id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
        }),
      ),
    ).toThrow(BadRequestException);
  });

  it('accepts an item patch with at least one editable field', () => {
    expect(itemGuard.canActivate(contextWithBody({ dosage: '500mg' }))).toBe(
      true,
    );
  });

  it('rejects an empty item patch body', () => {
    expect(() => itemGuard.canActivate(contextWithBody({}))).toThrow(
      BadRequestException,
    );
  });

  it('rejects prescription_id on an item patch', () => {
    expect(() =>
      itemGuard.canActivate(
        contextWithBody({
          dosage: '500mg',
          prescription_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        }),
      ),
    ).toThrow(BadRequestException);
  });
});
