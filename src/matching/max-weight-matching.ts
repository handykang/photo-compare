export interface WeightedEdge {
  readonly a: number
  readonly b: number
  readonly weight: number
}

const WEIGHT_UNIT = 1_000_000

export function maxWeightMatching(count: number, edges: readonly WeightedEdge[]): [number, number][] {
  return connectedGroups(count, edges).flatMap(({ members, edges: groupEdges }) => {
    const local = new Map(members.map((member, i) => [member, i + 1]))
    const blossom = new BlossomMatching(members.length)
    for (const { a, b, weight } of groupEdges) blossom.connect(local.get(a)!, local.get(b)!, Math.round(weight * WEIGHT_UNIT))
    return blossom.solve().map(([u, v]): [number, number] => [members[u - 1]!, members[v - 1]!])
  })
}

function connectedGroups(count: number, edges: readonly WeightedEdge[]) {
  const parent = Array.from({ length: count }, (_, i) => i)
  const rootOf = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!
    return i
  }
  for (const { a, b } of edges) parent[rootOf(a)] = rootOf(b)
  const groups = new Map<number, { members: number[]; edges: WeightedEdge[] }>()
  for (let i = 0; i < count; i++) {
    const root = rootOf(i)
    const group = groups.get(root) ?? { members: [], edges: [] }
    group.members.push(i)
    groups.set(root, group)
  }
  for (const edge of edges) groups.get(rootOf(edge.a))!.edges.push(edge)
  return [...groups.values()].filter((group) => group.edges.length > 0)
}

const FREE = -1
const OUTER = 0
const INNER = 1

class BlossomMatching {
  readonly #n: number
  readonly #stride: number
  readonly #edgeFrom: Int32Array
  readonly #edgeTo: Int32Array
  readonly #edgeWeight: Float64Array
  readonly #petalWith: Int32Array
  readonly #label: Float64Array
  readonly #match: Int32Array
  readonly #slack: Int32Array
  readonly #top: Int32Array
  readonly #parent: Int32Array
  readonly #side: Int8Array
  readonly #visited: Int32Array
  readonly #petals: number[][]
  #queue: number[] = []
  #used: number
  #visit = 0

  constructor(n: number) {
    const size = n * 2 + 2
    this.#n = n
    this.#used = n
    this.#stride = size
    this.#edgeFrom = new Int32Array(size * size)
    this.#edgeTo = new Int32Array(size * size)
    this.#edgeWeight = new Float64Array(size * size)
    this.#petalWith = new Int32Array(size * size)
    this.#label = new Float64Array(size)
    this.#match = new Int32Array(size)
    this.#slack = new Int32Array(size)
    this.#top = new Int32Array(size)
    this.#parent = new Int32Array(size)
    this.#side = new Int8Array(size)
    this.#visited = new Int32Array(size)
    this.#petals = Array.from({ length: size }, () => [])
    for (let u = 1; u <= n; u++) {
      this.#top[u] = u
      this.#petalWith[this.#at(u, u)] = u
      for (let v = 1; v <= n; v++) {
        this.#edgeFrom[this.#at(u, v)] = u
        this.#edgeTo[this.#at(u, v)] = v
      }
    }
  }

  connect(u: number, v: number, weight: number) {
    this.#edgeWeight[this.#at(u, v)] = weight
    this.#edgeWeight[this.#at(v, u)] = weight
  }

  solve(): [number, number][] {
    const heaviest = this.#edgeWeight.reduce((max, weight) => Math.max(max, weight), 0)
    this.#label.fill(heaviest, 1, this.#n + 1)
    while (this.#findAugmentation());
    const pairs: [number, number][] = []
    for (let u = 1; u <= this.#n; u++) if (this.#match[u]! > u) pairs.push([u, this.#match[u]!])
    return pairs
  }

  #at(u: number, v: number) {
    return u * this.#stride + v
  }

  #gap(edge: number) {
    const u = this.#edgeFrom[edge]!
    const v = this.#edgeTo[edge]!
    return this.#label[u]! + this.#label[v]! - this.#edgeWeight[this.#at(u, v)]! * 2
  }

  #offerSlack(u: number, x: number) {
    if (!this.#slack[x] || this.#gap(this.#at(u, x)) < this.#gap(this.#at(this.#slack[x]!, x))) this.#slack[x] = u
  }

  #resetSlack(x: number) {
    this.#slack[x] = 0
    for (let u = 1; u <= this.#n; u++) {
      if (this.#edgeWeight[this.#at(u, x)]! > 0 && this.#top[u] !== x && this.#side[this.#top[u]!] === OUTER) this.#offerSlack(u, x)
    }
  }

