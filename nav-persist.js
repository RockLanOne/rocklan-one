/* RockLan One flagship: seamless navigation so the RL1 mini player keeps
   playing while moving between pages. Internal link clicks swap the page
   content in place instead of doing a full page load. The player element
   (#rl1-mini) and its script are never replaced. Any page that relies on
   third-party embed scripts (radio widgets) still loads the classic way,
   and every failure falls back to a normal navigation. */
(function () {
  if (window.__rl1NavPersist) return;
  window.__rl1NavPersist = true;

  var cache = {};
  var scrollPos = {};
  var navigating = false;

  function isPlayerScript(el) {
    return el.tagName === 'SCRIPT' && !el.getAttribute('src') &&
      el.textContent && el.textContent.indexOf('rl1-mini-play') !== -1;
  }
  function isGtag(el) {
    var src = el.getAttribute('src') || '';
    if (src.indexOf('googletagmanager.com') !== -1) return true;
    return !src && el.textContent && el.textContent.indexOf('window.dataLayer') !== -1;
  }
  function isSelfScript(el) {
    var src = el.getAttribute('src') || '';
    return src.indexOf('nav-persist.js') !== -1;
  }
  function isJsonLd(el) {
    return (el.getAttribute('type') || '').indexOf('ld+json') !== -1;
  }
  function hasExternalEmbeds(doc) {
    var scripts = doc.querySelectorAll('script[src]');
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute('src') || '';
      if (src.indexOf('googletagmanager.com') !== -1) continue;
      if (src.indexOf('nav-persist.js') !== -1) continue;
      try {
        var u = new URL(src, location.href);
        if (u.origin !== location.origin) return true;
      } catch (e) { return true; }
    }
    return false;
  }

  function syncHead(doc) {
    document.title = doc.title;
    var i, el, match;
    // Meta description, Open Graph and Twitter tags: update or add.
    var metas = doc.head.querySelectorAll('meta[name], meta[property]');
    for (i = 0; i < metas.length; i++) {
      el = metas[i];
      var key = el.getAttribute('name') ? 'name' : 'property';
      var val = el.getAttribute(key);
      if (!val) continue;
      match = document.head.querySelector('meta[' + key + '="' + val + '"]');
      if (match) { match.setAttribute('content', el.getAttribute('content') || ''); }
      else { document.head.appendChild(document.importNode(el, true)); }
    }
    // Canonical.
    var canon = doc.head.querySelector('link[rel="canonical"]');
    var myCanon = document.head.querySelector('link[rel="canonical"]');
    if (canon && myCanon) myCanon.setAttribute('href', canon.getAttribute('href'));
    else if (canon && !myCanon) document.head.appendChild(document.importNode(canon, true));
    // JSON-LD: replace with the new page's blocks.
    var oldLd = document.head.querySelectorAll('script[type="application/ld+json"]');
    for (i = oldLd.length - 1; i >= 0; i--) oldLd[i].parentNode.removeChild(oldLd[i]);
    var newLd = doc.head.querySelectorAll('script[type="application/ld+json"]');
    for (i = 0; i < newLd.length; i++) document.head.appendChild(document.importNode(newLd[i], true));
    // Page-specific style blocks in the head: swap them out.
    var oldStyles = document.head.querySelectorAll('style');
    for (i = oldStyles.length - 1; i >= 0; i--) oldStyles[i].parentNode.removeChild(oldStyles[i]);
    var newStyles = doc.head.querySelectorAll('style');
    for (i = 0; i < newStyles.length; i++) document.head.appendChild(document.importNode(newStyles[i], true));
    // Stylesheet links: reconcile by href.
    var wanted = {};
    var newLinks = doc.head.querySelectorAll('link[rel="stylesheet"]');
    for (i = 0; i < newLinks.length; i++) wanted[newLinks[i].getAttribute('href')] = true;
    var myLinks = document.head.querySelectorAll('link[rel="stylesheet"]');
    for (i = myLinks.length - 1; i >= 0; i--) {
      if (!wanted[myLinks[i].getAttribute('href')]) myLinks[i].parentNode.removeChild(myLinks[i]);
    }
    for (i = 0; i < newLinks.length; i++) {
      if (!document.head.querySelector('link[rel="stylesheet"][href="' + newLinks[i].getAttribute('href') + '"]')) {
        document.head.appendChild(document.importNode(newLinks[i], true));
      }
    }
  }

  function runInlineScript(old) {
    var s = document.createElement('script');
    for (var i = 0; i < old.attributes.length; i++) {
      s.setAttribute(old.attributes[i].name, old.attributes[i].value);
    }
    s.textContent = old.textContent;
    document.body.appendChild(s);
  }

  function swapBody(doc) {
    var keepMini = document.getElementById('rl1-mini');
    var keepScript = null;
    var cur = document.body.querySelectorAll('script');
    var i;
    for (i = 0; i < cur.length; i++) { if (isPlayerScript(cur[i])) { keepScript = cur[i]; break; } }
    // If a stream is playing on an audio element outside the mini player
    // (the big player on the Radio page), move that element into the mini
    // player so playback survives the swap.
    if (keepMini) {
      var audios = document.querySelectorAll('audio');
      for (i = 0; i < audios.length; i++) {
        if (!audios[i].paused && !keepMini.contains(audios[i])) keepMini.appendChild(audios[i]);
      }
    }
    // Scripts to run after the swap, in the new page's document order.
    var toRun = [];
    var newScripts = doc.body.querySelectorAll('script');
    for (i = 0; i < newScripts.length; i++) {
      var ns = newScripts[i];
      if (isPlayerScript(ns) || isGtag(ns) || isSelfScript(ns) || isJsonLd(ns)) continue;
      if (ns.getAttribute('src')) continue; // external embeds never reach here
      toRun.push(ns);
    }
    // Remove everything except the player and its script.
    var children = Array.prototype.slice.call(document.body.childNodes);
    for (i = 0; i < children.length; i++) {
      if (children[i] !== keepMini && children[i] !== keepScript) {
        document.body.removeChild(children[i]);
      }
    }
    // Copy body attributes (class and friends) from the new page.
    var attrs = Array.prototype.slice.call(document.body.attributes);
    for (i = 0; i < attrs.length; i++) document.body.removeAttribute(attrs[i].name);
    for (i = 0; i < doc.body.attributes.length; i++) {
      document.body.setAttribute(doc.body.attributes[i].name, doc.body.attributes[i].value);
    }
    // Import the new content, minus the player, its script, and any script
    // (scripts are re-run separately so they execute).
    var anchor = keepMini || keepScript || null;
    var nodes = Array.prototype.slice.call(doc.body.childNodes);
    for (i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.nodeType === 1 && n.id === 'rl1-mini') continue;
      if (n.nodeType === 1 && isPlayerScript(n)) continue;
      var imported = document.importNode(n, true);
      if (imported.nodeType === 1) {
        var nested = imported.querySelectorAll ? imported.querySelectorAll('script') : [];
        for (var j = nested.length - 1; j >= 0; j--) nested[j].parentNode.removeChild(nested[j]);
        if (imported.tagName === 'SCRIPT') continue;
      }
      document.body.insertBefore(imported, anchor);
    }
    for (i = 0; i < toRun.length; i++) runInlineScript(toRun[i]);
  }

  var lastUrl = location.href;

  function navigate(url, push, restoreScroll) {
    if (navigating) return;
    navigating = true;
    lastUrl = url;
    scrollPos[location.href] = window.scrollY || 0;
    var done = function () { navigating = false; };
    var fail = function () { done(); location.href = url; };
    var useText = function (text, finalUrl) {
      try {
        var doc = new DOMParser().parseFromString(text, 'text/html');
        if (!doc.body || !doc.getElementById('rl1-mini')) { fail(); return; }
        if (hasExternalEmbeds(doc)) { fail(); return; }
        syncHead(doc);
        swapBody(doc);
        if (window.rl1RefreshShow) { try { window.rl1RefreshShow(); } catch (e) {} }
        if (push) history.pushState({ rl1: true }, '', finalUrl);
        window.scrollTo(0, restoreScroll ? (scrollPos[finalUrl] || 0) : 0);
        if (window.gtag) {
          try { window.gtag('event', 'page_view', { page_location: finalUrl, page_title: document.title }); } catch (e) {}
        }
        done();
      } catch (e) { fail(); }
    };
    if (cache[url]) { useText(cache[url], url); return; }
    fetch(url, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('bad'); return r.text().then(function (t) { return { t: t, u: r.url || url }; }); })
      .then(function (res) { cache[url] = res.t; useText(res.t, res.u); })
      .catch(fail);
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    if (a.hasAttribute('download') || (a.getAttribute('target') && a.getAttribute('target') !== '_self')) return;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#') return;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (/\.(jpe?g|png|gif|webp|svg|pdf|zip|mp3|mp4|mov|css|js|xml|txt|ico)$/i.test(url.pathname)) return;
    if (url.href === location.href) return;
    if (url.pathname === location.pathname && url.hash) return; // same-page anchor
    e.preventDefault();
    navigate(url.href, true, false);
  });

  window.addEventListener('popstate', function () {
    // A same-page anchor click (and Back or Forward between two hash
    // states of the same page) fires popstate too. Swapping the page
    // for it throws the reader back to the top, so let the browser
    // handle hash-only changes natively and scroll to the anchor.
    var prev = lastUrl;
    lastUrl = location.href;
    try {
      var a = new URL(prev);
      var b = new URL(location.href);
      if (a.pathname === b.pathname && a.search === b.search) return;
    } catch (e) {}
    navigate(location.href, false, true);
  });

  history.replaceState({ rl1: true }, '', location.href);
})();
