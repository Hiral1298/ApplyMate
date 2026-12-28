import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Makes the landing page screenshots (public/landing/*.webp) from the real app
// and the fake backend, with sample jobs only:
//   npx playwright test -c playwright.screenshots.config.ts
export default defineConfig({ ...base, testDir: './scripts', testMatch: 'landing-screenshots.spec.ts' });
