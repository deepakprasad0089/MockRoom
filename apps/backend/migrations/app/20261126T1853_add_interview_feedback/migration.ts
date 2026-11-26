#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/99775ce307dca7471d10a3fca753bbbc073745a977f7a37448cd3991d35f2420/contract';
import endContract from '../../snapshots/99775ce307dca7471d10a3fca753bbbc073745a977f7a37448cd3991d35f2420/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/db8e00e68d7f8e02d8fbcf512a1aabb0106854047a25d67e26088b1add8530c0/contract';
import startContract from '../../snapshots/db8e00e68d7f8e02d8fbcf512a1aabb0106854047a25d67e26088b1add8530c0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Interview',
        column: col('feedback', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
