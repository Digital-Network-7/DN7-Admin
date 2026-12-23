import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Local developer certificate only. Do not modify the OS trust store.
export function generate(directory) {
  mkdirSync(directory, { mode: 0o700 })
  const config = join(directory, 'openssl.cnf')
  writeFileSync(
    config,
    [
      '[req]',
      'prompt = no',
      'distinguished_name = dn',
      'x509_extensions = leaf',
      '[dn]',
      'CN = admin.localhost',
      '[leaf]',
      'basicConstraints = critical,CA:FALSE',
      'extendedKeyUsage = serverAuth',
      'subjectAltName = DNS:admin.localhost',
      '',
    ].join('\n'),
    { mode: 0o600 },
  )
  const key = join(directory, 'server.key')
  execFileSync(
    'openssl',
    [
      'req',
      '-new',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-nodes',
      '-days',
      '1',
      '-config',
      config,
      '-keyout',
      key,
      '-out',
      join(directory, 'server.pem'),
    ],
    { stdio: 'ignore' },
  )
  chmodSync(key, 0o600)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('.local', { recursive: true, mode: 0o700 })
  generate('.local/tls')
}
