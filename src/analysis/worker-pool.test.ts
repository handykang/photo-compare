import { describe, expect, it, vi } from 'vitest'
import type { TaskRequest } from './protocol.ts'
import { WorkerPool, WorkerStoppedError } from './worker-pool.ts'

class FakeWorker extends EventTarget {
  readonly terminate = vi.fn()
  readonly #answer: (request: TaskRequest) => object | null

  constructor(answer: (request: TaskRequest) => object | null) {
    super()
    this.#answer = answer
  }

  postMessage(request: TaskRequest) {
    const reply = this.#answer(request)
    if (reply) queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: { ticket: request.ticket, ...reply } })))
  }
}

const poolOf = (size: number, answer: ConstructorParameters<typeof FakeWorker>[0]) => new WorkerPool(size, () => new FakeWorker(answer) as unknown as Worker)

describe('WorkerPool', () => {
  it.each([1, 3, 9])('%i개의 줄로 나눠도 모든 일을 한 번씩 한다', async (size) => {
    const pool = poolOf(size, () => ({ output: [] }))
    const done: number[] = []

    await pool.spread([1, 2, 3, 4, 5], async (item, lane) => {
      await pool.run(lane, 'scan', [])
      done.push(item)
    })

    expect(done.toSorted()).toEqual([1, 2, 3, 4, 5])
  })

  it('워커가 알린 실패를 그 일의 실패로 돌려준다', async () => {
    const pool = poolOf(1, () => ({ error: 'cannot decode' }))

    await expect(pool.run(0, 'scan', [])).rejects.toMatchObject({ message: 'cannot decode' })
  })

  it('한 번 멈춘 워커에 새 일을 맡기면 기다리지 않고 실패한다', async () => {
    const worker = new FakeWorker(() => null)
    const pool = new WorkerPool(1, () => worker as unknown as Worker)

    worker.dispatchEvent(Object.assign(new Event('error'), { message: 'load failed' }))

    await expect(pool.run(0, 'scan', [])).rejects.toBeInstanceOf(WorkerStoppedError)
  })

  it('닫으면 기다리던 일이 끝나지 않고 남아 있지 않는다', async () => {
    const pool = poolOf(1, () => null)
    const waiting = pool.run(0, 'scan', [])

    pool.close()

    await expect(waiting).rejects.toThrow()
  })
})
