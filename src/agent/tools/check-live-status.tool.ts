import { tool } from 'langchain';
import { NasStatusService } from '../../external-apis/nas-status.service';
import { runSafely } from './tool-result';
import { checkLiveStatusInput } from './constants';

export function createCheckLiveStatusTool(nasStatus: NasStatusService) {
  return tool(
    async (input) => {
      const result = await runSafely(async () => {
        const status = await nasStatus.getStatus(input.codes);
        return {
          ...status,
          note: 'Live context only (cached up to 5 minutes). Never evidence for the causes of historical congestion.',
          source: 'FAA NAS Status',
        };
      });
      return result;
    },
    {
      name: 'check_live_status',
      description: 'Current FAA ground delay programs, ground stops, delays and closures. Context for today only.',
      schema: checkLiveStatusInput,
    },
  );
}
