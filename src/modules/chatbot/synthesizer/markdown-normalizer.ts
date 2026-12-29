/**
 * Chuẩn hoá Markdown từ Synthesizer trước khi trả cho client:
 * - bỏ rào code block bao quanh toàn bộ câu trả lời (```markdown ... ```);
 * - đổi các ký hiệu bullet lạ về "- " và bỏ khoảng trắng cuối dòng;
 * - gộp nhiều dòng trống liên tiếp, trim đầu/cuối.
 *
 * Không tự bịa/thêm nội dung, chỉ làm sạch cú pháp Markdown.
 */
export function normalizeAssistantMarkdown(raw: string): string {
  let text = raw.replace(/\r\n?/g, '\n').trim();

  const fenced = /^```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n```$/i.exec(text);
  if (fenced) {
    text = fenced[1]!.trim();
  }

  text = text
    .split('\n')
    .map((line) => {
      const trimmedEnd = line.replace(/[ \t]+$/g, '');

      if (/^[ \t]*(?:-[ \t]*){3,}$/.test(trimmedEnd)) {
        return trimmedEnd;
      }
      if (/^[ \t]*(?:\*[ \t]*){3,}$/.test(trimmedEnd)) {
        return trimmedEnd;
      }
      if (/^[ \t]*(?:_[ \t]*){3,}$/.test(trimmedEnd)) {
        return trimmedEnd;
      }

      return trimmedEnd
        .replace(/^([ \t]*)(?:[•●▪◦‣·])[ \t]+/, '$1- ')
        .replace(/^([ \t]*)[*+][ \t]+/, '$1- ');
    })
    .join('\n');

  return text.replace(/\n{3,}/g, '\n\n').trim();
}
