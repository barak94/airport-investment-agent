import { Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { MetricsService } from './metrics.service';
import { ReadonlySqlService } from './readonly-sql.service';

// Read-only access to the airport database (airport_profile view and the monthly tables).
@Module({
  providers: [DatabaseService, MetricsService, ReadonlySqlService],
  exports: [DatabaseService, MetricsService, ReadonlySqlService],
})
export class DataModule {}
