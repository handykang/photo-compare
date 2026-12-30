import type { AnalysisTasks, TaskName, TaskReply, TaskRequest } from './protocol.ts'

interface Waiting {
  readonly resolve: (output: never) => void
  readonly reject: (error: Error) => void
}

interface Lane {
  readonly worker: Worker
  readonly waiting: Map<number, Waiting>
  stopped: WorkerStoppedError | null
}

export class WorkerStoppedError extends Error {}

export class WorkerPool {
  readonly #lanes: Lane[]
  #ticket = 0

  constructor(size: number, createWorker: () => Worker) {
    this.#lanes = Array.from({ length: size }, () => {
      const lane: Lane = { worker: createWorker(), waiting: new Map(), stopped: null }
      lane.worker.addEventListener('message', ({ data }: MessageEvent<TaskReply>) => settle(lane, data))
      lane.worker.addEventListener('error', ({ message }) => stop(lane, message))
      return lane
    })
  }

  get size() {
    return this.#lanes.length
  }

  run<Name extends TaskName>(laneIndex: number, name: Name, input: AnalysisTasks[Name]['input']): Promise<AnalysisTasks[Name]['output']> {
    const lane = this.#lanes[laneIndex]!
    const ticket = ++this.#ticket
    if (lane.stopped) return Promise.reject(lane.stopped)
    return new Promise((resolve, reject) => {
      lane.waiting.set(ticket, { resolve, reject })
      lane.worker.postMessage({ ticket, name, input } as TaskRequest)
    })
  }

  async runOnAll<Name extends TaskName>(name: Name, input: AnalysisTasks[Name]['input']) {
    await Promise.all(this.#lanes.map((_, lane) => this.run(lane, name, input)))
  }

  async spread<Item>(items: readonly Item[], work: (item: Item, lane: number) => Promise<void>) {
    let next = 0
    await Promise.all(
      this.#lanes.map(async (_, lane) => {
        while (next < items.length) await work(items[next++]!, lane)
      }),
    )
  }

  close() {
    for (const lane of this.#lanes) {
      lane.worker.terminate()
      stop(lane, 'closed')
    }
  }
}

function settle({ waiting }: Lane, reply: TaskReply) {
  const waiter = waiting.get(reply.ticket)
  waiting.delete(reply.ticket)
  if ('error' in reply) waiter?.reject(new Error(reply.error))
  else waiter?.resolve(reply.output as never)
}

function stop(lane: Lane, message: string) {
  lane.stopped = new WorkerStoppedError(message)
  for (const { reject } of lane.waiting.values()) reject(lane.stopped)
  lane.waiting.clear()
}
