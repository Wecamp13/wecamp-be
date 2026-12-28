import { createEmptySessionState } from '../session/session.types.js';
import { planWithRules } from './rule-based-planner.js';

describe('planWithRules (rule-based planner fallback)', () => {
  it('triệu chứng + loài + thành phố → recommend_clinics với symptoms đã tách, city canonical, species', () => {
    const result = planWithRules({
      message:
        'Chó nhà mình bị ngứa và rụng lông nhiều, muốn tìm phòng khám ở TP.HCM. Giá khám tổng quát ở đó bao nhiêu?',
    });

    expect(result.clarification).toBeNull();
    expect(result.subQueries).toHaveLength(2);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'recommend_clinics',
      args: expect.objectContaining({
        city: 'Ho Chi Minh City',
        species: 'dog',
      }),
    });
    const symptomsText = result.subQueries[0]!.args.symptoms.join(' ');
    expect(symptomsText).toContain('ngua');
    expect(symptomsText).toContain('rung long');
    expect(symptomsText).not.toContain('tp hcm');
    expect(symptomsText).not.toContain('tp');
    expect(result.subQueries[1]).toEqual({
      id: 'q2',
      tool: 'search_services',
      args: expect.objectContaining({
        keyword: 'khám tổng quát',
        city: 'Ho Chi Minh City',
      }),
    });
  });

  it('chỉ mô tả triệu chứng (không thành phố) → recommend_clinics(city null), không hỏi lại thành phố', () => {
    const result = planWithRules({
      message: 'Mèo nhà mình bị nôn và bỏ ăn',
    });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]!.tool).toBe('recommend_clinics');
    expect(result.subQueries[0]!.args).toMatchObject({
      city: null,
      species: 'cat',
    });
    const symptomsText = result.subQueries[0]!.args.symptoms.join(' ');
    expect(symptomsText).toContain('non');
    expect(symptomsText).toContain('bo an');
  });

  it('hỏi giá tiêm phòng → chỉ search_services (không biến "tiêm phòng" thành triệu chứng)', () => {
    const result = planWithRules({
      message: 'Giá tiêm phòng cho mèo ở Hà Nội bao nhiêu tiền?',
    });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'search_services',
      args: expect.objectContaining({
        keyword: 'tiêm phòng',
        city: 'Ha Noi',
        symptoms: [],
      }),
    });
  });

  it('hỏi chung "bảng giá dịch vụ" → search_services với keyword "dịch vụ"', () => {
    const result = planWithRules({ message: 'Cho mình xem bảng giá dịch vụ' });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'search_services',
      args: expect.objectContaining({ keyword: 'dịch vụ', city: null }),
    });
  });

  it('tìm phòng khám theo thành phố → search_clinics với city canonical', () => {
    const result = planWithRules({ message: 'Phòng khám thú y ở TP.HCM' });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'search_clinics',
      args: expect.objectContaining({
        name: null,
        city: 'Ho Chi Minh City',
      }),
    });
  });

  it('follow-up "phòng đầu tiên đó có dịch vụ gì" dùng last_clinic_id → list_clinic_services', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [
        { id: 'clinic-1', name: 'Sunrise Pet Clinic' },
        { id: 'clinic-2', name: 'Riverside Animal Care' },
      ],
      last_clinic_id: 'clinic-1',
    };

    const result = planWithRules({
      message: 'Phòng khám đầu tiên đó có những dịch vụ gì?',
      state,
    });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'list_clinic_services',
      args: expect.objectContaining({
        clinic_id: 'clinic-1',
        clinic_name: 'Sunrise Pet Clinic',
        keyword: null,
      }),
    });
  });

  it('follow-up "địa chỉ phòng đó" dùng last_clinic_id → get_clinic_details', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [{ id: 'clinic-1', name: 'Sunrise Pet Clinic' }],
      last_clinic_id: 'clinic-1',
    };

    const result = planWithRules({
      message: 'Địa chỉ của phòng đó ở đâu?',
      state,
    });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'get_clinic_details',
      args: expect.objectContaining({
        clinic_id: 'clinic-1',
        clinic_name: 'Sunrise Pet Clinic',
      }),
    });
  });

  it('nhắc tên phòng khám đã có trong state → ưu tiên clinic đó', () => {
    const state = {
      ...createEmptySessionState(),
      last_clinics: [
        { id: 'clinic-1', name: 'Sunrise Pet Clinic' },
        { id: 'clinic-2', name: 'Riverside Animal Care' },
      ],
      last_clinic_id: 'clinic-1',
    };

    const result = planWithRules({
      message: 'Riverside Animal Care có tiêm phòng không?',
      state,
    });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]).toEqual({
      id: 'q1',
      tool: 'list_clinic_services',
      args: expect.objectContaining({
        clinic_id: 'clinic-2',
        clinic_name: 'Riverside Animal Care',
      }),
    });
  });

  it('kế thừa thành phố từ state.last_filters khi người dùng không nêu thành phố mới', () => {
    const state = {
      ...createEmptySessionState(),
      last_filters: { city: 'Ho Chi Minh City', species: 'dog' as const },
    };

    const search = planWithRules({
      message: 'Tìm phòng khám gần đây',
      state,
    });
    expect(search.subQueries).toEqual([
      {
        id: 'q1',
        tool: 'search_clinics',
        args: expect.objectContaining({ city: 'Ho Chi Minh City' }),
      },
    ]);

    const symptoms = planWithRules({
      message: 'Mèo nhà mình bị nôn',
      state,
    });
    // Thành phố kế thừa, loài mới (mèo) ghi đè loài cũ (chó).
    expect(symptoms.subQueries[0]!.args).toMatchObject({
      city: 'Ho Chi Minh City',
      species: 'cat',
    });
  });

  it('cảnh báo cấp cứu vẫn được đưa vào symptoms để tool nhận diện emergency', () => {
    const result = planWithRules({
      message: 'Chó nhà mình bị co giật liên tục',
    });

    expect(result.subQueries).toHaveLength(1);
    expect(result.subQueries[0]!.tool).toBe('recommend_clinics');
    expect(result.subQueries[0]!.args.symptoms.join(' ')).toContain('co giat');
    expect(result.subQueries[0]!.args.species).toBe('dog');
  });

  it('chào hỏi / cảm ơn → không có sub-query, không clarification', () => {
    expect(planWithRules({ message: 'Xin chào shop' })).toEqual({
      subQueries: [],
      clarification: null,
    });
    expect(planWithRules({ message: 'Cảm ơn nhiều nhé' })).toEqual({
      subQueries: [],
      clarification: null,
    });
  });

  it('câu mơ hồ không có tín hiệu → không gọi bừa tool (sub_queries rỗng)', () => {
    const result = planWithRules({ message: 'Tư vấn giúp tôi với' });

    expect(result).toEqual({ subQueries: [], clarification: null });
  });

  it('tối đa 5 sub-query và id tuần tự q1, q2...', () => {
    const result = planWithRules({
      message:
        'Mèo bị nôn, giá tiêm phòng bao nhiêu, phòng khám ở TP.HCM, địa chỉ phòng đầu tiên',
    });

    expect(result.subQueries.length).toBeLessThanOrEqual(5);
    result.subQueries.forEach((subQuery, index) => {
      expect(subQuery.id).toBe(`q${index + 1}`);
    });
  });

  it('message rỗng → kết quả rỗng', () => {
    expect(planWithRules({ message: '   ' })).toEqual({
      subQueries: [],
      clarification: null,
    });
  });
});
