import invariant from 'tiny-invariant';

// https://github.com/vitejs/vite/issues/11823#issuecomment-1407277242
// https://github.com/mifi/lossless-cut/issues/2059
import Worker from './evalWorker?worker';


export interface RequestMessageData {
  code: string,
  id: number,
  context: string // json
}

export type ResponseMessageData = { id: number } & ({
  error: string,
} | {
  data: unknown,
});

// If the worker hasn't answered any pending request for this long, assume it's stuck (e.g. an infinite loop in an expression) and replace it
const timeoutMs = 5000;
const graceMs = 1000;

const pendingRequests = new Map<number, { resolve: (data: unknown) => void, reject: (err: Error) => void }>();

let lastRequestId = 0;
let timeout: ReturnType<typeof setTimeout> | undefined;

function rejectPendingRequests(err: Error) {
  const requests = pendingRequests.values().toArray();
  pendingRequests.clear();
  requests.forEach(({ reject }) => reject(err));
}

// https://v3.vitejs.dev/guide/features.html#web-workers
function createWorker() {
  const newWorker = new Worker();

  newWorker.addEventListener('message', (response: MessageEvent<ResponseMessageData>) => {
    const { data } = response;
    // console.log('message', data)

    const request = pendingRequests.get(data.id);
    if (request == null) return;
    pendingRequests.delete(data.id);
    // eslint-disable-next-line no-use-before-define
    resetTimeout();

    if ('error' in data) {
      request.reject(new Error(data.error));
    } else {
      invariant('data' in data);
      request.resolve(data.data);
    }
  });

  newWorker.addEventListener('messageerror', () => {
    rejectPendingRequests(new Error('safeishEval messageerror'));
    // eslint-disable-next-line no-use-before-define
    resetTimeout();
  });

  newWorker.addEventListener('error', (err) => {
    console.error('evalWorker error', err);
    rejectPendingRequests(new Error(`safeishEval error: ${err.message}`));
    // eslint-disable-next-line no-use-before-define
    resetTimeout();
  });

  return newWorker;
}

let worker = createWorker();

// The worker runs requests one at a time, in order, so it's enough to have one timer that restarts every time the worker answers
function resetTimeout() {
  clearTimeout(timeout);
  timeout = undefined;
  if (pendingRequests.size === 0) return;

  timeout = setTimeout(() => {
    // If this (main) thread was blocked or suspended, the worker may have answered already, with its messages still queued behind this timer.
    // So wait a bit more before giving up: any message handled in the meantime resets the timer
    timeout = setTimeout(() => {
      console.warn('evalWorker timed out, restarting it');
      // a stuck worker cannot be recovered, and it's shared, so it would block all later evaluations too
      worker.terminate();
      worker = createWorker();
      rejectPendingRequests(new Error('safeishEval timed out'));
      resetTimeout();
    }, graceMs);
  }, timeoutMs);
}

export default async function safeishEval(code: string, context: Record<string, unknown>) {
  return new Promise((resolve, reject) => {
    lastRequestId += 1;
    const id = lastRequestId;

    // console.log({ lastRequestId, code, context })

    pendingRequests.set(id, { resolve, reject });
    if (timeout == null) resetTimeout();

    // eslint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage has no targetOrigin
    worker.postMessage({ id, code, context: JSON.stringify(context) } satisfies RequestMessageData);
  });
}
