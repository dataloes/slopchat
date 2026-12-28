// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { floating, follow, hide, hostAfter, isOurs, onThemeChange, schemeOf, show } from './host';

const tick = () => new Promise((r) => setTimeout(r, 0)); // lets MutationObserver deliver
const msg = () => document.querySelector<HTMLElement>('#m')!;

beforeEach(() => {
  document.body.innerHTML = '<div id="m" style="display:flex">hi</div>';
});

describe('schemeOf', () => {
  it('light text means a dark surface, dark text a light one', () => {
    msg().style.color = 'rgb(236, 236, 241)';
    expect(schemeOf(msg())).toBe('dark');
    msg().style.color = 'rgb(13, 13, 13)';
    expect(schemeOf(msg())).toBe('light');
  });

  it('falls back to the system setting when the colour cannot be read', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({ color: 'oklch(0.9 0 0)' } as CSSStyleDeclaration);
    expect(schemeOf(msg())).toBe('dark');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('follow sets color-scheme on our host', () => {
    msg().style.color = 'rgb(255, 255, 255)';
    const h = hostAfter(msg(), 'badges', '');
    follow(h, msg());
    expect(h.style.colorScheme).toBe('dark');
  });
});

describe('own elements', () => {
  it('a hidden site element is not ours, and show leaves its style alone', () => {
    hide(msg());
    expect(msg().hasAttribute('data-slopchat-hidden')).toBe(true);
    expect(isOurs(msg())).toBe(false);
    expect(isOurs(msg().firstChild!)).toBe(false);
    show(msg());
    expect(msg().hasAttribute('data-slopchat-hidden')).toBe(false);
    expect(msg().getAttribute('style')).toBe('display:flex');
  });

  it('a node inside our shadow host is ours', () => {
    const h = hostAfter(msg(), 'note', '.x{}');
    const d = h.shadowRoot!.appendChild(document.createElement('div'));
    expect(isOurs(h)).toBe(true);
    expect(isOurs(d.appendChild(document.createTextNode('t')))).toBe(true);
    expect(h.shadowRoot!.querySelector('style')!.textContent).toBe('.x{}');
  });

  it('several kinds after one message are found again, not duplicated', () => {
    const a = hostAfter(msg(), 'react', '');
    const b = hostAfter(msg(), 'badges', '');
    expect(hostAfter(msg(), 'react', '')).toBe(a);
    expect(hostAfter(msg(), 'badges', '')).toBe(b);
    expect(document.body.children).toHaveLength(3);
  });

  it('floating keeps one per kind on body', () => {
    const a = floating('picker', '');
    expect(floating('picker', '')).toBe(a);
    expect(floating('notice', '')).not.toBe(a);
    expect(a.parentElement).toBe(document.body);
  });
});

describe('onThemeChange', () => {
  it('fires on a class change of html and stops when told', async () => {
    const cb = vi.fn();
    const stop = onThemeChange(cb);
    document.documentElement.setAttribute('lang', 'da'); // not a theme attribute
    await tick();
    expect(cb).not.toHaveBeenCalled();
    document.documentElement.className = 'dark';
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
    document.documentElement.className = 'light';
    await tick();
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
