// Apple Health comes in phase 2 step 5. Until then iOS shows no Steps card.
export type StepsAccess = 'connected' | 'disconnected' | 'install';

export const stepsSource = 'Apple Health';

export async function getStepsAccess(): Promise<StepsAccess | null> {
  return null;
}

export async function connectSteps(): Promise<boolean> {
  return false;
}

export async function readStepsByDay(): Promise<{ day: number; value: number }[]> {
  return [];
}