  #enqueue(x: number) {
    if (x <= this.#n) this.#queue.push(x)
    else for (const petal of this.#petals[x]!) this.#enqueue(petal)
  }

  #setTop(x: number, top: number) {
    this.#top[x] = top
    if (x > this.#n) for (const petal of this.#petals[x]!) this.#setTop(petal, top)
  }

  #evenPosition(blossom: number, petal: number) {
    const petals = this.#petals[blossom]!
    const position = petals.indexOf(petal)
    if (position % 2 === 0) return position
    this.#petals[blossom] = [petals[0]!, ...petals.slice(1).toReversed()]
    return petals.length - position
  }

  #setMatch(u: number, v: number) {
    const edge = this.#at(u, v)
    this.#match[u] = this.#edgeTo[edge]!
    if (u <= this.#n) return
    const entry = this.#petalWith[this.#at(u, this.#edgeFrom[edge]!)]!
    const position = this.#evenPosition(u, entry)
    const petals = this.#petals[u]!
    for (let i = 0; i < position; i++) this.#setMatch(petals[i]!, petals[i ^ 1]!)
    this.#setMatch(entry, v)
    this.#petals[u] = [...petals.slice(position), ...petals.slice(0, position)]
  }

  #augment(start: number, end: number) {
    let u = start
    let v = end
    for (;;) {
      const next = this.#top[this.#match[u]!]!
      this.#setMatch(u, v)
      if (!next) return
      const up = this.#top[this.#parent[next]!]!
      this.#setMatch(next, up)
      u = up
      v = next
    }
  }

  #commonAncestor(start: number, end: number) {
    let u = start
    let v = end
    this.#visit++
    while (u || v) {
      if (u) {
        if (this.#visited[u] === this.#visit) return u
        this.#visited[u] = this.#visit
        u = this.#top[this.#match[u]!]!
        if (u) u = this.#top[this.#parent[u]!]!
      }
      ;[u, v] = [v, u]
    }
    return 0
  }

  #climb(from: number, ancestor: number): number[] {
    const path: number[] = []
    for (let x = from; x !== ancestor; ) {
      const mate = this.#top[this.#match[x]!]!
      path.push(x, mate)
      this.#enqueue(mate)
      x = this.#top[this.#parent[mate]!]!
    }
    return path
  }

  #shrink(u: number, ancestor: number, v: number) {
    let blossom = this.#n + 1
    while (blossom <= this.#used && this.#top[blossom]) blossom++
    if (blossom > this.#used) this.#used++
    this.#label[blossom] = 0
    this.#side[blossom] = OUTER
    this.#match[blossom] = this.#match[ancestor]!
    const left = this.#climb(u, ancestor)
    const right = this.#climb(v, ancestor)
    this.#petals[blossom] = [ancestor, ...left.toReversed(), ...right]
    this.#setTop(blossom, blossom)
    for (let x = 1; x <= this.#used; x++) {
      this.#edgeWeight[this.#at(blossom, x)] = 0
      this.#edgeWeight[this.#at(x, blossom)] = 0
    }
    for (let x = 1; x <= this.#n; x++) this.#petalWith[this.#at(blossom, x)] = 0
    for (const petal of this.#petals[blossom]!) this.#inheritEdges(blossom, petal)
    this.#resetSlack(blossom)
  }

  #inheritEdges(blossom: number, petal: number) {
    for (let x = 1; x <= this.#used; x++) {
      const own = this.#at(blossom, x)
      if (this.#edgeWeight[own] === 0 || this.#gap(this.#at(petal, x)) < this.#gap(own)) {
        this.#copyEdge(this.#at(petal, x), own)
        this.#copyEdge(this.#at(x, petal), this.#at(x, blossom))
      }
    }
    for (let x = 1; x <= this.#n; x++) if (this.#petalWith[this.#at(petal, x)]) this.#petalWith[this.#at(blossom, x)] = petal
  }

  #copyEdge(from: number, to: number) {
    this.#edgeFrom[to] = this.#edgeFrom[from]!
    this.#edgeTo[to] = this.#edgeTo[from]!
    this.#edgeWeight[to] = this.#edgeWeight[from]!
  }

  #expand(blossom: number) {
    for (const petal of this.#petals[blossom]!) this.#setTop(petal, petal)
    const parent = this.#parent[blossom]!
    const entry = this.#petalWith[this.#at(blossom, this.#edgeFrom[this.#at(blossom, parent)]!)]!
    const position = this.#evenPosition(blossom, entry)
    const petals = this.#petals[blossom]!
    for (let i = 0; i < position; i += 2) {
      const inner = petals[i]!
      const outer = petals[i + 1]!
      this.#parent[inner] = this.#edgeFrom[this.#at(outer, inner)]!
      this.#side[inner] = INNER
      this.#side[outer] = OUTER
      this.#slack[inner] = 0
      this.#resetSlack(outer)
      this.#enqueue(outer)
    }
    this.#side[entry] = INNER
    this.#parent[entry] = parent
    for (const petal of petals.slice(position + 1)) {
      this.#side[petal] = FREE
      this.#resetSlack(petal)
    }
    this.#top[blossom] = 0
  }

  #followTightEdge(edge: number): boolean {
    const from = this.#edgeFrom[edge]!
    const u = this.#top[from]!
    const v = this.#top[this.#edgeTo[edge]!]!
    if (this.#side[v] === FREE) {
      this.#parent[v] = from
      this.#side[v] = INNER
      const mate = this.#top[this.#match[v]!]!
      this.#slack[v] = 0
      this.#slack[mate] = 0
      this.#side[mate] = OUTER
      this.#enqueue(mate)
      return false
    }
    if (this.#side[v] !== OUTER) return false
    const ancestor = this.#commonAncestor(u, v)
    if (ancestor) {
      this.#shrink(u, ancestor, v)
      return false
    }
    this.#augment(u, v)
    this.#augment(v, u)
    return true
  }

  #isTop(x: number) {
    return this.#top[x] === x
  }

  #findAugmentation(): boolean {
    this.#side.fill(FREE, 0, this.#used + 1)
    this.#slack.fill(0, 0, this.#used + 1)
    this.#queue = []
    for (let x = 1; x <= this.#used; x++) {
      if (!this.#isTop(x) || this.#match[x]) continue
      this.#parent[x] = 0
      this.#side[x] = OUTER
      this.#enqueue(x)
    }
    if (this.#queue.length === 0) return false
    for (;;) {
      if (this.#growTrees()) return true
      if (!this.#adjustLabels()) return false
      if (this.#followSlackEdges()) return true
      for (let b = this.#n + 1; b <= this.#used; b++) {
        if (this.#isTop(b) && this.#side[b] === INNER && this.#label[b] === 0) this.#expand(b)
      }
    }
  }

  #growTrees(): boolean {
    while (this.#queue.length > 0) {
      const u = this.#queue.shift()!
      if (this.#side[this.#top[u]!] === INNER) continue
      for (let v = 1; v <= this.#n; v++) {
        const edge = this.#at(u, v)
        if (this.#edgeWeight[edge]! <= 0 || this.#top[u] === this.#top[v]) continue
        if (this.#gap(edge) !== 0) this.#offerSlack(u, this.#top[v]!)
        else if (this.#followTightEdge(edge)) return true
      }
    }
    return false
  }

  #adjustLabels(): boolean {
    let delta = Infinity
    for (let b = this.#n + 1; b <= this.#used; b++) {
      if (this.#isTop(b) && this.#side[b] === INNER) delta = Math.min(delta, this.#label[b]! / 2)
    }
    for (let x = 1; x <= this.#used; x++) {
      if (!this.#isTop(x) || !this.#slack[x] || this.#side[x] === INNER) continue
      const gap = this.#gap(this.#at(this.#slack[x]!, x))
      delta = Math.min(delta, this.#side[x] === FREE ? gap : gap / 2)
    }
    for (let u = 1; u <= this.#n; u++) {
      const side = this.#side[this.#top[u]!]
      if (side === OUTER) {
        if (this.#label[u]! <= delta) return false
        this.#label[u]! -= delta
      } else if (side === INNER) this.#label[u]! += delta
    }
    for (let b = this.#n + 1; b <= this.#used; b++) {
      if (!this.#isTop(b)) continue
      if (this.#side[b] === OUTER) this.#label[b]! += delta * 2
      else if (this.#side[b] === INNER) this.#label[b]! -= delta * 2
    }
    return true
  }

  #followSlackEdges(): boolean {
    this.#queue = []
    for (let x = 1; x <= this.#used; x++) {
      const from = this.#slack[x]!
      if (!this.#isTop(x) || !from || this.#top[from] === x) continue
      const edge = this.#at(from, x)
      if (this.#gap(edge) === 0 && this.#followTightEdge(edge)) return true
    }
    return false
  }
}
