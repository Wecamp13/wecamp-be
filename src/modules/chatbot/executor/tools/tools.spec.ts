import { NotFoundException } from '@nestjs/common';
import { vi } from 'vitest';

vi.mock('@nestjs/common', async () => {
  const actual = await vi.importActual<typeof import('@nestjs/common')>(
    '@nestjs/common',
  );
  return {
    ...actual,
    Logger: vi.fn().mockImplementation(function () {
      return {
        error: vi.fn(),
        log: vi.fn(),
        warn: vi.fn(),
        debug: vi.fn(),
        verbose: vi.fn(),
      };
    }),
  };
});
import type { PaginationResult } from '../../../../common/base/interface/pagination-result.interface.js';
import type { ActiveServiceSearchItem } from '../../../clinic-services/clinic-services.service.js';
import type { ClinicServicesService } from '../../../clinic-services/clinic-services.service.js';
import type { ClinicListItemDto } from '../../../clinics/dto/clinic-list-item.dto.js';
import type { ClinicsService } from '../../../clinics/clinics.service.js';
import type { ClinicRecommendationService } from '../../recommendation/clinic-recommendation.service.js';
import { createEmptySessionState } from '../../session/session.types.js';
import type { ToolContext } from '../tool.types.js';
import { GetClinicDetailsTool } from './get-clinic-details.tool.js';
import { ListClinicServicesTool } from './list-clinic-services.tool.js';
import { RecommendClinicsTool } from './recommend-clinics.tool.js';
import { SearchClinicsTool } from './search-clinics.tool.js';
import { SearchServicesTool } from './search-services.tool.js';

const context: ToolContext = {
  sessionId: 'session-1',
  state: createEmptySessionState(),
};

function clinicFixture(
  overrides: Partial<ClinicListItemDto> = {},
): ClinicListItemDto {
  return {
    id: '10000000-0000-4000-8000-000000000001',
    name: 'Sunrise Pet Clinic',
    description: 'Full-service companion animal clinic.',
    phone: '0909000001',
    email: 'sunrise@example.com',
    address: '18 Nguyen Hue, District 1',
    city: 'Ho Chi Minh City',
    latitude: null,
    longitude: null,
    logo_url: 'https://example.com/logo.png',
    is_active: true,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  } as ClinicListItemDto;
}

function clinicPage(
  items: ClinicListItemDto[],
): PaginationResult<ClinicListItemDto> {
  return {
    items,
    meta: {
      page: 1,
      limit: -1,
      total: items.length,
      total_pages: 1,
    },
  };
}

