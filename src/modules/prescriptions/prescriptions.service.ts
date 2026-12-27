import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { QueryFailedError } from 'typeorm';
import type { DataSource, EntityManager, SelectQueryBuilder } from 'typeorm';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import { MedicalRecordEntity } from '../medical-records/entities/medical-record.entity.js';
import type { CreatePrescriptionDto } from './dto/create-prescription.dto.js';
import type { CreatePrescriptionItemDto } from './dto/create-prescription-item.dto.js';
import type { QueryPrescriptionItemDto } from './dto/query-prescription-item.dto.js';
import type {
  PrescriptionDto,
  PrescriptionItemDto,
  PrescriptionItemListDto,
} from './dto/prescription-response.dto.js';
import type { UpdatePrescriptionDto } from './dto/update-prescription.dto.js';
import type { UpdatePrescriptionItemDto } from './dto/update-prescription-item.dto.js';
import { PrescriptionItemEntity } from './entities/prescription-item.entity.js';
import { PrescriptionEntity } from './entities/prescription.entity.js';

// PostgreSQL error codes.
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

type PrescriptionViewer = Pick<RequestWithUser['user'], 'sub' | 'roles'>;

type RecordPrescriptionRow = MedicalRecordEntity & {
  prescription: PrescriptionEntity | null;
};

function prescriptionView({
  id,
  medical_record_id,
  instructions,
  issued_at,
}: PrescriptionEntity): PrescriptionDto {
  return {
    id,
    medical_record_id,
    instructions: instructions ?? null,
    issued_at,
  };
}

function prescriptionItemView({
  id,
  prescription_id,
  medication_name,
  dosage,
  frequency,
  duration_days,
  instructions,
}: PrescriptionItemEntity): PrescriptionItemDto {
  return {
    id,
    prescription_id,
    medication_name,
    dosage,
    frequency,
    duration_days,
    instructions: instructions ?? null,
  };
}

@Injectable()
export class PrescriptionsService {
  constructor(
    @InjectDataSource()
    private readonly db: DataSource,
    private readonly i18n: I18nService,
  ) {}

  // Shared access check: every endpoint reaches a prescription through its
  // medical record, with the same scope as MedicalRecordsService. Filter by
  // r.id or p.id. Write mode must run inside a transaction.
  private records(
    manager: EntityManager,
    user: PrescriptionViewer,
    write = false,
  ): SelectQueryBuilder<MedicalRecordEntity> {
    const roles = user.roles ?? [];
    const isAdmin = roles.includes(RoleEnum.ADMIN);
    const scopes: string[] = [];

    if (roles.includes(RoleEnum.CLINIC_ADMIN)) {
      scopes.push(
        'EXISTS (SELECT 1 FROM clinic_admins ca WHERE ca.clinic_id = a.clinic_id AND ca.user_id = :actor)',
      );
    }
    // Ownership only grants read access, even when a customer also manages a clinic.
    if (!write && roles.includes(RoleEnum.CUSTOMER)) {
      scopes.push('(pet.owner_user_id = :actor AND a.requested_by = :actor)');
    }

    if (!user.sub || (!isAdmin && !scopes.length)) {
      throw new ForbiddenException(this.i18n.t('errors.auth.forbidden'));
    }

    const query = manager
      .createQueryBuilder(MedicalRecordEntity, 'r')
      .select('r.id')
      .innerJoin('r.appointment', 'a')
      .innerJoin('a.pet', 'pet')
      .innerJoin('a.clinic', 'clinic')
      .leftJoinAndMapOne(
        'r.prescription',
        PrescriptionEntity,
        'p',
        'p.medical_record_id = r.id',
      );

    if (isAdmin) {
      query.where('1 = 1');
    } else {
      query.where('(' + scopes.join(' OR ') + ')', { actor: user.sub });
    }

    return write ? query.setLock('pessimistic_write', undefined, ['a']) : query;
  }

