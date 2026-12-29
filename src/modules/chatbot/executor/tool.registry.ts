import { Injectable } from '@nestjs/common';
import { GetClinicDetailsTool } from './tools/get-clinic-details.tool.js';
import { ListClinicServicesTool } from './tools/list-clinic-services.tool.js';
import { RecommendClinicsTool } from './tools/recommend-clinics.tool.js';
import { SearchClinicsTool } from './tools/search-clinics.tool.js';
import { SearchServicesTool } from './tools/search-services.tool.js';
import {
  TOOL_NAMES,
  type AnyChatbotTool,
  type ToolName,
} from './tool.types.js';

/**
 * Allowlist các tool chatbot được phép gọi. Planner chỉ thấy các tool trong
 * registry; Executor tra cứu tool theo tên tại đây, tên lạ bị bỏ qua.
 */
@Injectable()
export class ToolRegistry {
  private readonly tools: Map<ToolName, AnyChatbotTool>;

  constructor(
    searchClinics: SearchClinicsTool,
    getClinicDetails: GetClinicDetailsTool,
    listClinicServices: ListClinicServicesTool,
    searchServices: SearchServicesTool,
    recommendClinics: RecommendClinicsTool,
  ) {
    this.tools = new Map<ToolName, AnyChatbotTool>([
      [searchClinics.name, searchClinics],
      [getClinicDetails.name, getClinicDetails],
      [listClinicServices.name, listClinicServices],
      [searchServices.name, searchServices],
      [recommendClinics.name, recommendClinics],
    ]);

    for (const name of TOOL_NAMES) {
      if (!this.tools.has(name)) {
        throw new Error(`Tool registry thiếu tool bắt buộc: ${name}`);
      }
    }
  }

  get(name: string): AnyChatbotTool | undefined {
    return this.tools.get(name as ToolName);
  }

  has(name: string): boolean {
    return this.tools.has(name as ToolName);
  }

  names(): ToolName[] {
    return TOOL_NAMES.filter((name) => this.tools.has(name));
  }

  list(): AnyChatbotTool[] {
    return this.names().map((name) => this.tools.get(name)!);
  }
}
