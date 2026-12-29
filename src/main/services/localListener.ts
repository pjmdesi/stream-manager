import http from 'http'

// The one place where the app's own code opens a port (INTG-6).
//
// App rule: what the app listens on is for this PC only unless the user
// opens it. A listener started without an address takes every network
// interface, so any device on the network can reach it, and Windows
// Firewall asks the user about the app. Started here it takes the two
// addresses that mean "this PC" and nothing else. Lint bans a `.listen(`
// call anywhere else in `src`, so a later listener comes through here too.
// (The Stream Relay's listener belongs to ffmpeg: its address is decided in
// src/shared/relayGate.ts.)

/** The addresses that mean "this PC". A browser reaches `localhost` over
 *  either one, so a listener a browser comes back to takes both. */
const THIS_PC_IPV4 = '127.0.0.1'
const THIS_PC_IPV6 = '::1'

/** What a PC without IPv6 answers when asked to listen on `::1`. */
const NO_SUCH_ADDRESS = new Set(['EADDRNOTAVAIL', 'EAFNOSUPPORT'])

export interface LocalListener {
  /** Stops listening. Safe to call more than once. */
  close(): void
}

/** Starts an HTTP listener on `port` that only programs on this PC can
 *  reach, and resolves once it listens. Rejects, with nothing left
 *  listening, when the port cannot be taken (another program has it). */
export async function listenOnThisPc(port: number, handler: http.RequestListener): Promise<LocalListener> {
  const servers: http.Server[] = []
  let closed = false
  const close = (): void => {
    closed = true
    for (const server of servers.splice(0)) server.close()
  }

  const start = (host: string, optional: boolean): Promise<void> => new Promise((resolve, reject) => {
    const server = http.createServer(handler)
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (optional && err.code && NO_SUCH_ADDRESS.has(err.code)) resolve()
      else reject(err)
    })
    // eslint-disable-next-line no-restricted-syntax -- the one listener of the app's own code: both calls name an address of this PC
    server.listen(port, host, () => {
      if (closed) server.close()
      else servers.push(server)
      resolve()
    })
  })

  const results = await Promise.allSettled([start(THIS_PC_IPV4, false), start(THIS_PC_IPV6, true)])
  const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
  if (failed) {
    close()
    throw failed.reason
  }
  return { close }
}
