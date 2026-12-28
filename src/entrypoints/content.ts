import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import { chatgptSite } from '../adapters/chatgpt';
import { claudeSite } from '../adapters/claude';
import { fixtureSite } from '../adapters/fixture';
import { cleanCustom, CUSTOM_KEY } from '../core/custom';
import { openLedger, type Area, type Listen } from '../core/ledger';
import '../core/page.css';
import { startSession, type Session } from '../core/session';
import codes from '../core/shortcodes.json';
import { tell } from '../ui/messages';
import { glyphOf } from '../ui/picker';
import { createView } from '../ui/view';

export default defineContentScript({
  // localhost (fixture page) only when the e2e build sets WXT_E2E=1; shipped builds match the two sites only.
  matches: ['https://chatgpt.com/*', 'https://claude.ai/*', ...(import.meta.env.WXT_E2E === '1' ? ['http://localhost/*'] : [])],
  main(ctx) {
    const h = location.hostname;
    const site = h === 'chatgpt.com' ? chatgptSite : h === 'claude.ai' ? claudeSite : import.meta.env.WXT_E2E === '1' ? fixtureSite : null;
    if (!site) return;
    const area = browser.storage.local as unknown as Area;
    const listen: Listen = (cb) => {
      browser.storage.local.onChanged.addListener(cb);
      return () => browser.storage.local.onChanged.removeListener(cb);
    };
    const ledger = openLedger(site.platform, area, listen);
    let session: Session;
    const view = createView({ area, custom: () => cleanCustom(ledger.value(CUSTOM_KEY)), codes, session: () => session });
    session = startSession({ site, ledger, view, glyphOf, codes });
    ctx.onInvalidated(() => {
      session.stop();
      view.stop();
      tell({ kind: 'updated' });
    });
  },
});
