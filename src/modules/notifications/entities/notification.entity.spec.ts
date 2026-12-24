import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { UserEntity } from '../../users/entities/user.entity.js';
import { NotificationTypeEnum } from '../enums/notification-type.enum.js';
import { NotificationEntity } from './notification.entity.js';

const storage = getMetadataArgsStorage();
const columns = storage.columns.filter(
  (column) => column.target === NotificationEntity,
);

function optionsOf(name: string) {
  return columns.find((column) => column.propertyName === name)?.options;
}

function indexOf(name: string) {
  return storage.indices.find(
    (index) => index.target === NotificationEntity && index.name === name,
  );
}

describe('Notification schema', () => {
  it('maps to the ERD table with exactly the ERD columns', () => {
    const table = storage.tables.find(
      (item) => item.target === NotificationEntity,
    );
    expect(table?.name).toBe('notifications');
    expect(columns.map((column) => column.propertyName).sort()).toEqual(
      [
        'id',
        'user_id',
        'type',
        'title',
        'message',
        'data',
        'is_read',
        'read_at',
        'created_at',
      ].sort(),
    );
    // An inherited BaseEntity would add updated_at and deleted_at.
    expect(Object.getPrototypeOf(NotificationEntity)).toBe(Function.prototype);
  });

  it('uses the ERD column types', () => {
    expect(optionsOf('user_id')?.type).toBe('uuid');
    expect(optionsOf('type')).toMatchObject({ type: 'varchar', length: 50 });
    expect(optionsOf('title')?.type).toBe('varchar');
    expect(optionsOf('message')?.type).toBe('text');
    expect(optionsOf('data')?.type).toBe('jsonb');
    expect(optionsOf('is_read')?.type).toBe('boolean');
    expect(optionsOf('read_at')?.type).toBe('timestamptz');
    expect(optionsOf('created_at')?.type).toBe('timestamptz');
  });

  it('allows null only for data and read_at', () => {
    const nullable = columns
      .filter((column) => column.options.nullable)
      .map((column) => column.propertyName);
    expect(nullable.sort()).toEqual(['data', 'read_at']);
  });

  it('starts unread', () => {
    expect(optionsOf('is_read')?.default).toBe(false);
  });

  it('requires a recipient through a foreign key to users', () => {
    const relations = storage.relations.filter(
      (relation) => relation.target === NotificationEntity,
    );
    expect(relations).toHaveLength(1);
    expect((relations[0].type as () => unknown)()).toBe(UserEntity);
    expect(relations[0].options.nullable).toBe(false);
    expect(
      storage.joinColumns.find((join) => join.target === NotificationEntity)
        ?.name,
    ).toBe('user_id');
  });

  it('indexes the list query and the unread count', () => {
    expect(indexOf('IDX_notifications_user_id_created_at')?.columns).toEqual([
      'user_id',
      'created_at',
    ]);
    const unread = indexOf('IDX_notifications_user_id_unread');
    expect(unread?.columns).toEqual(['user_id']);
    expect(unread?.where).toBe('"is_read" = false');
  });

  it('keeps every type within the column length', () => {
    for (const type of Object.values(NotificationTypeEnum)) {
      expect(type.length).toBeLessThanOrEqual(50);
    }
  });
});
