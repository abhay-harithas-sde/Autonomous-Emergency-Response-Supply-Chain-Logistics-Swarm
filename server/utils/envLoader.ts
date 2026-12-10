import fs from 'fs';
import path from 'path';

/**
 * Parses KEY=VALUE pairs from a local .env file and populates unset process.env keys
 * without overriding platform-provided environment variables.
 */
export function loadLocalEnvFile(filePath = path.resolve('.env')): number {
  if (!fs.existsSync(filePath)) return 0;
  const content = fs.readFileSync(filePath, 'utf8');
  let loaded = 0;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = val;
      loaded += 1;
    }
  }
  return loaded;
}

if (process.env.VITEST !== 'true') {
  loadLocalEnvFile();
}
