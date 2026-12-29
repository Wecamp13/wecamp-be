import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator.js';
import { ChatbotService } from './chatbot.service.js';
import { ChatRequestDto } from './dto/chat-request.dto.js';
import {
  ChatResponseDto,
  ChatResponseEnvelopeDto,
} from './dto/chat-response.dto.js';

/**
 * API chat của trợ lý phòng khám thú y.
 *
 * Endpoint công khai (không cần đăng nhập), giới hạn tần suất theo IP và theo
 * phiên chat bằng ThrottlerGuard (CHATBOT_RATE_LIMIT_PER_MINUTE, mặc định 15).
 */
@ApiTags('Chatbot')
@Controller('chatbot')
export class ChatbotController {
  constructor(private readonly chatbotService: ChatbotService) {}

  @Public()
  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @ApiOperation({
    summary: 'Chat với trợ lý phòng khám thú y',
    description:
      'Nhận tin nhắn tiếng Việt hoặc tiếng Anh về triệu chứng thú cưng, phòng khám, ' +
      'dịch vụ/giá. Planner tách câu hỏi thành các truy vấn con, mỗi truy vấn gọi ' +
      'một tool tương ứng (dữ liệu thật từ DB), rồi Synthesizer viết câu trả lời. ' +
      'Kết quả tool được bản địa hoá theo ngôn ngữ tin nhắn (fallback locale client). ' +
      'Gửi lại session_id ở các lượt sau để giữ ngữ cảnh hội thoại.',
  })
  @ApiBody({ type: ChatRequestDto })
  @ApiOkResponse({
    description:
      'Câu trả lời của trợ lý kèm thẻ gợi ý phòng khám (rỗng nếu không có) và meta các tool đã dùng. Response được bọc bởi ApiResponseDto.',
    type: ChatResponseEnvelopeDto,
  })
  @ApiBadRequestResponse({
    description:
      'Dữ liệu không hợp lệ: message rỗng/quá 1000 ký tự hoặc session_id không phải UUID.',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Vượt giới hạn tần suất (mặc định 15 request/phút cho mỗi IP và mỗi phiên chat).',
  })
  @ApiConflictResponse({
    description: 'Phiên chat đang xử lý một yêu cầu khác, thử lại sau ít giây.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Chatbot đang tắt (CHATBOT_ENABLED=false) hoặc dịch vụ AI tạm thời không khả dụng.',
  })
  chat(@Body() dto: ChatRequestDto): Promise<ChatResponseDto> {
    return this.chatbotService.chat(dto);
  }
}
