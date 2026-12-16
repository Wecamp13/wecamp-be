import {
  IntersectionType,
  OmitType,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { CreatePetDto } from './create-pet.dto.js';

// Always run the species_other validator, even when Other is sent without a name.
export class UpdatePetDto extends IntersectionType(
  PartialType(OmitType(CreatePetDto, ['species_other']), {
    skipNullProperties: false,
  }),
  PickType(CreatePetDto, ['species_other']),
) {}
