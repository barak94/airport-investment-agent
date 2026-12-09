import { Module } from '@nestjs/common';
import { DataModule } from '../data/data.module';
import { ExternalApisModule } from '../external-apis/external-apis.module';
import { ScoringModule } from '../scoring/scoring.module';
import { AgentService } from './agent.service';

// The LangChain agent and its six tools.
@Module({
  imports: [DataModule, ScoringModule, ExternalApisModule],
  providers: [AgentService],
  exports: [AgentService],
})
export class AgentModule {}
