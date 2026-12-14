import { callAsAccount } from './account';
import { checkProgram, type Program, type ProgramRequest } from './ai-protocol';

/** Claude can take a minute to write a program. */
const AI_TIMEOUT = 150_000;

/** A program from the server; throws as `callAsAccount` does, and when what came back isn't one. */
export async function requestProgram(request: ProgramRequest): Promise<Program> {
  const program = checkProgram(await callAsAccount<unknown>('/ai/program', request, AI_TIMEOUT), request);
  if (!program) throw new Error('Not a program');
  return program;
}