describe('Chatbot tools', () => {
  describe('SearchClinicsTool', () => {
    it('lấy toàn bộ clinic active (limit -1), lọc thành phố bằng alias bỏ dấu', async () => {
      const clinics = [
        clinicFixture(),
        clinicFixture({
          id: '10000000-0000-4000-8000-000000000002',
          name: 'Hanoi Paws Clinic',
          city: 'Hà Nội',
        }),
        clinicFixture({
          id: '10000000-0000-4000-8000-000000000003',
          name: 'No City Clinic',
          city: null,
        }),
      ];
      const clinicsService = {
        findAll: vi.fn().mockResolvedValue(clinicPage(clinics)),
        findOne: vi.fn(),
      };
      const tool = new SearchClinicsTool(clinicsService as unknown as ClinicsService);

      const result = await tool.execute(
        { name: '  ', city: 'TP.HCM' },
        context,
      );

      expect(clinicsService.findAll).toHaveBeenCalledWith(
        {
          page: 1,
          limit: -1,
          sort_by: 'name',
          sort_order: 'ASC',
        },
        undefined,
      );
      expect(result.ok).toBe(true);
      expect(result.tool).toBe('search_clinics');
      expect(result.data?.total).toBe(1);
      expect(result.data?.items.map((item) => item.name)).toEqual([
        'Sunrise Pet Clinic',
      ]);
      expect(result.data?.filters).toEqual({ name: null, city: 'TP.HCM' });
      expect(result.data?.available_cities).toEqual([
        'Hà Nội',
        'Ho Chi Minh City',
      ]);
    });

    it('truyền name xuống findAll và giữ tối đa 10 phòng khám', async () => {
      const clinics = Array.from({ length: 12 }, (_, index) =>
        clinicFixture({
          id: `10000000-0000-4000-8000-0000000000${String(index + 10)}`,
          name: `Sunrise Pet Clinic ${index}`,
        }),
      );
      const clinicsService = {
        findAll: vi.fn().mockResolvedValue(clinicPage(clinics)),
        findOne: vi.fn(),
      };
      const tool = new SearchClinicsTool(clinicsService as unknown as ClinicsService);

      const result = await tool.execute({ name: 'Sunrise', city: null }, context);

      expect(clinicsService.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Sunrise', limit: -1 }),
        undefined,
      );
      expect(result.data?.items).toHaveLength(10);
      expect(result.data?.total).toBe(12);
    });

    it('trả mảng rỗng kèm available_cities khi thành phố không có phòng khám', async () => {
      const clinicsService = {
        findAll: vi.fn().mockResolvedValue(clinicPage([clinicFixture()])),
        findOne: vi.fn(),
      };
      const tool = new SearchClinicsTool(clinicsService as unknown as ClinicsService);

      const result = await tool.execute({ city: 'Đà Nẵng' }, context);

      expect(result.ok).toBe(true);
      expect(result.data?.items).toEqual([]);
      expect(result.data?.total).toBe(0);
      expect(result.data?.available_cities).toEqual(['Ho Chi Minh City']);
    });

    it('bắt lỗi service và trả ok=false với thông điệp an toàn', async () => {
      const clinicsService = {
        findAll: vi.fn().mockRejectedValue(new Error('DB down: secret detail')),
        findOne: vi.fn(),
      };
      const tool = new SearchClinicsTool(clinicsService as unknown as ClinicsService);

      const result = await tool.execute({ city: null }, context);

      expect(result).toEqual({
        ok: false,
        tool: 'search_clinics',
        data: null,
        error: 'Không thể tìm phòng khám lúc này.',
      });
    });
  });

  describe('GetClinicDetailsTool', () => {
    it('lấy chi tiết theo clinic_id', async () => {
      const clinic = clinicFixture();
      const clinicsService = {
        findAll: vi.fn(),
        findOne: vi.fn().mockResolvedValue(clinic),
      };
      const tool = new GetClinicDetailsTool(
        clinicsService as unknown as ClinicsService,
      );

      const result = await tool.execute(
        { clinic_id: ` ${clinic.id} `, clinic_name: null },
        context,
      );

      expect(clinicsService.findOne).toHaveBeenCalledWith(clinic.id, undefined);
      expect(clinicsService.findAll).not.toHaveBeenCalled();
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({
        id: clinic.id,
        name: 'Sunrise Pet Clinic',
        address: '18 Nguyen Hue, District 1',
        city: 'Ho Chi Minh City',
        phone: '0909000001',
        email: 'sunrise@example.com',
        logo_url: 'https://example.com/logo.png',
      });
    });

    it('tìm theo clinic_name, ưu tiên khớp chính xác sau khi bỏ dấu/hoa thường', async () => {
      const clinics = [
        clinicFixture({
          id: '10000000-0000-4000-8000-000000000010',
          name: 'Sunrise Pet Clinic',
        }),
        clinicFixture({
          id: '10000000-0000-4000-8000-000000000011',
          name: 'Sunrise Pet Clinic District 7',
        }),
      ];
      const clinicsService = {
        findAll: vi.fn().mockResolvedValue(clinicPage(clinics)),
        findOne: vi.fn(),
      };
      const tool = new GetClinicDetailsTool(
        clinicsService as unknown as ClinicsService,
      );

      const result = await tool.execute(
        { clinic_name: '  sunrise pet clinic ' },
        context,
      );

      expect(clinicsService.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'sunrise pet clinic' }),
        undefined,
      );
      expect(clinicsService.findOne).not.toHaveBeenCalled();
      expect(result.ok).toBe(true);
      expect(result.data?.id).toBe(clinics[0].id);
      expect(result.data?.name).toBe('Sunrise Pet Clinic');
    });

    it('trả lỗi khi thiếu cả clinic_id lẫn clinic_name (không gọi service)', async () => {
      const clinicsService = { findAll: vi.fn(), findOne: vi.fn() };
      const tool = new GetClinicDetailsTool(
        clinicsService as unknown as ClinicsService,
      );

      const result = await tool.execute({}, context);

      expect(result.ok).toBe(false);
      expect(result.error).toContain('clinic_id hoặc clinic_name');
      expect(clinicsService.findOne).not.toHaveBeenCalled();
      expect(clinicsService.findAll).not.toHaveBeenCalled();
    });

    it('trả lỗi thân thiện khi clinic_id không tồn tại (NotFoundException)', async () => {
      const clinicsService = {
        findAll: vi.fn(),
        findOne: vi.fn().mockRejectedValue(new NotFoundException('missing')),
      };
      const tool = new GetClinicDetailsTool(
        clinicsService as unknown as ClinicsService,
      );

      const result = await tool.execute(
        { clinic_id: '10000000-0000-4000-8000-000000000099' },
        context,
      );

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Không tìm thấy phòng khám');
    });

    it('trả lỗi an toàn khi service lỗi bất ngờ (không lộ chi tiết)', async () => {
      const clinicsService = {
        findAll: vi.fn(),
        findOne: vi.fn().mockRejectedValue(new Error('connection terminated')),
      };
      const tool = new GetClinicDetailsTool(
        clinicsService as unknown as ClinicsService,
      );

      const result = await tool.execute(
        { clinic_id: '10000000-0000-4000-8000-000000000001' },
        context,
      );

      expect(result).toEqual({
        ok: false,
        tool: 'get_clinic_details',
        data: null,
        error: 'Không thể lấy thông tin phòng khám lúc này.',
      });
    });
  });

  describe('ListClinicServicesTool', () => {
    it('resolve clinic rồi gọi findActiveByClinic, map giá sang number', async () => {
      const clinic = clinicFixture();
      const clinicsService = {
        findAll: vi.fn().mockResolvedValue(clinicPage([clinic])),
        findOne: vi.fn().mockResolvedValue(clinic),
      };
      const clinicServices = {
        findActiveByClinic: vi.fn().mockResolvedValue({
          items: [
            {
              id: 'svc-1',
              clinic_id: clinic.id,
              name: 'General Check-up',
              description: 'Khám tổng quát',
              symptoms: 'Sốt, nôn',
              price: 200000,
              duration_minutes: 30,
              is_active: true,
              created_at: new Date(),
              updated_at: new Date(),
            },
          ],
          meta: { page: 1, limit: 100, total: 1, total_pages: 1 },
        }),
      };
      const tool = new ListClinicServicesTool(
        clinicsService as unknown as ClinicsService,
        clinicServices as unknown as ClinicServicesService,
      );

      const result = await tool.execute(
        { clinic_name: 'Sunrise Pet Clinic' },
        context,
      );

      expect(clinicServices.findActiveByClinic).toHaveBeenCalledWith(
        clinic.id,
        { page: 1, limit: 100 },
        undefined,
      );
      expect(result.ok).toBe(true);
      expect(result.data?.clinic.id).toBe(clinic.id);
      expect(result.data?.items).toEqual([
        {
          id: 'svc-1',
          name: 'General Check-up',
          description: 'Khám tổng quát',
          symptoms: 'Sốt, nôn',
          price: 200000,
          duration_minutes: 30,
        },
      ]);
      expect(result.data?.total).toBe(1);
    });

    it('không gọi findActiveByClinic khi không tìm thấy phòng khám', async () => {
      const clinicsService = {
        findAll: vi.fn().mockResolvedValue(clinicPage([])),
        findOne: vi.fn(),
      };
      const clinicServices = { findActiveByClinic: vi.fn() };
      const tool = new ListClinicServicesTool(
        clinicsService as unknown as ClinicsService,
        clinicServices as unknown as ClinicServicesService,
      );

      const result = await tool.execute(
        { clinic_name: 'Không tồn tại' },
        context,
      );

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Không tìm thấy phòng khám');
      expect(clinicServices.findActiveByClinic).not.toHaveBeenCalled();
    });

    it('bắt lỗi service và trả ok=false', async () => {
      const clinic = clinicFixture();
      const clinicsService = {
        findAll: vi.fn(),
        findOne: vi.fn().mockResolvedValue(clinic),
      };
      const clinicServices = {
        findActiveByClinic: vi.fn().mockRejectedValue(new Error('boom')),
      };
      const tool = new ListClinicServicesTool(
        clinicsService as unknown as ClinicsService,
        clinicServices as unknown as ClinicServicesService,
      );

      const result = await tool.execute({ clinic_id: clinic.id }, context);

      expect(result).toEqual({
        ok: false,
        tool: 'list_clinic_services',
        data: null,
        error: 'Không thể lấy danh sách dịch vụ lúc này.',
      });
    });
  });

  describe('SearchServicesTool', () => {
    const searchItem: ActiveServiceSearchItem = {
      clinic: {
        id: '10000000-0000-4000-8000-000000000001',
        name: 'Sunrise Pet Clinic',
        description: null,
        address: '18 Nguyen Hue, District 1',
        city: 'Ho Chi Minh City',
        phone: '0909000001',
        email: null,
        logo_url: 'https://example.com/logo.png',
      },
      service: {
        id: 'svc-1',
        clinic_id: '10000000-0000-4000-8000-000000000001',
        name: 'Vaccination',
        description: 'Tiêm phòng vaccine',
        symptoms: null,
        price: '150000.00',
        duration_minutes: 15,
      },
    };

    it('gọi searchActiveServices với keyword đã trim, city rỗng → undefined, limit 20', async () => {
      const clinicServices = {
        searchActiveServices: vi.fn().mockResolvedValue([searchItem]),
      };
      const tool = new SearchServicesTool(
        clinicServices as unknown as ClinicServicesService,
      );

      const result = await tool.execute(
        { keyword: '  tiêm phòng ', city: '  TP.HCM ' },
        context,
      );

      expect(clinicServices.searchActiveServices).toHaveBeenCalledWith({
        keyword: 'tiêm phòng',
        city: 'TP.HCM',
        limit: 20,
      });
      expect(result.ok).toBe(true);
      expect(result.data).toEqual({
        items: [searchItem],
        total: 1,
        filters: { keyword: 'tiêm phòng', city: 'TP.HCM' },
      });
    });

    it('city rỗng/null được truyền undefined và keyword rỗng trả lỗi', async () => {
      const clinicServices = {
        searchActiveServices: vi.fn().mockResolvedValue([]),
      };
      const tool = new SearchServicesTool(
        clinicServices as unknown as ClinicServicesService,
      );

      await tool.execute({ keyword: 'grooming', city: '   ' }, context);
      expect(clinicServices.searchActiveServices).toHaveBeenCalledWith({
        keyword: 'grooming',
        city: undefined,
        limit: 20,
      });

      const invalid = await tool.execute({ keyword: '   ' }, context);
      expect(invalid.ok).toBe(false);
      expect(clinicServices.searchActiveServices).toHaveBeenCalledTimes(1);
    });

    it('bắt lỗi service và trả ok=false', async () => {
      const clinicServices = {
        searchActiveServices: vi.fn().mockRejectedValue(new Error('boom')),
      };
      const tool = new SearchServicesTool(
        clinicServices as unknown as ClinicServicesService,
      );

      const result = await tool.execute({ keyword: 'tiêm phòng' }, context);

      expect(result).toEqual({
        ok: false,
        tool: 'search_services',
        data: null,
        error: 'Không thể tìm dịch vụ lúc này.',
      });
    });
  });

  describe('RecommendClinicsTool', () => {
    const recommendationResult = {
      matches: [],
      total_matched: 0,
      emergency: false,
      emergency_terms: [],
      emergency_advice: null,
      city_filter: null,
      city_has_clinics: true,
      clinics_without_city: [],
      available_cities: ['Ho Chi Minh City'],
      available_services: [],
      species_note: null,
      unmatched_symptoms: [],
    };

    it('gọi ClinicRecommendationService.recommend với args đã chuẩn hoá', async () => {
      const recommendation = {
        recommend: vi.fn().mockResolvedValue(recommendationResult),
      };
      const tool = new RecommendClinicsTool(
        recommendation as unknown as ClinicRecommendationService,
      );

      const result = await tool.execute(
        {
          symptoms: ['nôn', 'bỏ ăn'],
          city: ' TP.HCM ',
          species: 'cat',
        },
        context,
      );

      expect(recommendation.recommend).toHaveBeenCalledWith(
        {
          symptoms: ['nôn', 'bỏ ăn'],
          city: 'TP.HCM',
          species: 'cat',
        },
        { language: 'vi' },
      );
      expect(result.ok).toBe(true);
      expect(result.data).toEqual(recommendationResult);
    });

    it('mặc định symptoms rỗng, city null, species null', async () => {
      const recommendation = {
        recommend: vi.fn().mockResolvedValue(recommendationResult),
      };
      const tool = new RecommendClinicsTool(
        recommendation as unknown as ClinicRecommendationService,
      );

      await tool.execute({} as never, context);

      expect(recommendation.recommend).toHaveBeenCalledWith(
        {
          symptoms: [],
          city: null,
          species: null,
        },
        { language: 'vi' },
      );
    });

    it('truyền ngôn ngữ chat xuống service để lý do/cảnh báo cùng ngôn ngữ', async () => {
      const recommendation = {
        recommend: vi.fn().mockResolvedValue(recommendationResult),
      };
      const tool = new RecommendClinicsTool(
        recommendation as unknown as ClinicRecommendationService,
      );

      await tool.execute(
        { symptoms: ['vomiting'], city: null, species: 'dog' },
        { ...context, language: 'en' },
      );

      expect(recommendation.recommend).toHaveBeenCalledWith(
        { symptoms: ['vomiting'], city: null, species: 'dog' },
        { language: 'en' },
      );
    });

    it('bắt lỗi service và trả ok=false', async () => {
      const recommendation = {
        recommend: vi.fn().mockRejectedValue(new Error('recommendation boom')),
      };
      const tool = new RecommendClinicsTool(
        recommendation as unknown as ClinicRecommendationService,
      );

      const result = await tool.execute({ symptoms: ['nôn'] }, context);

      expect(result).toEqual({
        ok: false,
        tool: 'recommend_clinics',
        data: null,
        error: 'Không thể gợi ý phòng khám lúc này.',
      });
    });

    it('trả thông báo lỗi tiếng Anh khi ngôn ngữ chat là en', async () => {
      const recommendation = {
        recommend: vi.fn().mockRejectedValue(new Error('recommendation boom')),
      };
      const tool = new RecommendClinicsTool(
        recommendation as unknown as ClinicRecommendationService,
      );

      const result = await tool.execute(
        { symptoms: ['vomiting'] },
        { ...context, language: 'en' },
      );

      expect(result).toEqual({
        ok: false,
        tool: 'recommend_clinics',
        data: null,
        error: 'Unable to recommend clinics right now.',
      });
    });
  });
});
