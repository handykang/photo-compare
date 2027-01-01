import type { AnalysisTasks, TaskName, TaskReply, TaskRequest } from './protocol.ts'

interface Job {
  readonly request: TaskRequest
  readonly resolve: (output: never) => void
  readonly reject: (error: Error) => void
}

export type Urgency = 'now' | 'later'

export class WorkerStoppedError extends Error {}

export class WorkerPool {
  readonly #workers: readonly Worker[]
  readonly #idle: Worker[]
  readonly #running = new Map<number, Job>()
  readonly #waiting: Record<Urgency, Job[]> = { now: [], later: [] }
  #stopped: WorkerStoppedError | null = null
  #ticket = 0

  constructor(size: number, createWorker: () => Worker) {
    this.#workers = Array.from({ length: size }, createWorker)
    this.#idle = [...this.#workers]
    for (const worker of this.#workers) {
      worker.addEventListener('message', ({ data }: MessageEvent<TaskReply>) => this.#settle(worker, data))
      worker.addEventListener('error', ({ message }) => this.#stop(message))
    }
  }

  run<Name extends TaskName>(name: Name, input: AnalysisTasks[Name]['input'], urgency: Urgency = 'later'): Promise<AnalysisTasks[Name]['output']> {
    if (this.#stopped) return Promise.reject(this.#stopped)
    return new Promise((resolve, reject) => {
      this.#waiting[urgency].push({ request: { ticket: ++this.#ticket, name, input } as TaskRequest, resolve, reject })
      this.#assign()
    })
  }

  tellAll<Name extends TaskName>(name: Name, input: AnalysisTasks[Name]['input']) {
    for (const worker of this.#workers) worker.postMessage({ ticket: ++this.#ticket, name, input } as TaskRequest)
  }

  close() {
    this.#stop('closed')
  }

  #assign() {
    while (this.#idle.length > 0) {
      const job = this.#waiting.now.shift() ?? this.#waiting.later.shift()
      if (!job) return
      this.#running.set(job.request.ticket, job)
      this.#idle.pop()!.postMessage(job.request)
    }
  }

  #settle(worker: Worker, reply: TaskReply) {
    const job = this.#running.get(reply.ticket)
    if (!job) return
    this.#running.delete(reply.ticket)
    if ('error' in reply) job.reject(new Error(reply.error))
    else job.resolve(reply.output as never)
    this.#idle.push(worker)
    this.#assign()
  }

  #stop(message: string) {
    if (this.#stopped) return
    this.#stopped = new WorkerStoppedError(message)
    this.#idle.length = 0
    for (const worker of this.#workers) worker.terminate()
    for (const { reject } of [...this.#running.values(), ...this.#waiting.now, ...this.#waiting.later]) reject(this.#stopped)
    this.#running.clear()
    this.#waiting.now.length = 0
    this.#waiting.later.length = 0
  }
}
