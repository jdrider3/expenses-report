// Starts the Go server on a database that is deleted first, so every run begins from nothing.
import { spawn, execFileSync } from 'node:child_process'
import { rmSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const backend = resolve(import.meta.dirname, '../../backend')
const bin = resolve(backend, 'bin', process.platform === 'win32' ? 'e2e-server.exe' : 'e2e-server')
const db = resolve(backend, process.env.E2E_DB ?? 'data/e2e.db')

for (const suffix of ['', '-wal', '-shm']) rmSync(db + suffix, { force: true })
mkdirSync(resolve(backend, 'data'), { recursive: true })
execFileSync('go', ['build', '-o', bin, './cmd/server'], { cwd: backend, stdio: 'inherit' })

const child = spawn(bin, ['-addr', process.env.E2E_ADDR ?? '127.0.0.1:8090', '-db', db], { cwd: backend, stdio: 'inherit' })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig))
child.on('exit', (code) => process.exit(code ?? 0))
