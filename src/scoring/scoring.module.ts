import { Module } from '@nestjs/common';
import { DataModule } from '../data/data.module';
import { RouteDemandService } from './route-demand.service';
import { ScoringService } from './scoring.service';

// Deterministic scores and estimates: Need, Feasibility Evidence, Congestion Index, supply-growth potential.
@Module({
  imports: [DataModule],
  providers: [ScoringService, RouteDemandService],
  exports: [ScoringService, RouteDemandService],
})
export class ScoringModule {}
