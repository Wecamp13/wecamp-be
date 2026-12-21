import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { I18nService } from 'nestjs-i18n';
import { UserEntity } from '../users/entities/user.entity.js';
import { ChangePasswordProfile } from './dto/change-password-profile.js';
import {
  comparePassword,
  hashPassword,
} from '../../common/utils/password.util.js';

@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    private readonly i18n: I18nService,
  ) {}

  async findOne(id: string) {
    const existed = await this.userRepo.findOne({
      where: { id },
      relations: {
        roles: true,
      },
    });

    if (!existed)
      throw new NotFoundException(this.i18n.t('errors.profile.not_found'));

    return {
      id: existed.id,
      email: existed.email,
      full_name: existed.full_name,
      phone: existed.phone,
      avatar_url: existed.avatar_url,
      roles: existed.roles.map((role) => role.name),
      created_at: existed.created_at,
      updated_at: existed.updated_at,
    };
  }

  async update(id: string, updateProfileDto: UpdateProfileDto) {
    const existed = await this.userRepo.findOne({
      where: { id },
    });
    if (!existed)
      throw new NotFoundException(this.i18n.t('errors.profile.not_found'));

    if (updateProfileDto.phone && updateProfileDto.phone !== existed.phone) {
      const duplicatedPhone = await this.userRepo.findOne({
        where: {
          phone: updateProfileDto.phone,
        },
      });
      if (duplicatedPhone)
        throw new ConflictException(
          this.i18n.t('errors.profile.phone_already_exists'),
        );
    }

    Object.assign(existed, updateProfileDto);
    await this.userRepo.save(existed);

    return existed;
  }

  async changePassword(
    id: string,
    changePasswordProfile: ChangePasswordProfile,
  ) {
    if (
      changePasswordProfile.new_password !==
      changePasswordProfile.confirm_password
    )
      throw new BadRequestException(
        this.i18n.t('errors.profile.passwords_do_not_match'),
      );

    const existed = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.password_hash')
      .where('user.id = :id', { id })
      .getOne();

    if (!existed) {
      throw new NotFoundException(this.i18n.t('errors.profile.not_found'));
    }

    const matched = await comparePassword(
      changePasswordProfile.old_password,
      existed.password_hash,
    );
    if (!matched)
      throw new BadRequestException(
        this.i18n.t('errors.profile.old_password_incorrect'),
      );

    const sameAsCurrent = await comparePassword(
      changePasswordProfile.new_password,
      existed.password_hash,
    );
    if (sameAsCurrent)
      throw new BadRequestException(
        this.i18n.t('errors.profile.new_password_same_as_current'),
      );

    const newPassword = await hashPassword(changePasswordProfile.new_password);
    existed.password_hash = newPassword;
    await this.userRepo.save(existed);

    return await this.userRepo.findOne({
      where: {
        id,
      },
    });
  }
}
