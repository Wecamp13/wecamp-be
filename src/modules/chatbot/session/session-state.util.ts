import { CHATBOT_MAX_LAST_CLINICS } from '../chatbot.constants.js';
import type { ToolExecutionRecord } from '../executor/query-executor.service.js';
import type { ClinicSummary } from '../executor/tools/clinic-lookup.util.js';
import type { ListClinicServicesData } from '../executor/tools/list-clinic-services.tool.js';
import type { SearchClinicsData } from '../executor/tools/search-clinics.tool.js';
import type { SearchServicesData } from '../executor/tools/search-services.tool.js';
import type { PlannerClarification } from '../planner/planner.schemas.js';
import type { ClinicRecommendationResult } from '../recommendation/clinic-recommendation.service.js';
import type {
  ChatSessionFilters,
  ChatSessionState,
  ChatSpecies,
  LastClinicRef,
  PendingClarification,
} from './session.types.js';

export interface SessionStateUpdateInput {
  clarification: PlannerClarification | null;
  results: readonly ToolExecutionRecord[];
}

const FILTER_SPECIES: readonly ChatSpecies[] = [
  'dog',
  'cat',
  'other',
  'unknown',
];

function extractClinicRefs(record: ToolExecutionRecord): LastClinicRef[] {
  const data = record.result.data;

  if (!record.result.ok || data === null || data === undefined) {
    return [];
  }

  switch (record.result.tool) {
    case 'recommend_clinics': {
      const result = data as ClinicRecommendationResult;

      return (result.matches ?? []).map((match) => ({
        id: match.clinic.id,
        name: match.clinic.name,
      }));
    }

    case 'search_clinics': {
      const result = data as SearchClinicsData;

      return (result.items ?? []).map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
      }));
    }

    case 'search_services': {
      const result = data as SearchServicesData;

      return (result.items ?? []).map((item) => ({
        id: item.clinic.id,
        name: item.clinic.name,
      }));
    }

    case 'get_clinic_details': {
      const clinic = data as ClinicSummary;

      return clinic.id && clinic.name
        ? [{ id: clinic.id, name: clinic.name }]
        : [];
    }

    case 'list_clinic_services': {
      const result = data as ListClinicServicesData;

      return result.clinic?.id && result.clinic.name
        ? [{ id: result.clinic.id, name: result.clinic.name }]
        : [];
    }

    default:
      return [];
  }
}

/**
 * Cập nhật state phiên sau một lượt chat (hàm thuần):
 * - pending_clarification: lưu nếu Planner hỏi lại, xoá khi lượt này xử lý xong.
 * - last_filters: cập nhật city/species khi tool args có giá trị rõ ràng.
 * - last_clinics: đưa phòng khám trong kết quả lượt này lên đầu, tối đa 5,
 *   không trùng; last_clinic_id = phòng đầu tiên (top recommendation / kết quả
 *   đầu / phòng vừa xem chi tiết).
 */
export function updateSessionState(
  state: ChatSessionState,
  input: SessionStateUpdateInput,
): ChatSessionState {
  const filters: ChatSessionFilters = { ...state.last_filters };
  const newClinicRefs: LastClinicRef[] = [];

  for (const record of input.results) {
    for (const ref of extractClinicRefs(record)) {
      if (ref.id && ref.name && !newClinicRefs.some((item) => item.id === ref.id)) {
        newClinicRefs.push(ref);
      }
    }

    const args =
      record.args && typeof record.args === 'object'
        ? (record.args as Record<string, unknown>)
        : null;

    if (!args) {
      continue;
    }

    if (typeof args.city === 'string' && args.city.trim()) {
      filters.city = args.city.trim();
    }

    const species = args.species;

    if (
      typeof species === 'string' &&
      species !== 'unknown' &&
      FILTER_SPECIES.includes(species as ChatSpecies)
    ) {
      filters.species = species as ChatSpecies;
    }
  }

  const mergedClinics: LastClinicRef[] = [];
  const seenIds = new Set<string>();

  for (const ref of [...newClinicRefs, ...state.last_clinics]) {
    if (!ref.id || !ref.name || seenIds.has(ref.id)) {
      continue;
    }

    seenIds.add(ref.id);
    mergedClinics.push({ id: ref.id, name: ref.name });

    if (mergedClinics.length >= CHATBOT_MAX_LAST_CLINICS) {
      break;
    }
  }

  const pendingClarification: PendingClarification | null = input.clarification
    ? {
        question: input.clarification.question,
        missing: [...input.clarification.missing],
      }
    : null;

  const lastClinicId =
    newClinicRefs[0]?.id ??
    (state.last_clinic_id && seenIds.has(state.last_clinic_id)
      ? state.last_clinic_id
      : null);

  return {
    last_clinics: mergedClinics,
    last_clinic_id: lastClinicId,
    last_filters: filters,
    pending_clarification: pendingClarification,
  };
}
