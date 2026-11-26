#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/378573159ddbfb9767cde8ee79b189246b242c817cf161f45b038006e5e429d9/contract';
import endContract from '../../snapshots/378573159ddbfb9767cde8ee79b189246b242c817cf161f45b038006e5e429d9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/99775ce307dca7471d10a3fca753bbbc073745a977f7a37448cd3991d35f2420/contract';
import startContract from '../../snapshots/99775ce307dca7471d10a3fca753bbbc073745a977f7a37448cd3991d35f2420/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Message',
        column: col('createdAt', 'timestamp(3)', {
          notNull: true,
          default: fn(sql`now()`),
          codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
