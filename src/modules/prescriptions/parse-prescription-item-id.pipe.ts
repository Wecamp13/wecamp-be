import { BadRequestException, Injectable, ParseUUIDPipe } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';

@Injectable()
export class ParsePrescriptionItemIdPipe extends ParseUUIDPipe {
  constructor(i18n: I18nService) {
    super({
      exceptionFactory: () =>
        new BadRequestException(i18n.t('errors.prescriptions.invalid_item_id')),
    });
  }
}
