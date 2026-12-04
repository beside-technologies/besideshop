import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

describe('Phase 2 brand, themes, and routing integrity', () => {
  it('provides all three BesideShop SVG logo files in public/brand/', () => {
    expect(fs.existsSync(path.join(ROOT, 'public/brand/besideshop-a-bag-light.svg'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/brand/besideshop-a-bag-dark.svg'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/brand/besideshop-a-bag-icon.svg'))).toBe(true);
  });

  it('configures favicon, Titillium Web + Red Hat Display fonts, and no-flash theme bootstrap in index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    expect(html).toContain('/brand/besideshop-a-bag-icon.svg');
    expect(html).toContain('Titillium+Web');
    expect(html).toContain('Red+Hat+Display');
    expect(html).toContain('besideshop_theme');
    expect(html).toContain('dataset.theme');
  });

  it('defines light and dark semantic tokens with BesideBanq brand colours and never uses Cyan as light text', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf-8');
    expect(css).toContain(':root {');
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain('#2A238C');
    expect(css).toContain('#5149D0');
    expect(css).toContain('#31FFFF');
    expect(css).toContain('#7234B3');
    expect(css).toContain('#1C1C1C');

    // Light root block must not assign #31FFFF to --ink, --accent, or --brand
    const lightBlock = css.split(':root[data-theme="dark"]')[0];
    expect(lightBlock).not.toMatch(/--(?:ink|accent|brand)\s*:\s*#31FFFF/i);
  });

  it('wires all required public, customer /app, and staff /admin routes in App.tsx', () => {
    const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    const requiredPaths = [
      '/how-it-works',
      '/pricing',
      '/faq',
      '/contact',
      '/terms',
      '/privacy',
      '/refund-policy',
      '/app/sign-in',
      '/app/verify',
      '/app/onboarding',
      '/app',
      'requests',
      'requests/new',
      'requests/:reference',
      'orders',
      'payments',
      'messages',
      'notifications',
      'account',
      'verification',
      '/admin',
    ];

    for (const route of requiredPaths) {
      expect(app).toContain(route);
    }
  });
});