  private hasDatabaseCode(error: unknown, code: string): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code === code;
  }

  async findByMedicalRecordId(
    medicalRecordId: string,
    user: PrescriptionViewer,
  ): Promise<PrescriptionDto | null> {
    const record = (await this.records(this.db.manager, user)
      .andWhere('r.id = :id', { id: medicalRecordId })
      .getOne()) as RecordPrescriptionRow | null;

    if (!record) {
      throw new NotFoundException(
        this.i18n.t('errors.medical_records.not_found'),
      );
    }

    return record.prescription ? prescriptionView(record.prescription) : null;
  }

  async create(
    medicalRecordId: string,
    dto: CreatePrescriptionDto,
    user: PrescriptionViewer,
  ): Promise<PrescriptionDto> {
    try {
      return await this.db.transaction(async (manager) => {
        const record = await this.records(manager, user, true)
          .andWhere('r.id = :id', { id: medicalRecordId })
          .getOne();

        if (!record) {
          throw new NotFoundException(
            this.i18n.t('errors.medical_records.not_found'),
          );
        }

        const prescription = await manager.save(
          manager.create(PrescriptionEntity, {
            medical_record_id: medicalRecordId,
            instructions: dto.instructions ?? null,
            issued_at: dto.issued_at,
          }),
        );
        await manager.save(
          dto.items.map((item) =>
            manager.create(PrescriptionItemEntity, {
              prescription_id: prescription.id,
              medication_name: item.medication_name,
              dosage: item.dosage,
              frequency: item.frequency,
              duration_days: item.duration_days,
              instructions: item.instructions ?? null,
            }),
          ),
        );

        return prescriptionView(prescription);
      });
    } catch (error) {
      // The unique index also stops two requests that arrive at the same time.
      if (this.hasDatabaseCode(error, UNIQUE_VIOLATION)) {
        throw new ConflictException(
          this.i18n.t('errors.prescriptions.already_exists'),
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdatePrescriptionDto,
    user: PrescriptionViewer,
  ): Promise<PrescriptionDto> {
    return this.db.transaction(async (manager) => {
      const record = await this.records(manager, user, true)
        .andWhere('p.id = :id', { id })
        .getOne();

      if (!record) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.not_found'),
        );
      }

      // TypeORM skips undefined values, so omitted fields are left unchanged.
      await manager.update(PrescriptionEntity, id, {
        instructions: dto.instructions,
        issued_at: dto.issued_at,
      });

      // Read again: the first query may predate a change it waited for.
      const prescription = await manager.findOneBy(PrescriptionEntity, { id });

      if (!prescription) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.not_found'),
        );
      }

      return prescriptionView(prescription);
    });
  }

  // Only an empty prescription can be deleted. The medical record always stays.
  async remove(id: string, user: PrescriptionViewer): Promise<null> {
    return this.db.transaction(async (manager) => {
      const record = await this.records(manager, user, true)
        .andWhere('p.id = :id', { id })
        .getOne();

      if (!record) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.not_found'),
        );
      }

      // Every item change takes the same lock, so this answer stays true until
      // the transaction ends.
      const hasItems = await manager.existsBy(PrescriptionItemEntity, {
        prescription_id: id,
      });

      if (hasItems) {
        throw new ConflictException(
          this.i18n.t('errors.prescriptions.has_items'),
        );
      }

      const { affected } = await manager.delete(PrescriptionEntity, id);

      // Another request may have deleted the prescription while this one waited.
      if (!affected) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.not_found'),
        );
      }

      return null;
    });
  }

  async listItems(
    prescriptionId: string,
    { page, limit, sort_by, sort_order }: QueryPrescriptionItemDto,
    user: PrescriptionViewer,
  ): Promise<PrescriptionItemListDto> {
    // Check access first, so an empty list never stands for a hidden prescription.
    const record = await this.records(this.db.manager, user)
      .andWhere('p.id = :id', { id: prescriptionId })
      .getOne();

    if (!record) {
      throw new NotFoundException(
        this.i18n.t('errors.prescriptions.not_found'),
      );
    }

    // The id keeps items with equal sort values in the same order on every page.
    const [items, total] = await this.db.manager
      .createQueryBuilder(PrescriptionItemEntity, 'item')
      .where('item.prescription_id = :prescriptionId', { prescriptionId })
      .orderBy(`item.${sort_by}`, sort_order)
      .addOrderBy('item.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: items.map(prescriptionItemView),
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  async addItem(
    prescriptionId: string,
    dto: CreatePrescriptionItemDto,
    user: PrescriptionViewer,
  ): Promise<PrescriptionItemDto> {
    try {
      return await this.db.transaction(async (manager) => {
        const record = await this.records(manager, user, true)
          .andWhere('p.id = :id', { id: prescriptionId })
          .getOne();

        if (!record) {
          throw new NotFoundException(
            this.i18n.t('errors.prescriptions.not_found'),
          );
        }

        const item = await manager.save(
          manager.create(PrescriptionItemEntity, {
            prescription_id: prescriptionId,
            medication_name: dto.medication_name,
            dosage: dto.dosage,
            frequency: dto.frequency,
            duration_days: dto.duration_days,
            instructions: dto.instructions ?? null,
          }),
        );

        return prescriptionItemView(item);
      });
    } catch (error) {
      // The prescription was deleted while this request waited for the lock.
      if (this.hasDatabaseCode(error, FOREIGN_KEY_VIOLATION)) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.not_found'),
        );
      }
      throw error;
    }
  }

  async updateItem(
    id: string,
    dto: UpdatePrescriptionItemDto,
    user: PrescriptionViewer,
  ): Promise<PrescriptionItemDto> {
    return this.db.transaction(async (manager) => {
      const record = await this.records(manager, user, true)
        .innerJoin(
          PrescriptionItemEntity,
          'item',
          'item.prescription_id = p.id',
        )
        .andWhere('item.id = :id', { id })
        .getOne();

      if (!record) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.item_not_found'),
        );
      }

      // TypeORM skips undefined values, so omitted fields are left unchanged.
      await manager.update(PrescriptionItemEntity, id, {
        medication_name: dto.medication_name,
        dosage: dto.dosage,
        frequency: dto.frequency,
        duration_days: dto.duration_days,
        instructions: dto.instructions,
      });

      // Read again: the first query may predate a change it waited for.
      const item = await manager.findOneBy(PrescriptionItemEntity, { id });

      if (!item) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.item_not_found'),
        );
      }

      return prescriptionItemView(item);
    });
  }

  // The prescription stays, even when its last item is removed.
  async removeItem(id: string, user: PrescriptionViewer): Promise<null> {
    return this.db.transaction(async (manager) => {
      const record = await this.records(manager, user, true)
        .innerJoin(
          PrescriptionItemEntity,
          'item',
          'item.prescription_id = p.id',
        )
        .andWhere('item.id = :id', { id })
        .getOne();

      if (!record) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.item_not_found'),
        );
      }

      const { affected } = await manager.delete(PrescriptionItemEntity, id);

      // Another request may have removed the item while this one waited.
      if (!affected) {
        throw new NotFoundException(
          this.i18n.t('errors.prescriptions.item_not_found'),
        );
      }

      return null;
    });
  }
}
