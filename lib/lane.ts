const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

/** A queue that lets only a few jobs through at once, with a pause between starts, so no catalogue gets hammered. */
export class Lane {
  private busy = 0
  private next = 0
  private readonly waiting: (() => void)[] = []
  private readonly most: number
  private readonly gap: number
  constructor(most: number, gap: number) { this.most = most; this.gap = gap }

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.busy >= this.most) await new Promise<void>(go => this.waiting.push(go))
    else this.busy++
    try {
      const now = Date.now(), at = Math.max(now, this.next)
      this.next = at + this.gap
      if (at > now) await wait(at - now)
      return await job()
    } finally {
      const go = this.waiting.shift()
      if (go) go(); else this.busy--
    }
  }
}

export { wait }
