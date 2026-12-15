/** How long a store gets to answer one request. */
const TIMEOUT = 10_000;
/**
 * Longer than a store takes to answer as a rule. A request still unanswered by then gets a second beside it: now and
 * then one gets no answer at all, and the next is answered at once.
 */
export const HEDGE = 1_500;

/** Asks a store, twice at most: beside a request slow to answer, or at once after one that failed. */
export function ask(fetcher: typeof fetch, url: string, headers: Record<string, string>): Promise<Response> {
  return new Promise((resolve, reject) => {
    let sent = 0;
    let failed = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      clearTimeout(timer);
      sent += 1;
      fetcher(url, { headers, signal: AbortSignal.timeout(TIMEOUT) }).then(
        (response) => {
          clearTimeout(timer);
          resolve(response);
        },
        (error) => {
          failed += 1;
          if (sent < 2) send();
          else if (failed === 2) reject(error);
        },
      );
    };
    send();
    timer = setTimeout(send, HEDGE);
  });
}
