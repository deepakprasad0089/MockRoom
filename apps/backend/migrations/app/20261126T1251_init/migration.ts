#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/db8e00e68d7f8e02d8fbcf512a1aabb0106854047a25d67e26088b1add8530c0/contract';
import endContract from '../../snapshots/db8e00e68d7f8e02d8fbcf512a1aabb0106854047a25d67e26088b1add8530c0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'InterviewStatus',
        members: ['Pre', 'InProgress', 'Done'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'MessageType',
        members: ['User', 'Assistant'],
      }),
      this.createTable({
        schema: 'public',
        table: 'Interview',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('resumedata', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('score', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('status', '"InterviewStatus"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'InterviewStatus' } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Message',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('interviewid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('message', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('type', '"MessageType"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'MessageType' } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_interviewid_fkey',
          columns: ['interviewid'],
          references: { schema: 'public', table: 'Interview', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
