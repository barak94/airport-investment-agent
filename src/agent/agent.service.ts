import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, BaseMessage, createAgent } from 'langchain';
import { MetricsService } from '../data/metrics.service';
import { ReadonlySqlService } from '../data/readonly-sql.service';
import { NasStatusService } from '../external-apis/nas-status.service';
import { WeatherIfrService } from '../external-apis/weather-ifr.service';
import { RouteDemandService } from '../scoring/route-demand.service';
import { ScoringService } from '../scoring/scoring.service';
import { chooseLlmSettings, createChatModel } from './llm';
import { withReplyLanguage } from './language';
import { LlmSettings, ToolCallRecord, AgentAnswer } from './types';
import { systemPrompt, maximumAgentSteps } from './constants';
import { createAnalyzeRouteDemandTool } from './tools/analyze-route-demand.tool';
import { createCheckLiveStatusTool } from './tools/check-live-status.tool';
import { createFindAirportsTool } from './tools/find-airports.tool';
import { createGetAirportMetricsTool } from './tools/get-airport-metrics.tool';
import { createRankAirportsTool } from './tools/rank-airports.tool';
import { createCustomAnalysisTool } from './tools/custom-analysis.tool';

// The LangChain agent: the LLM picks tools and parameters and writes the answer; every number comes from the tools.
@Injectable()
export class AgentService implements OnModuleInit {
  private agent?: ReturnType<typeof createAgent>;
  private llmSettings?: LlmSettings;

  constructor(
    @Inject(MetricsService) private readonly metrics: MetricsService,
    @Inject(ScoringService) private readonly scoring: ScoringService,
    @Inject(RouteDemandService) private readonly routeDemand: RouteDemandService,
    @Inject(NasStatusService) private readonly nasStatus: NasStatusService,
    @Inject(WeatherIfrService) private readonly weather: WeatherIfrService,
    @Inject(ReadonlySqlService) private readonly readonlySql: ReadonlySqlService,
  ) {}

  // Runs at startup: a missing API key stops the server right away with a clear message.
  onModuleInit(): void {
    this.llmSettings = chooseLlmSettings(process.env);
    const model = createChatModel(this.llmSettings);
    this.useModel(model);
    console.log(`Agent ready: ${this.llmSettings.provider} / ${this.llmSettings.model}`);
  }

  // Builds the agent around a chat model. Tests pass a scripted fake model here.
  useModel(model: BaseChatModel): void {
    const tools = this.createTools();
    this.agent = createAgent({ model, tools, systemPrompt });
  }

  private createTools() {
    const tools = [
      createFindAirportsTool(this.metrics),
      createGetAirportMetricsTool(this.metrics, this.weather),
      createRankAirportsTool(this.metrics, this.scoring, this.weather, this.routeDemand),
      createAnalyzeRouteDemandTool(this.routeDemand, this.metrics),
      createCheckLiveStatusTool(this.nasStatus),
      createCustomAnalysisTool(this.readonlySql),
    ];
    return tools;
  }

  // history: the earlier messages of this conversation (user, assistant and tool messages).
  async answer(history: BaseMessage[], userMessage: string): Promise<AgentAnswer> {
    const agent = this.requireAgent();
    const messageWithLanguage = withReplyLanguage(userMessage);
    const inputMessages = [...history, { role: 'user', content: messageWithLanguage }];
    const result = await agent.invoke({ messages: inputMessages }, { recursionLimit: maximumAgentSteps });
    const allMessages = result.messages as BaseMessage[];

    // Only the messages added in this turn: history length + 1 user message.
    const newMessages = allMessages.slice(history.length + 1);
    const toolCalls = collectToolCalls(newMessages);
    const lastMessage = allMessages[allMessages.length - 1];
    const answer = lastMessage === undefined ? '' : messageText(lastMessage);
    return { answer, toolCalls, messages: allMessages };
  }

  private requireAgent(): ReturnType<typeof createAgent> {
    if (this.agent === undefined) {
      throw new Error('Agent is not ready yet');
    }
    return this.agent;
  }
}

function collectToolCalls(messages: BaseMessage[]): ToolCallRecord[] {
  const records: ToolCallRecord[] = [];
  for (const message of messages) {
    const isAiMessage = AIMessage.isInstance(message);
    if (!isAiMessage) {
      continue;
    }
    for (const toolCall of message.tool_calls ?? []) {
      records.push({ tool: toolCall.name, input: toolCall.args });
    }
  }
  return records;
}

// A message's content is a string, or a list of blocks (text, thinking, tool use): keep only the text.
function messageText(message: BaseMessage): string {
  const content = message.content;
  if (typeof content === 'string') {
    return content;
  }
  const textParts: string[] = [];
  for (const block of content) {
    const isTextBlock = typeof block === 'object' && block !== null && block.type === 'text' && 'text' in block;
    if (isTextBlock) {
      textParts.push(String(block.text));
    }
  }
  const text = textParts.join('');
  return text;
}
