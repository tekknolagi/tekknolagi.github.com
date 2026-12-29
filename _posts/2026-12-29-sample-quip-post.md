---
layout: post
title: Sample Quip Post
date: 2026-12-29
---

This is a normal blog post (`layout: post`) rendered with the global `/assets/css/quip.css` stylesheet — keeping your navbar and footer while giving the whole site the Quip look. Try comparing it against the [standalone note export](/sample-quip-note/).

## Headings, Lists, and Inline Styles

Inline styles include **bold**, *italic*, ~~strikethrough~~, `inline_code()`, and footnotes.[^post-note]

- Bullet list item one
  - Nested bullet item
- Bullet list item two

1. Ordered step one
2. Ordered step two

- [x] Global Quip stylesheet wired up
- [x] Navbar and footer styled in Quip's UI palette
- [ ] Decide on a favorite theme

## Quotes

> A standard blockquote with Quip's 4px left border.

> Pull quotes stand out with larger, lighter editorial typography.
{: .pull-quote}

## Code & Diagrams

```python
def evaluate(expr, env):
    match expr:
        case int(n):
            return n
        case str(name):
            return env[name]
```

<figure>
<svg width="280" height="64" viewBox="0 0 280 64" xmlns="http://www.w3.org/2000/svg">
  <rect x="6" y="12" width="110" height="40" rx="6" fill="#f9fafa" stroke="#3d87f5" stroke-width="1.5"/>
  <text x="61" y="37" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">_posts/*.md</text>
  <line x1="116" y1="32" x2="154" y2="32" stroke="#8d95a1" stroke-width="1.5"/>
  <rect x="156" y="12" width="116" height="40" rx="6" fill="#e7f0fe" stroke="#3d87f5" stroke-width="1.5"/>
  <text x="214" y="37" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">Static HTML</text>
</svg>
<figcaption>Sample figure inside a normal blog post</figcaption>
</figure>

---

| Feature | Standalone Note | Blog Post |
| --- | --- | --- |
| Navbar & footer | No | Yes |
| Theme switcher | `theme:` front matter | Global CSS class |
| Pull quotes & checklists | Yes | Yes |

[^post-note]: Footnote inside a regular blog post.
