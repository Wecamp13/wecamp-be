/**
 * Chuẩn hoá văn bản tiếng Việt/tiếng Anh để so khớp không phân biệt dấu, hoa thường
 * và dấu câu.
 *
 * - Chữ thường, tách dấu bằng NFD rồi bỏ dấu kết hợp.
 * - `đ` → `d`.
 * - Mọi ký tự không phải chữ/số được thay bằng một khoảng trắng, gộp khoảng trắng.
 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Kiểm tra `phrase` (có thể còn dấu) xuất hiện như một cụm từ trọn vẹn trong
 * `normalizedText` (đã qua `normalizeText`). So khớp theo ranh giới từ để tránh
 * "ho" khớp nhầm trong "cho".
 */
export function includesNormalizedPhrase(
  normalizedText: string,
  phrase: string,
): boolean {
  const normalizedPhrase = normalizeText(phrase);

  if (!normalizedPhrase || !normalizedText) {
    return false;
  }

  return ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}

/**
 * Ước lượng token thô cho tiếng Việt: khoảng 3 ký tự/token.
 * Chỉ dùng để cắt cửa sổ lịch sử, không dùng cho tính phí.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}
