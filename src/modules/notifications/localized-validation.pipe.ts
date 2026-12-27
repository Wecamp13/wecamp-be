import { ValidationPipe } from '@nestjs/common';
import { i18nValidationErrorFactory } from 'nestjs-i18n';

// Validates one DTO with localized messages; a field or query parameter the
// DTO does not declare is refused with the given message key.
export function localizedPipe(
  expectedType: new () => object,
  unexpectedKey: string,
) {
  return new ValidationPipe({
    expectedType,
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    // One message per field: page=abc would otherwise fail IsInt, Min and Max at once.
    stopAtFirstError: true,
    exceptionFactory: (errors) => {
      for (const error of errors) {
        if (error.constraints?.whitelistValidation) {
          error.constraints.whitelistValidation = unexpectedKey;
        }
      }
      return i18nValidationErrorFactory(errors);
    },
  });
}
