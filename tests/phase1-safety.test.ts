import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const SRC_DIR = path.join(ROOT_DIR, 'src');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function collectFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const BANNED_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'hardcoded bank account 9920184719', regex: /9920184719/i },
  { label: 'Providus Bank reference', regex: /providus/i },
  { label: 'unverified escrow claim', regex: /\bescrow\b/i },
  { label: 'unverified virtual account claim', regex: /virtual account/i },
  { label: 'demo login reference', regex: /Live Portal Demo|QuickDemo|DirectDemo|Individual Demo|Corporate Demo|acmeretail|smartymetric|iSmartyShop/i },
  { label: 'sample CAC RC-1849204', regex: /RC-1849204|Acme Retail/i },
  { label: 'invented staff names', regex: /Tunde Bakare|Amina Bello|Emeka Nnamdi/i },
  { label: 'invented vessels or bills of lading', regex: /CMA CGM|Maersk|COSCO|Turkish Cargo|BL-2026/i },
  { label: 'hardcoded fake KPIs or FX rates', regex: /28,150,000|38,400,000|1,485\.00|205\.50|100% Pre-Cleared/i },
  { label: 'unverified ISO or audit score claims', regex: /ISO 9001|Audit Score/i },
  { label: 'unconfirmed country or factory hub list', regex: /\bChina\b|\bTurkey\b|\bVietnam\b|\bIndia\b|Guangdong|Foshan|Istanbul|Zhejiang|Jiangsu|Ningbo/i },
  { label: 'preloaded sample file', regex: /sample_design_spec\.pdf/i },
  { label: 'unconfirmed legal company name', regex: /BesideShop Operations Limited|BesideShop Logistics Ltd/i },
  { label: 'old placeholder email', regex: /support@besideshop\.com/i },
  { label: 'Roadkit reference', regex: /roadkit/i },
  { label: 'disallowed jargon', regex: /\boperating system\b|\btelemetry\b|\bdossier\b|\bhorizon\b|\bcorridor\b|\bRFQ\b/i },
  { label: 'conflicting 4-step or 10-step copy', regex: /10-step|4-step|four steps/i },
  { label: 'dead hash href', regex: /href="#"/i },
  { label: 'em dash', regex: /\u2014/ },
  { label: 'emoji character', regex: /[\u{10000}-\u{10FFFF}]|[\u2600-\u27BF]/u },
];

describe('Phase 1 safety and hygiene exit checks', () => {
  it('removes Roadkit bundle, extracted strings, and chunks directory', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'bundle.js'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'extracted_strings.txt'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'roadkit_chunks'))).toBe(false);
  });

  it('removes leftover Python scraping scripts from root directory', () => {
    const pyFiles = fs.readdirSync(ROOT_DIR).filter((name) => name.endsWith('.py'));
    expect(pyFiles).toEqual([]);
  });

  it('contains zero banned strings, em dashes, emojis, or mock claims in src/ and index.html', () => {
    const files = [path.join(ROOT_DIR, 'index.html'), ...collectFiles(SRC_DIR, ['.ts', '.tsx', '.css'])];
    const violations: string[] = [];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf-8');
      for (const rule of BANNED_PATTERNS) {
        if (rule.regex.test(content)) {
          violations.push(`${path.relative(ROOT_DIR, filePath)} violated [${rule.label}]`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('contains zero bank numbers, demo logins, or Roadkit strings in production dist/ build when present', () => {
    const distFiles = collectFiles(DIST_DIR, ['.html', '.js', '.css']);
    if (distFiles.length === 0) return;

    const buildPatterns = [
      /9920184719/i,
      /providus/i,
      /RC-1849204/i,
      /Live Portal Demo/i,
      /roadkit/i,
      /Tunde Bakare/i,
      /CMA CGM/i,
      /28,150,000/i,
    ];

    const violations: string[] = [];
    for (const filePath of distFiles) {
      const content = fs.readFileSync(filePath, 'utf-8');
      for (const regex of buildPatterns) {
        if (regex.test(content)) {
          violations.push(`${path.relative(ROOT_DIR, filePath)} matched ${regex}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
