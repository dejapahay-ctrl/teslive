const { createServer } = require('node:http')
const next = require('next')
const { attachRealtime } = require('./lib/realtime')

const dev = process.argv[2] === 'dev'
const hostname = process.env.HOST || (dev ? 'localhost' : '0.0.0.0')
const port = Number.parseInt(process.env.PORT || '3001', 10)

const app = next({ dev, hostname, port })
const handle = app.getRequestHandler()

app.prepare().then(() => {
  const server = createServer((request, response) => handle(request, response))
  return attachRealtime(server, app.getUpgradeHandler()).then(() => {
    server.listen(port, hostname, () => {
      console.log(`> MPIE ${dev ? 'development' : 'production'} server listening on http://${hostname}:${port}`)
    })
  })
}).catch((error) => {
  console.error('Failed to start MPIE server:', error)
  process.exitCode = 1
})
