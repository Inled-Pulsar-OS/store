/**
 * Renderizador Markdown mínimo y seguro para READMEs y descripciones.
 *
 * Todo el texto se escapa antes de insertar ninguna etiqueta. Los enlaces solo
 * admiten http(s), mailto, anclas y rutas absolutas; las imágenes, http(s).
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url: string, base: string, images = false): string {
  const value = String(url || '').trim().replace(/&amp;/g, '&');
  if (!value) return '';
  if (/^(https?:|mailto:|#)/i.test(value)) return value;
  if (!images && /^\/(?!\/)/.test(value)) return value;
  if (!base) return '';
  try {
    const resolved = new URL(value, base);
    return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : '';
  } catch {
    return '';
  }
}

function inlineMarkdown(text: string, base: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (match, alt, url) => {
    const href = safeUrl(url, base, true);
    return href
      ? `<img src="${escapeHtml(href)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer">`
      : alt;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, url) => {
    const href = safeUrl(url, base);
    if (!href) return label;
    const external = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(href)}"${external}>${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return out;
}

/** Headings, listas, citas, código, separadores, enlaces e imágenes. */
export function renderMarkdown(source: string, base = ''): string {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  let paragraph: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let fence: string | null = null;
  let code: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      html.push(`<p>${inlineMarkdown(paragraph.join(' '), base)}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (list) {
      html.push(`</${list}>`);
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');

    if (fence) {
      if (/^```/.test(line.trim())) {
        html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
        fence = null;
        code = [];
      } else {
        code.push(raw);
      }
      continue;
    }
    if (/^```/.test(line.trim())) {
      flushParagraph();
      closeList();
      fence = line.trim().slice(3).trim();
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      // Las tablas se muestran como texto preformateado, no a medias.
      flushParagraph();
      closeList();
      html.push(`<pre class="md-table"><code>${escapeHtml(line.trim())}</code></pre>`);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      closeList();
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      closeList();
      const level = Math.min(heading[1].length, 4);
      html.push(`<h${level}>${inlineMarkdown(heading[2], base)}</h${level}>`);
      continue;
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s-*_]*$/.test(line)) {
      flushParagraph();
      closeList();
      html.push('<hr>');
      continue;
    }
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      closeList();
      html.push(`<blockquote>${inlineMarkdown(quote[1], base)}</blockquote>`);
      continue;
    }
    const unordered = line.match(/^\s*[-*+]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (unordered || ordered) {
      flushParagraph();
      const kind = unordered ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        list = kind;
        html.push(`<${kind}>`);
      }
      const content = (unordered || ordered)![1];
      const checked = content.match(/^\[([ xX])\]\s+(.*)$/);
      if (checked) {
        html.push(`<li><input type="checkbox" disabled ${checked[1] !== ' ' ? 'checked' : ''}> ${inlineMarkdown(checked[2], base)}</li>`);
      } else {
        html.push(`<li>${inlineMarkdown(content, base)}</li>`);
      }
      continue;
    }
    paragraph.push(line.trim());
  }
  if (fence) html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
  flushParagraph();
  closeList();
  return html.join('\n');
}
