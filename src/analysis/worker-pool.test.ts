import { describe, expect, it, vi } from 'vitest'
import type { PhotoFeatures } from '../matching/features.ts'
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
  it.each([1, 3, 9])('워커 %i개로 나눠도 일마다 제 결과를 받는다', async (size) => {
    const pool = poolOf(size, ({ input }) => ({ output: input }))
    const jobs = [1, 2, 3, 4, 5].map((i) => [{ a: `${i}`, b: 'x' }])

    const outputs = await Promise.all(jobs.map((job) => pool.run('scan', job)))

    expect(outputs).toEqual(jobs)
  })

  it('급한 일은 먼저 기다리던 일보다 앞서 하고, 한 워커에 두 일을 겹쳐 맡기지 않는다', async () => {
    const started: string[] = []
    const pool = poolOf(1, ({ name }) => {
      started.push(name)
      return { output: [] }
    })

    const all = [pool.run('analyze', new File([], '1')), pool.run('analyze', new File([], '2')), pool.run('scan', [], 'now')]
    const startedAtOnce = [...started]
    await Promise.all(all)

    expect(startedAtOnce).toEqual(['analyze'])
    expect(started).toEqual(['analyze', 'scan', 'analyze'])
  })

  it('모두에게 알린 내용은 차례를 기다리지 않고 모든 워커에 간다', () => {
    const told: string[] = []
    const pool = poolOf(3, ({ name }) => {
      told.push(name)
      return null
    })
    void pool.run('scan', [])

    pool.tellAll('learn', [['a', {} as PhotoFeatures]])

    expect(told).toEqual(['scan', 'learn', 'learn', 'learn'])
  })

  it('워커가 알린 실패를 그 일의 실패로 돌려준다', async () => {
    const pool = poolOf(1, () => ({ error: 'cannot decode' }))

    await expect(pool.run('scan', [])).rejects.toMatchObject({ message: 'cannot decode' })
  })

  it('한 번 멈춘 워커에 새 일을 맡기면 기다리지 않고 실패한다', async () => {
    const worker = new FakeWorker(() => null)
    const pool = new WorkerPool(1, () => worker as unknown as Worker)

    worker.dispatchEvent(Object.assign(new Event('error'), { message: 'load failed' }))

    await expect(pool.run('scan', [])).rejects.toBeInstanceOf(WorkerStoppedError)
  })

  it('닫으면 기다리던 일이 끝나지 않고 남아 있지 않는다', async () => {
    const pool = poolOf(1, () => null)
    const waiting = pool.run('scan', [])

    pool.close()

    await expect(waiting).rejects.toThrow()
  })
})
