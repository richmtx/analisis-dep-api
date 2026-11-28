import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { SYNC_TASKS, type SyncTask } from '../entities/sync-run.entity';

export class RunSyncDto {
  @IsIn(SYNC_TASKS, {
    message: `task debe ser uno de: ${SYNC_TASKS.join(', ')}`,
  })
  task: SyncTask;

  /** true (por omisión) responde al terminar; false responde 202 en cuanto empieza. */
  @IsOptional()
  @IsBoolean()
  wait?: boolean = true;
}
