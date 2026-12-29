import { normalizeAssistantMarkdown } from './markdown-normalizer.js';

describe('normalizeAssistantMarkdown', () => {
  it('bỏ code fence markdown bao quanh toàn bộ câu trả lời', () => {
    expect(
      normalizeAssistantMarkdown(
        '```markdown\n### Gợi ý\n\n- **Clinic A**: phù hợp\n```',
      ),
    ).toBe('### Gợi ý\n\n- **Clinic A**: phù hợp');
  });

  it('chuẩn hoá bullet lạ, bỏ khoảng trắng cuối dòng và gộp dòng trống', () => {
    expect(
      normalizeAssistantMarkdown(
        '**Clinic A** phù hợp  \r\n• Dịch vụ: Khám tổng quát   \r\n● Giá: 200.000 ₫\r\n\r\n\r\n\r\n* Liên hệ: 0909',
      ),
    ).toBe(
      '**Clinic A** phù hợp\n- Dịch vụ: Khám tổng quát\n- Giá: 200.000 ₫\n\n- Liên hệ: 0909',
    );
  });

  it('giữ nguyên đường kẻ ngang và danh sách đã chuẩn', () => {
    expect(
      normalizeAssistantMarkdown(
        'Đoạn mở đầu\n\n---\n\n1. Mục một\n2. Mục hai\n\n- Ý phụ',
      ),
    ).toBe(
      'Đoạn mở đầu\n\n---\n\n1. Mục một\n2. Mục hai\n\n- Ý phụ',
    );
  });

  it('trả chuỗi rỗng với input chỉ có khoảng trắng', () => {
    expect(normalizeAssistantMarkdown('   \n\n')).toBe('');
  });
});
