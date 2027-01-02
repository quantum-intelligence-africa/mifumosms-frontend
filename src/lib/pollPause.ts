// When a server says it is being asked too often (the ceiling on one session's reads) or is overloaded, pages that refresh by themselves wait
// before asking again. What a person does by hand (opening, sending, saving) is never held back.
let until = 0;

/** Look at a server's answer: pause quiet refreshing when it asks for that. */
export function notePollAnswer(status: number, body?: unknown): void {
  const answer = body && typeof body === "object" ? (body as { code?: unknown; retry_after?: unknown }) : {};
  if (status === 503) until = Math.max(until, Date.now() + 15_000);
  else if (status === 429 && answer.code === "too_many_requests") {
    const seconds = Math.min(Math.max(Number(answer.retry_after) || 30, 5), 120);
    until = Math.max(until, Date.now() + seconds * 1000);
  }
}

export const pollsPaused = (): boolean => Date.now() < until;
