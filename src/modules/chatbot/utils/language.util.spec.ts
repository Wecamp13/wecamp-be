import { describe, expect, it } from 'vitest';
import {
  detectChatLanguage,
  localizeChatText,
  normalizeChatLanguage,
  resolveChatLanguage,
} from './language.util.js';

describe('chatbot language utilities', () => {
  it('normalizes supported locales and ignores unsupported values', () => {
    expect(normalizeChatLanguage(' EN ')).toBe('en');
    expect(normalizeChatLanguage('vi')).toBe('vi');
    expect(normalizeChatLanguage('fr')).toBeNull();
    expect(normalizeChatLanguage(undefined)).toBeNull();
  });

  it('detects Vietnamese messages with diacritics or unaccented keywords', () => {
    expect(detectChatLanguage('Mèo nhà mình bị nôn')).toBe('vi');
    expect(detectChatLanguage('meo bi non o dau')).toBe('vi');
  });

  it('detects English messages from common pet/clinic words and greetings', () => {
    expect(detectChatLanguage('My dog is vomiting')).toBe('en');
    expect(detectChatLanguage('cheap vaccination clinic near me')).toBe('en');
    expect(detectChatLanguage('hello')).toBe('en');
    expect(detectChatLanguage('Thanks!')).toBe('en');
  });

  it('returns null when there is not enough signal', () => {
    expect(detectChatLanguage('ok')).toBeNull();
    expect(detectChatLanguage('   ')).toBeNull();
  });

  it('prefers the message language over the client locale, then falls back to locale', () => {
    expect(resolveChatLanguage('My dog is vomiting', 'vi')).toBe('en');
    expect(resolveChatLanguage('hello', 'vi')).toBe('en');
    expect(resolveChatLanguage('Mèo bị nôn', 'en')).toBe('vi');
    expect(resolveChatLanguage('ok', 'en')).toBe('en');
    expect(resolveChatLanguage('ok')).toBe('vi');
  });

  it('localizes tool text with Vietnamese as default', () => {
    expect(localizeChatText(undefined, 'Xin chào', 'Hello')).toBe('Xin chào');
    expect(localizeChatText('vi', 'Xin chào', 'Hello')).toBe('Xin chào');
    expect(localizeChatText('en', 'Xin chào', 'Hello')).toBe('Hello');
  });
});
