import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MarkdownViewer } from './MarkdownViewer';

const html = (src: string) => render(<MarkdownViewer source={src} />).container;

describe('MarkdownViewer — sanitização', () => {
  it('descarta <script> e HTML bruto', () => {
    const c = html('oi <script>window.__pwn=1</script> <b onclick="x()">negrito</b>\n\n<div onmouseover="x()">d</div>');
    expect(c.querySelector('script')).toBeNull();
    expect(c.querySelector('[onclick],[onmouseover]')).toBeNull();
    expect((window as any).__pwn).toBeUndefined();
  });
  it('neutraliza links javascript:/data: e mantém http(s) com rel seguro', () => {
    const c = html('[a](javascript:alert(1)) [b](data:text/html;base64,AAAA) [c](https://exemplo.com) [d](mailto:a@b.c)');
    const hrefs = [...c.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://exemplo.com', 'mailto:a@b.c']);
    const a = c.querySelector('a')!;
    expect(a.getAttribute('rel')).toContain('noopener');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(c.textContent).toContain('a');
  });
  it('não carrega imagens (nem <img onerror>)', () => {
    const c = html('![logo](https://rastreio.example/p.png)\n\n<img src=x onerror="window.__pwn=1">');
    expect(c.querySelector('img')).toBeNull();
    expect(c.textContent).toContain('[imagem: logo]');
  });
  it('renderiza Markdown normal (títulos, listas, código, tabelas)', () => {
    const c = html('# T\n\n- a\n- b\n\n`x`\n\n| h |\n|---|\n| v |');
    expect(c.querySelectorAll('li')).toHaveLength(2);
    expect(c.querySelector('code')?.textContent).toBe('x');
    expect(c.querySelector('table')).not.toBeNull();
  });
});
