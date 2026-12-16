import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ToolLink, safeHttps } from './ToolLink';

describe('ToolLink (D-153/D-161)', () => {
  it('URL https: âncora segura em nova aba', () => {
    render(<ToolLink tool="gemini" url="https://gemini.example/gem" settingsPath="C:/x/settings.json" />);
    const a = screen.getByRole('link', { name: /Abrir chat da etapa/ });
    expect(a).toHaveAttribute('href', 'https://gemini.example/gem');
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
  });
  it('sem URL ou protocolo inseguro: sem link, só dica do settings.json', () => {
    for (const url of [null, undefined, 'javascript:alert(1)', 'http://x.example']) {
      const { unmount } = render(<ToolLink tool="chatgpt" url={url} settingsPath="C:/x/settings.json" />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.getByText(/C:\/x\/settings.json/)).toBeInTheDocument();
      unmount();
    }
  });
  it('claude-code não mostra nada; safeHttps rejeita não-https', () => {
    const { container } = render(<ToolLink tool="claude-code" url="https://x.example" />);
    expect(container).toBeEmptyDOMElement();
    expect(safeHttps('ftp://x')).toBeNull();
  });
});
