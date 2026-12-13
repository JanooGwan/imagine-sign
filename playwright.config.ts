import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5197'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 2,
  use: { baseURL, contextOptions: { reducedMotion: 'reduce' } },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  snapshotPathTemplate: '{testDir}/fixtures/{projectName}-{platform}-{arg}{ext}',
  expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0.002 } },
  webServer: {
    command: 'npm run dev -w web -- --host 127.0.0.1 --port 5197 --strictPort --bypass-lock',
    url: baseURL,
  },
})
