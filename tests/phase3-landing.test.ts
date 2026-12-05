import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function collectSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSrcFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Phase 3 landing page structure and copy standards', () => {
  it('follows Section 10 section order in HomePage and removes redundant OperatingLayer', () => {
    const home = fs.readFileSync(path.join(ROOT, 'src/pages/public/HomePage.tsx'), 'utf-8');
    expect(home).not.toContain('OperatingLayer');
    expect(fs.existsSync(path.join(ROOT, 'src/components/OperatingLayer.tsx'))).toBe(false);

    const ordered = [
      '<Hero',
      '<ProductCatalog',
      '<HowItWorks',
      '<WhoWeServe',
      '<FeeCalculator',
      '<ComparisonTable',
      '<FaqSection',
    ];
    let prevPos = -1;
    for (const tag of ordered) {
      const pos = home.indexOf(tag);
      expect(pos).toBeGreaterThan(prevPos);
      prevPos = pos;
    }
  });

  it('uses the dark footer logo and header style plus all 8 sourcing categories with "source" copy', () => {
    const navbar = fs.readFileSync(path.join(ROOT, 'src/components/Navbar.tsx'), 'utf-8');
    expect(navbar).toContain('bg-inverse-bg');
    expect(navbar).toContain('variant="dark"');

    const hero = fs.readFileSync(path.join(ROOT, 'src/components/Hero.tsx'), 'utf-8');
    expect(hero).toContain('See what you can source');
    expect(hero).not.toMatch(/BesideShop by BesideBanq/i);
    expect(hero).not.toMatch(/\bbuy\b/i);

    const footer = fs.readFileSync(path.join(ROOT, 'src/components/Footer.tsx'), 'utf-8');
    expect(footer).toContain('BesideShop, a product of the BesideBanq group.');

    const goods = fs.readFileSync(path.join(ROOT, 'src/components/ProductCatalog.tsx'), 'utf-8');
    expect(goods).toContain('What you can source');
    expect(goods).not.toMatch(/\bWhat you can buy\b/i);
    expect(goods).not.toMatch(/Fashion & Merch/i);

    for (const cat of [
      'Heavy-Duty Machines',
      'Construction Equipment',
      'Gadget Stores',
      'Car Spare Parts',
      'Solar & Power',
      'Household Items',
      'Fashion',
      'Hospitality & Packaging',
      'Fast-Moving Consumer Goods (FMCG)',
    ]) {
      expect(goods).toContain(cat);
    }
    expect(goods).toContain('Request this');
    expect(goods).toContain('Sample product photography.');
    expect(goods).toContain('useAutoplayTabs');

    const sourcing = fs.readFileSync(path.join(ROOT, 'src/lib/sourcing.ts'), 'utf-8');
    for (const country of ['China', 'India', 'Vietnam', 'Indonesia', 'Turkey', 'Bangladesh']) {
      expect(sourcing).toContain(country);
    }
  });

  it('includes all 6 animated How It Works steps with real mobile portal preview and no visible play/pause controls', () => {
    const how = fs.readFileSync(path.join(ROOT, 'src/components/HowItWorks.tsx'), 'utf-8');
    for (const label of ['Request', 'Quote', 'Payment', 'Checks', 'Shipping', 'Delivery']) {
      expect(how).toContain(`label: '${label}'`);
    }
    expect(how).toContain('HowItWorksPhoneShowcase');
    expect(how).not.toMatch(/>\s*(Play|Pause)\s*</i);

    const phone = fs.readFileSync(
      path.join(ROOT, 'src/components/HowItWorksPhoneShowcase.tsx'),
      'utf-8'
    );
    expect(phone).toContain('Sample mobile portal preview.');
  });

  it('uses tabbed audiences with real editorial photography in WhoWeServe and animated figures in FeeCalculator', () => {
    const who = fs.readFileSync(path.join(ROOT, 'src/components/WhoWeServe.tsx'), 'utf-8');
    expect(who).toContain('role="tablist"');
    expect(who).toContain('useAutoplayTabs');
    expect(who).toContain('/images/audiences/');

    const calc = fs.readFileSync(path.join(ROOT, 'src/components/FeeCalculator.tsx'), 'utf-8');
    expect(calc).toContain('useAnimatedNumber');
  });

  it('contains zero em dashes and zero banned jargon across src/', () => {
    const files = collectSrcFiles(path.join(ROOT, 'src'));
    const bannedJargon = /\b(operating system|telemetry|dossier|horizon|corridor|RFQ)\b/i;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      expect(content, `Em dash found in ${file}`).not.toContain('\u2014');
      expect(content, `Banned jargon found in ${file}`).not.toMatch(bannedJargon);
    }
  });
});
