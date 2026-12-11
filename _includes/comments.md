<style>
#comments textarea { display: block; box-sizing: border-box; width: 100%; margin: 5px 0; }
#comments .comment { margin: 1em 0; }
#comments .meta { font-size: 0.85em; }
#comments .text { white-space: pre-wrap; overflow-wrap: anywhere; }
#comments .replies { margin-left: 0.5em; padding-left: 1em; border-left: 2px solid rgba(128, 128, 128, 0.4); }
</style>
<section id="comments"
  data-site="{{ site.url }}"
  data-page="{{ site.url }}{{ page.url }}"
  data-relays="{{ site.data.nostr.relays | jsonify | escape }}"
  data-blocked="{{ site.data.comments_blocked | jsonify | escape }}"
  data-comments="{{ site.data.comments[page.url] | jsonify | escape }}">
  <h2>Comments</h2>
  <div class="thread"></div>
  <noscript>Comments need JavaScript.</noscript>
</section>
<script type="module" src="/assets/js/comments.js"></script>
