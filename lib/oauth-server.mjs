// oauth-server.mjs - the "approve in your browser, come back here" step shared by the sign-in
// helpers. Starts a tiny web server on your own computer (127.0.0.1 only, nothing outside can
// reach it), prints the link to open, and waits for the platform to send you back with a code.
//
// Windows note: the first time, Windows Firewall may ask about Node. It only listens on
// 127.0.0.1, so "Cancel" or "Allow on private networks" both work.
import http from 'node:http'

/**
 * @param {object} o
 * @param {number} o.port        fixed port (must match the redirect URL you registered), or 0 for any
 * @param {string} o.path        callback path, e.g. "/callback"
 * @param {(redirectUri:string)=>string} o.authUrl   builds the consent link from the redirect URI
 * @param {(params:URLSearchParams, redirectUri:string)=>Promise<string>} o.onCode  does the exchange; returns a message for the browser
 * @param {string} [o.host]      host name to put in the redirect URI ("127.0.0.1" or "localhost")
 */
export function runLoopback({ port = 0, path = '/callback', host = '127.0.0.1', authUrl, onCode }) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, `http://${host}`)
      if (u.pathname !== path) { res.writeHead(404).end(); return }
      const err = u.searchParams.get('error')
      const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui,Segoe UI,sans-serif;padding:40px;max-width:640px"><h2>${title}</h2><p>${body}</p></body>`
      if (err) {
        res.writeHead(200, { 'content-type': 'text/html' }).end(page('Not approved', `The platform said: ${err}. Close this tab and run the command again.`))
        server.close(); reject(new Error(`sign-in was not approved: ${err} ${u.searchParams.get('error_description') || ''}`)); return
      }
      if (!u.searchParams.get('code')) { res.writeHead(200).end('waiting...'); return }
      try {
        const redirect = `http://${host}:${server.address().port}${path}`
        const msg = await onCode(u.searchParams, redirect)
        res.writeHead(200, { 'content-type': 'text/html' }).end(page('Done', `${msg}<br><br>You can close this tab and go back to the terminal.`))
        server.close(); resolve(msg)
      } catch (e) {
        res.writeHead(200, { 'content-type': 'text/html' }).end(page('Something went wrong', 'See the terminal for the details.'))
        server.close(); reject(e)
      }
    })
    server.on('error', (e) => reject(e.code === 'EADDRINUSE' ? new Error(`port ${port} is busy. Close whatever is using it, or wait a minute and try again.`) : e))
    server.listen(port, '127.0.0.1', () => {
      const redirect = `http://${host}:${server.address().port}${path}`
      console.log('\nOpen this link in your browser and approve:\n')
      console.log(authUrl(redirect))
      console.log('\nWaiting for you to approve... (Ctrl+C to cancel)')
    })
  })
}
