export interface Turn { id: string | null; role: 'assistant' | 'user'; el: Element; row: Element }
export type Block = 'missing' | 'ambiguous' | 'busy' | 'draft' | 'pending' | 'composing' | 'detached';
export interface SendControl { count: number; el: HTMLButtonElement | null; enabled: boolean }
export interface Composer {
  el: HTMLElement;               // the editor
  root: Element;                 // the box around it: editor, attachments, send control
  block(own?: string): Block | null; // live read; with `own`, that exact text is not a draft
  holds(text: string): boolean;  // the editor contains exactly this text and nothing else
  write(text: string): void;     // only call right after block() returned null
  clear(text: string): boolean;  // empties the editor only when holds(text)
  control(): SendControl;        // live read, inside root only
}
export type ComposerResult = { ok: true; composer: Composer } | { ok: false; block: 'missing' | 'ambiguous' };
export interface Site {
  platform: string;
  conversationId(): string | null;
  transcript(): Element | null;
  turns(): Turn[];               // page order, both roles
  turnOf(n: Node): Turn | null;
  text(t: Turn): string;         // what the person reads, block breaks as \n, no screen-reader repeats
  prose(t: Turn): string;        // text without pre, code, blockquote
  composer(): ComposerResult;
}
export interface Target { conv: string; turnId: string; el: Element; text: string }
export type Refusal = Block | 'changing' | 'moved' | 'no-id' | 'duplicate' | 'restored' | 'unresolved' | 'elsewhere';
export type Cancel = 'moved' | 'composer' | 'control' | 'edited' | 'pending' | 'timeout';
export type Outcome =
  | { kind: 'refused'; why: Refusal }
  | { kind: 'cancelled'; why: Cancel; left: boolean } // left: our text is still in the box
  | { kind: 'attempted'; token: string; text: string };
export type Tell = Exclude<Outcome, { kind: 'attempted' }> | { kind: 'sent' } | { kind: 'no-messages' } | { kind: 'updated' } | { kind: 'storage' };
export interface BadgeItem {
  key: string; reactionId: string; from: 'you' | 'assistant'; state: 'sending' | 'sent' | 'unknown';
  remove(): void;                // local only
  resolve?: () => void;          // unknown only: the person checked and it was not sent
}
export interface View {
  entry(t: Turn, state: { enabled: boolean }): void;
  badges(t: Turn, items: BadgeItem[]): void;
  reveal(at: Element, state: { shown: boolean; toggle(): void } | null): void;
  note(t: Turn, reason: string | null): void;
  composer(el: HTMLElement | null): void;
  tell(what: Tell, at?: Turn): void;
  close(): void;                 // close any open picker
  stop(): void;                  // remove everything we added
}
