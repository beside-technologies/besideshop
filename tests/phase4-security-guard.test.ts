import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const ALLOWED_VITE_ENV_VARS = new Set([
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_TURNSTILE_SITE_KEY',
]);

function walkFiles(dir: string, exts?: RegExp): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (!exts || exts.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 4 frontend secret-leak & .env exposure guard', () => {
  it('allows ONLY public Supabase and Turnstile site-key VITE_* env vars in src/ and index.html', () => {
    const files = [
      path.join(ROOT, 'index.html'),
      ...walkFiles(path.join(ROOT, 'src'), /\.(ts|tsx|js|jsx)$/),
    ];

    const viteVarRegex = /\bVITE_[A-Z0-9_]+\b/g;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      const matches = content.match(viteVarRegex) ?? [];
      for (const match of matches) {
        expect(
          ALLOWED_VITE_ENV_VARS.has(match),
          `Disallowed frontend env var "${match}" found in ${path.relative(ROOT, file)}. Secrets must stay in Supabase Edge Functions.`
        ).toBe(true);
      }
    }
  });

  it('contains zero server secret prefixes or connection strings in src/ and compiled dist/', () => {
    const secretPatterns: Array<{ name: string; regex: RegExp }> = [
      { name: 'Supabase secret key', regex: /\bsb_secret_[A-Za-z0-9_-]{8,}/ },
      { name: 'Supabase service_role env var', regex: /\bSUPABASE_SERVICE_ROLE_KEY\b/ },
      { name: 'Cloudinary API secret', regex: /\bCLOUDINARY_API_SECRET\b/ },
      { name: 'Turnstile secret key env var', regex: /\bTURNSTILE_SECRET_KEY\b/ },
      { name: 'Cloudinary credentials URI', regex: /cloudinary:\/\/[^:\s]+:[^@\s]+@/i },
      { name: 'Resend API key', regex: /\bre_[A-Za-z0-9]{20,}\b/ },
      { name: 'Live secret key (sk_live_)', regex: /\bsk_live_[A-Za-z0-9]{12,}/ },
      { name: 'Test secret key (sk_test_)', regex: /\bsk_test_[A-Za-z0-9]{12,}/ },
      { name: 'OpenAI/provider secret key (sk-)', regex: /\bsk-[A-Za-z0-9_-]{20,}/ },
      { name: 'Postgres connection URL', regex: /\bpostgres(?:ql)?:\/\/[^\s'"]+/i },
    ];

    const filesToScan = [
      ...walkFiles(path.join(ROOT, 'src'), /\.(ts|tsx|js|jsx|css)$/),
      ...walkFiles(path.join(ROOT, 'dist'), /\.(js|css|html)$/),
    ];

    expect(filesToScan.length).toBeGreaterThan(0);

    for (const file of filesToScan) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const { name, regex } of secretPatterns) {
        expect(
          content,
          `Potential secret (${name}) leaked into ${path.relative(ROOT, file)}`
        ).not.toMatch(regex);
      }
    }
  });

  it('never places .env files inside public/ or dist/ and keeps .env gitignored', () => {
    const publicFiles = walkFiles(path.join(ROOT, 'public'));
    const distFiles = walkFiles(path.join(ROOT, 'dist'));

    for (const file of [...publicFiles, ...distFiles]) {
      const base = path.basename(file).toLowerCase();
      expect(base.startsWith('.env'), `Exposed env file found at ${file}`).toBe(false);
    }

    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf-8');
    expect(gitignore).toContain('.env');
    expect(gitignore).toContain('.env.local');
    expect(gitignore).toContain('.env.*.local');
  });
});
