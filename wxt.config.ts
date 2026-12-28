import { resolve } from 'node:path';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  // The browser-test build (with localhost) never lands in the shipped folder.
  outDir: process.env.WXT_E2E === '1' ? '.output-e2e' : '.output',
  zip: { includeSources: ['src', 'public', 'scripts', 'package.json', 'package-lock.json', 'tsconfig.json', 'wxt.config.ts', 'vitest.config.ts', 'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES'] },
  // The bundled emoji data's notices must travel with every build and zip.
  hooks: { 'build:publicAssets': (_, files) => { files.push({ absoluteSrc: resolve('THIRD-PARTY-NOTICES'), relativeDest: 'THIRD-PARTY-NOTICES.txt' }); } },
  // The default modulepreload polyfill calls fetch(); extension pages need none.
  vite: () => ({ build: { modulePreload: { polyfill: false } } }),
  manifest: ({ browser }) => ({
    name: 'Slopchat',
    description: 'Emoji reactions for ChatGPT and Claude. Each one is sent as a short message in your chat.',
    permissions: ['storage'],
    // Firefox MV3 needs an id to load. The data declaration is websiteContent because a reaction
    // to an older reply carries that reply's opening words to the chat provider.
    ...(browser === 'firefox' && { browser_specific_settings: { gecko: { id: 'slopchat@datalos.dk', data_collection_permissions: { required: ['websiteContent'] } } } }),
  }),
});
