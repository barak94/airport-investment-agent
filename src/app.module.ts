import { Module } from '@nestjs/common';
import { ChatModule } from './chat/chat.module';

// Root module. ChatModule brings in the rest: Agent -> Scoring, Live, Data.
@Module({
  imports: [ChatModule],
})
export class AppModule {}
