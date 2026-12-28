import {
  CHATBOT_MAX_LAST_CLINICS,
  CHATBOT_SESSION_VERSION,
} from '../chatbot.constants.js';

export type ChatRole = 'user' | 'assistant';

export interface ChatHistoryMessage {
  role: ChatRole;
  content: string;
  /** ISO timestamp */
  at: string;
}

export interface LastClinicRef {
  id: string;
  name: string;
}

export type ChatSpecies = 'dog' | 'cat' | 'other' | 'unknown';

export interface ChatSessionFilters {
  city: string | null;
  species: ChatSpecies | null;
}

export interface PendingClarification {
  question: string;
  missing: string[];
}

export interface ChatSessionState {
  last_clinics: LastClinicRef[];
  last_clinic_id: string | null;
  last_filters: ChatSessionFilters;
  pending_clarification: PendingClarification | null;
}

export interface ChatSession {
  version: number;
  history: ChatHistoryMessage[];
  state: ChatSessionState;
}

export const CHAT_SPECIES_VALUES: readonly ChatSpecies[] = [
  'dog',
  'cat',
  'other',
  'unknown',
];

export function createEmptySessionState(): ChatSessionState {
  return {
    last_clinics: [],
    last_clinic_id: null,
    last_filters: { city: null, species: null },
    pending_clarification: null,
  };
}

export function createEmptySession(): ChatSession {
  return {
    version: CHATBOT_SESSION_VERSION,
    history: [],
    state: createEmptySessionState(),
  };
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Chuẩn hoá dữ liệu đọc từ Redis/in-memory về đúng shape ChatSession.
 * Dữ liệu hỏng/thiếu trường được thay bằng mặc định thay vì làm lỗi request.
 */
export function sanitizeSession(raw: unknown): ChatSession {
  if (!raw || typeof raw !== 'object') {
    return createEmptySession();
  }

  const record = raw as Record<string, unknown>;
  const historyRaw = Array.isArray(record.history) ? record.history : [];
  const history: ChatHistoryMessage[] = [];

  for (const item of historyRaw) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const message = item as Record<string, unknown>;
    const role = message.role;
    const content = message.content;

    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') {
      continue;
    }

    history.push({
      role,
      content,
      at:
        typeof message.at === 'string' && message.at
          ? message.at
          : new Date(0).toISOString(),
    });
  }

  const stateRaw =
    record.state && typeof record.state === 'object'
      ? (record.state as Record<string, unknown>)
      : {};
  const clinicsRaw = Array.isArray(stateRaw.last_clinics)
    ? stateRaw.last_clinics
    : [];
  const lastClinics: LastClinicRef[] = [];
  const seenClinicIds = new Set<string>();

  for (const item of clinicsRaw) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const clinic = item as Record<string, unknown>;
    const id = asString(clinic.id);
    const name = asString(clinic.name);

    if (!id || !name || seenClinicIds.has(id)) {
      continue;
    }

    seenClinicIds.add(id);
    lastClinics.push({ id, name });

    if (lastClinics.length >= CHATBOT_MAX_LAST_CLINICS) {
      break;
    }
  }

  const filtersRaw =
    stateRaw.last_filters && typeof stateRaw.last_filters === 'object'
      ? (stateRaw.last_filters as Record<string, unknown>)
      : {};
  const species = filtersRaw.species;
  const pendingRaw =
    stateRaw.pending_clarification &&
    typeof stateRaw.pending_clarification === 'object'
      ? (stateRaw.pending_clarification as Record<string, unknown>)
      : null;
  const pendingQuestion = pendingRaw ? asString(pendingRaw.question) : null;
  const pendingMissing =
    pendingRaw && Array.isArray(pendingRaw.missing)
      ? pendingRaw.missing.filter(
          (item): item is string => typeof item === 'string' && item.trim() !== '',
        )
      : [];
  const lastClinicId = asString(stateRaw.last_clinic_id);

  return {
    version: CHATBOT_SESSION_VERSION,
    history,
    state: {
      last_clinics: lastClinics,
      last_clinic_id:
        lastClinicId && seenClinicIds.has(lastClinicId) ? lastClinicId : null,
      last_filters: {
        city: asString(filtersRaw.city),
        species: CHAT_SPECIES_VALUES.includes(species as ChatSpecies)
          ? (species as ChatSpecies)
          : null,
      },
      pending_clarification: pendingQuestion
        ? { question: pendingQuestion, missing: pendingMissing }
        : null,
    },
  };
}
