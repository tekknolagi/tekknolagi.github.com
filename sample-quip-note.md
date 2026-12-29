---
layout: quip_note
title: Sample Quip Note Export
permalink: /sample-quip-note/
date: 2026-12-29
show_date: true
theme: atlas
---

This is a standalone **Quip-style note export** using `layout: quip_note` — no navbar, no footer, just the document canvas. It supports *italic*, **bold**, ~~strikethrough~~, `inline code`, [links](/), and footnotes.[^1]

## Typography & Quotes

> A regular blockquote sits with a crisp 4px left rule, great for quoting papers, specs, or commit messages.

> Good tools disappear while you're thinking.
{: .pull-quote}

### Lists & Checklists

- First-level bullet item
  - Nested bullet item
    - Deeply nested bullet item
- Another top-level bullet

1. Parse Markdown with Kramdown GFM
2. Edit live in the Quip frontend
3. Write clean Markdown back to disk

- [x] Headings, paragraphs, and inline formatting
- [x] Pull quotes and code blocks
- [x] Local Quip theme fonts
- [ ] Publish something fun

## Code Blocks

```ruby
def fib(n)
  return n if n < 2
  fib(n - 1) + fib(n - 2)
end
```

## Tables & Inline SVG

| Theme | Body Font | Header Font |
| --- | --- | --- |
| Modern | Neue Haas Grotesk Text | Neue Haas Grotesk Display |
| Atlas | Lyon Text | Atlas Grotesk |
| Byline | Publico Text | Publico Headline |
| Manuscript | Courier Prime | Courier Prime |

<figure>
<svg width="360" height="72" viewBox="0 0 360 72" xmlns="http://www.w3.org/2000/svg">
  <rect x="4" y="14" width="100" height="44" rx="6" fill="#f9fafa" stroke="#3d87f5" stroke-width="1.5"/>
  <text x="54" y="41" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">Markdown</text>
  <line x1="104" y1="36" x2="128" y2="36" stroke="#8d95a1" stroke-width="1.5"/>
  <rect x="130" y="14" width="100" height="44" rx="6" fill="#e7f0fe" stroke="#3d87f5" stroke-width="1.5"/>
  <text x="180" y="41" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">q Server</text>
  <line x1="230" y1="36" x2="254" y2="36" stroke="#8d95a1" stroke-width="1.5"/>
  <rect x="256" y="14" width="100" height="44" rx="6" fill="#f9fafa" stroke="#3d87f5" stroke-width="1.5"/>
  <text x="306" y="41" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">Quip UI</text>
</svg>
<figcaption>Inline SVG diagram with caption</figcaption>
</figure>

---

End of the standalone note sample.

[^1]: Footnotes render cleanly at the bottom of the page and round-trip in the editor.
