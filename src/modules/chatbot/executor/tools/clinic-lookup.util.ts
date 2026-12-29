import { NotFoundException } from '@nestjs/common';
import type { ClinicListItemDto } from '../../../clinics/dto/clinic-list-item.dto.js';
import type { ClinicsService } from '../../../clinics/clinics.service.js';
import { normalizeText } from '../../utils/text-normalize.util.js';

export interface ClinicLookupArgs {
  clinic_id?: string | null;
  clinic_name?: string | null;
}

export type ClinicLookupService = Pick<ClinicsService, 'findAll' | 'findOne'>;

/**
 * Tìm phòng khám theo `clinic_id` (ưu tiên) hoặc tên gần đúng.
 * Trả `null` nếu không tìm thấy; lỗi hệ thống khác được ném ra cho tool bắt.
 */
export async function resolveClinic(
  clinicsService: ClinicLookupService,
  args: ClinicLookupArgs,
): Promise<ClinicListItemDto | null> {
  const clinicId = args.clinic_id?.trim();

  if (clinicId) {
    try {
      return await clinicsService.findOne(clinicId, undefined);
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }

      throw error;
    }
  }

  const clinicName = args.clinic_name?.trim();

  if (!clinicName) {
    return null;
  }

  const result = await clinicsService.findAll(
    {
      page: 1,
      limit: 10,
      sort_by: 'name',
      sort_order: 'ASC',
      name: clinicName,
    },
    undefined,
  );

  const normalizedName = normalizeText(clinicName);

  return (
    result.items.find((clinic) => normalizeText(clinic.name) === normalizedName) ??
    result.items[0] ??
    null
  );
}

export interface ClinicSummary {
  id: string;
  name: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
}

export function toClinicSummary(clinic: ClinicListItemDto): ClinicSummary {
  return {
    id: clinic.id,
    name: clinic.name,
    description: clinic.description ?? null,
    address: clinic.address ?? null,
    city: clinic.city ?? null,
    phone: clinic.phone ?? null,
    email: clinic.email ?? null,
    logo_url: clinic.logo_url ?? null,
  };
}
