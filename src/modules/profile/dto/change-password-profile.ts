import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import {
  PASSWORD_COMPLEXITY_REGEX,
  PASSWORD_MIN_LENGTH,
} from '../../../common/validation/password-policy.js';

export class ChangePasswordProfile {
  @IsString({
    message: i18nValidationMessage('validation.profile.old_password'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('validation.profile.old_password'),
  })
  @ApiProperty({ example: 'OldPassword123' })
  old_password: string;

  @IsString({
    message: i18nValidationMessage('validation.profile.new_password'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('validation.profile.new_password'),
  })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: i18nValidationMessage(
      'validation.profile.new_password_min_length',
    ),
  })
  @Matches(PASSWORD_COMPLEXITY_REGEX, {
    message: i18nValidationMessage(
      'validation.profile.new_password_complexity',
    ),
  })
  @ApiProperty({ example: 'NewPassword123' })
  new_password: string;

  @IsString({
    message: i18nValidationMessage('validation.profile.confirm_password'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('validation.profile.confirm_password'),
  })
  @ApiProperty({ example: 'NewPassword123' })
  confirm_password: string;
}
