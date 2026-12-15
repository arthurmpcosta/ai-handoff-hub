import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const SAFE_URL = /^(https?:|mailto:|#)/i;

/**
 * Markdown seguro: conteúdo de handoff é DADO, nunca HTML executável.
 * - HTML bruto é descartado (`skipHtml`); nenhum rehype-raw.
 * - Só links http(s)/mailto/âncora; imagens não são carregadas (sem rastreio).
 */
export function MarkdownViewer({ source, className = '' }: { source: string; className?: string }) {
  return (
    <div className={`md break-anywhere text-sm leading-relaxed ${className}`}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => (SAFE_URL.test(url) ? url : '')}
        components={{
          a: ({ href, children }) =>
            href ? (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline">{children}</a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ alt }) => <span className="text-muted">[imagem: {alt || 'sem descrição'}]</span>,
          h1: ({ children }) => <h3 className="mt-4 mb-2 text-xl font-bold">{children}</h3>,
          h2: ({ children }) => <h4 className="mt-4 mb-2 text-base font-bold">{children}</h4>,
          h3: ({ children }) => <h5 className="mt-3 mb-1 font-semibold">{children}</h5>,
          p: ({ children }) => <p className="my-2">{children}</p>,
          ul: ({ children }) => <ul className="my-2 list-disc pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 list-decimal pl-5">{children}</ol>,
          pre: ({ children }) => <pre className="my-2 max-w-full overflow-x-auto whitespace-pre-wrap rounded-md bg-raised p-3 font-mono text-xs">{children}</pre>,
          code: ({ children }) => <code className="rounded-sm bg-raised px-1 font-mono text-[0.9em]">{children}</code>,
          table: ({ children }) => <div className="my-2 overflow-x-auto"><table className="min-w-full border-collapse text-xs">{children}</table></div>,
          th: ({ children }) => <th className="border border-line px-2 py-1 text-left">{children}</th>,
          td: ({ children }) => <td className="border border-line px-2 py-1">{children}</td>,
          blockquote: ({ children }) => <blockquote className="my-2 border-l-4 border-line pl-3 text-muted">{children}</blockquote>,
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
