/**
 * Shared Cartoon Studio palette and idempotent style injection for Octo-Free.
 */
export const CS = {
  bg: '#1e1535',
  bgHeader: '#160f2b',
  bgItem: 'rgba(255,255,255,0.04)',
  bgItemHov: 'rgba(255,160,50,0.12)',
  orange: '#ff9f1c',
  amber: '#ffbf69',
  coral: '#ff6b6b',
  text: '#f5e6d0',
  muted: '#a08c72',
  border: 'rgba(255,160,50,0.2)',
  glow: '0 0 18px rgba(255,159,28,0.35)',
  folder: '#ffbf69',
  file: '#c9b8ff',
  submodule: '#94a3b8',
  bgHover: 'rgba(255,160,50,0.12)',
  rowBorder: 'rgba(255,160,50,0.22)',
  indent: 'rgba(255,160,50,0.18)',
  font: "'Nunito', sans-serif",
  fontHead: "'Fredoka One', 'Nunito', sans-serif",
  radius: '14px',
} as const;

const STYLE_ID = 'octo-free-styles';
const FONT_ID = 'octo-free-fonts';

/**
 * Injects Octo-Free fonts and CSS rules into `document.head` once.
 */
export function ensureOctoStyles(): void {
  if (typeof document === 'undefined' || !document.head) return;

  if (!document.getElementById(FONT_ID)) {
    const fontLink = document.createElement('link');
    fontLink.id = FONT_ID;
    fontLink.href =
      'https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;900&family=Fredoka+One&display=swap';
    fontLink.rel = 'stylesheet';
    document.head.appendChild(fontLink);
  }

  if (!document.getElementById(STYLE_ID)) {
    const styleTag = document.createElement('style');
    styleTag.id = STYLE_ID;
    styleTag.textContent = `
      #octo-free-root * { box-sizing: border-box; }
      .octo-branch-select option { background: #1e1535; }
      .octo-tree-scroll::-webkit-scrollbar { width: 5px; }
      .octo-tree-scroll::-webkit-scrollbar-track { background: transparent; }
      .octo-tree-scroll::-webkit-scrollbar-thumb { background: rgba(255,160,50,0.35); border-radius: 99px; }
      .octo-tree-scroll::-webkit-scrollbar-thumb:hover { background: rgba(255,160,50,0.6); }
      .octo-row-actions {
        display: flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        max-width: 0;
        overflow: hidden;
        opacity: 0;
        transition: opacity 0.15s ease;
      }
      .octo-tree-row:hover .octo-row-actions,
      .octo-tree-row:focus-within .octo-row-actions {
        max-width: 72px;
        opacity: 1;
      }
      .octo-action-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 1px 5px;
        border-radius: 5px;
        font-size: 10px;
        font-weight: 800;
        line-height: 1.4;
        text-decoration: none;
        cursor: pointer;
        border: 1px solid rgba(255,160,50,0.28);
        background: rgba(255,159,28,0.12);
        color: #ffbf69;
        transition: background 0.15s, color 0.15s, border-color 0.15s;
      }
      .octo-action-pill:hover,
      .octo-action-pill:focus-visible {
        background: rgba(255,159,28,0.28);
        color: #fff;
        border-color: #ff9f1c;
        outline: none;
      }
      .octo-1s-btn:hover,
      .octo-1s-btn:focus-visible {
        background: linear-gradient(135deg, #ff9f1c, #ff6b6b) !important;
        color: #fff !important;
        border-color: transparent !important;
        outline: none;
      }
      @keyframes octo-spin { to { transform: rotate(360deg); } }
      @keyframes octo-pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
      @keyframes octo-pop { 0%{transform:scale(0.8);opacity:0} 100%{transform:scale(1);opacity:1} }
    `;
    document.head.appendChild(styleTag);
  }
}
