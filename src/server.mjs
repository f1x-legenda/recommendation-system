import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const jar = '.data/gson.jar';
const checksum = 'dd0ce1b55a3ed2080cb70f9c655850cda86c206862310009dcb5e5c95265a5e0';
const valid = bytes => createHash('sha256').update(bytes).digest('hex') === checksum;

async function build() {
  await mkdir(join(cwd, '.data/classes'), { recursive: true });
  const cached = await readFile(join(cwd, jar)).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!cached || !valid(cached)) {
    const response = await fetch('https://repo.maven.apache.org/maven2/com/google/code/gson/gson/2.13.2/gson-2.13.2.jar');
    if (!response.ok) throw new Error('Gson: HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!valid(bytes)) throw new Error('Не совпала контрольная сумма Gson');
    await writeFile(join(cwd, jar), bytes);
  }
  const sources = (await readdir(join(cwd, 'src/java'))).filter(name => name.endsWith('.java'));
  const { stderr } = await promisify(execFile)('javac', ['-J-XshowSettings:properties', '--release', '17', '-encoding', 'UTF-8', '-cp', jar,
    '-d', '.data/classes', ...sources.map(name => 'src/java/' + name)], { cwd });
  // Launch the compiler's JVM directly so Windows shortcuts cannot orphan the server.
  const home = stderr.match(/^\s*java\.home = (.+)$/m)?.[1]?.trim();
  return home ? join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : 'java';
}

export async function startServer({ model, env = process.env, stdio = 'inherit' } = {}) {
  const java = await build();
  return spawn(java, ['-Xmx3g', '-Dfile.encoding=UTF-8', '-cp', ['.data/classes', jar].join(delimiter),
    'Server', ...(model ? [model] : [])], { cwd, env, stdio });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const app = await startServer();
  app.on('exit', code => { process.exitCode = code ?? 1; });
}
