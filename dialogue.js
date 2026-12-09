/* Dialogue pages (/conversations/<name>/): listen first, then the words,
 * then two exercises made from the lines themselves.
 *
 * Audit, 9 Dec 2026: "no input above one sentence" — the course had words and
 * single sentences, never two people talking. A dialogue page is that, in
 * the order listening is learned in: the whole conversation heard with the
 * words hidden (they are in the page, blurred, for anyone who wants them and
 * for search engines), then read along, then
 *
 *   Which answer fits?  a question is played; pick the reply that fits it
 *                       (the right one and three from other dialogues)
 *   Your turn           be one of the two people: the other one's lines play,
 *                       yours are given in English; say it, then hear it and
 *                       say how it went
 *
 * The words in the lines count as met in the learning engine (window.wbLearn,
 * shell.js) once the words are shown; nothing here is a review, so nothing is
 * scheduled from it. Needs no server: everything is in the page.
 */
(function () {
  "use strict";
  var list = document.getElementById("dlg-lines");
  if (!list) return;
  var lines = [].slice.call(list.querySelectorAll(".dl"));
  if (!lines.length) return;
  var data = {};
  try { data = JSON.parse(document.getElementById("dlg-data").textContent) || {}; } catch (e) { data = {}; }
  var reveal = document.getElementById("dlg-reveal"),
      playBtn = document.getElementById("dlg-play"),
      slowBtn = document.getElementById("dlg-slow"),
      qBox = document.getElementById("dlg-q"),
      youBox = document.getElementById("dlg-you");

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function shuffle(a, seed) {
    a = a.slice(); var r = seed || 7;
    for (var i = a.length - 1; i > 0; i--) {
      r = (r * 9301 + 49297) % 233280; var j = Math.floor(r / 233280 * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ------------------------------------------------------------- sound
  var cur = null, runId = 0;
  function stop() { runId++; if (cur) { try { cur.pause(); } catch (e) {} cur = null; }
    lines.forEach(function (l) { l.classList.remove("now"); }); }
  function play(url, slow) {
    return new Promise(function (done) {
      if (!url) { setTimeout(done, 900); return; }
      var a;
      try { a = new Audio(url); } catch (e) { done(); return; }
      cur = a;
      if (slow) { try { a.playbackRate = 0.8; } catch (e) {} }
      a.onended = a.onerror = function () { done(); };
      var p = a.play();
      if (p && p.catch) p.catch(function () { done(); });
    });
  }
  function lineUrl(li, slow) {
    var s = li.querySelector(".dplay.slow");
    if (slow && s) return { url: s.getAttribute("data-play"), slowed: false };
    return { url: li.getAttribute("data-snd"), slowed: !!slow };
  }
  function playAll(slow) {
    stop();
    var my = runId, i = 0;
    (function next() {
      if (my !== runId) return;
      lines.forEach(function (l) { l.classList.remove("now"); });
      if (i >= lines.length) { opened(); return; }
      var li = lines[i++], u = lineUrl(li, slow);
      li.classList.add("now");
      play(u.url, u.slowed).then(function () { setTimeout(next, 500); });
    })();
  }
  if (playBtn) playBtn.addEventListener("click", function () { playAll(false); });
  if (slowBtn) slowBtn.addEventListener("click", function () { playAll(true); });

  // ------------------------------------------------------ the words
  var metDone = false;
  function showWords(on) {
    list.classList.toggle("hide-words", !on);
    if (reveal) {
      reveal.setAttribute("aria-pressed", on ? "true" : "false");
      reveal.textContent = on ? "Hide the words" : "Show the words";
    }
    if (on) { opened(); markMet(); }
  }
  if (reveal) reveal.addEventListener("click", function () {
    showWords(list.classList.contains("hide-words"));
  });
  function markMet() {
    if (metDone || !window.wbLearn) return;
    metDone = true;
    var seen = {};
    lines.forEach(function (li) {
      (li.getAttribute("data-dids") || "").split(/\s+/).forEach(function (d) {
        if (d && !seen[d]) { seen[d] = 1; try { window.wbLearn.met(d); } catch (e) {} }
      });
    });
  }

  // the exercises open once the conversation has been heard, or read
  var isOpen = false;
  function opened() {
    if (isOpen) return;
    isOpen = true;
    if (qBox) { qBox.hidden = false; drawQ(); }
    if (youBox) { youBox.hidden = false; drawYou(); }
  }
  // a reader with no sound, or who came back to it, need not wait
  try { if (localStorage.getItem("wb.dlg." + location.pathname)) opened(); } catch (e) {}
  function remember() { try { localStorage.setItem("wb.dlg." + location.pathname, "1"); } catch (e) {} }

  // --------------------------------------------- which answer fits?
  var qs = data.q || [], qi = 0, qRight = 0, qAsked = 0;
  function drawQ() {
    if (!qBox || !qs.length) return;
    var body = qBox.querySelector(".dqbody");
    if (qi >= qs.length) {
      body.innerHTML = '<p class="dqdone">' + qRight + " of " + qAsked + " right.</p>"
        + '<button type="button" class="dbtn" id="dq-again">Again</button>';
      document.getElementById("dq-again").onclick = function () { qi = 0; qRight = 0; qAsked = 0; drawQ(); };
      remember();
      return;
    }
    var q = qs[qi], opts = shuffle([{ o: q.right, ok: 1 }].concat(q.wrong.map(function (w) { return { o: w, ok: 0 }; })), qi * 13 + 5);
    var h = '<div class="dqask"><span class="dqn">' + (qi + 1) + " / " + qs.length + "</span> "
      + '<button type="button" class="dbtn" id="dq-hear">🔊 Hear the question</button>'
      + '<button type="button" class="dqshow" id="dq-show">show it</button>'
      + '<div class="dqtext" hidden lang="th">' + esc(q.q.text) + '<div class="st">' + esc(q.q.tr) + "</div></div></div>"
      + '<ol class="dqopts">';
    opts.forEach(function (x, n) {
      h += '<li><button type="button" class="dqopt" data-ok="' + x.ok + '"><span class="qkey">' + (n + 1) + "</span>"
        + '<span class="dqt"><span lang="th">' + esc(x.o.text) + '</span><span class="sr">' + esc(x.o.rom)
        + '</span><span class="st" hidden>' + esc(x.o.tr) + "</span></span></button></li>";
    });
    body.innerHTML = h + '</ol><div class="dqres"></div>';
    var hear = document.getElementById("dq-hear");
    hear.onclick = function () { stop(); play(q.q.say); };
    document.getElementById("dq-show").onclick = function () {
      body.querySelector(".dqtext").hidden = false; this.hidden = true; };
    if (!q.q.say) { body.querySelector(".dqtext").hidden = false; hear.hidden = true;
      document.getElementById("dq-show").hidden = true; }
    var done = false;
    [].forEach.call(body.querySelectorAll(".dqopt"), function (b) {
      b.onclick = function () {
        if (done) return; done = true; qAsked++;
        var ok = b.getAttribute("data-ok") === "1";
        if (ok) qRight++;
        b.classList.add(ok ? "ok" : "bad");
        [].forEach.call(body.querySelectorAll(".dqopt"), function (o) {
          if (o.getAttribute("data-ok") === "1") o.classList.add("ok");
          o.querySelector(".st").hidden = false;
        });
        body.querySelector(".dqtext").hidden = false;
        body.querySelector(".dqres").innerHTML = '<p class="dqv">' + (ok ? "✓ That fits." : "✗ Not that one.")
          + '</p><button type="button" class="dbtn primary" id="dq-next">Next</button>';
        document.getElementById("dq-next").onclick = function () { qi++; drawQ(); };
      };
    });
    if (qi > 0) { stop(); play(q.q.say); }
  }

  // ------------------------------------------------------ your turn
  var me = null, at = 0, said = 0;
  function person(k) { return (k === "A" ? data.a : data.b) || { name: k, gender: "" }; }
  function sign(g) { return g === "male" ? "♂" : g === "female" ? "♀" : ""; }
  function drawYou() {
    if (!youBox) return;
    var body = youBox.querySelector(".dyoubody");
    var a = person("A"), b = person("B");
    body.innerHTML = '<p>Be one of the two. The other one\'s lines play; for yours you get the English — say it in Thai, then hear it.</p>'
      + '<button type="button" class="dbtn" data-me="A">Be ' + esc(a.name) + " " + sign(a.gender) + "</button>"
      + '<button type="button" class="dbtn" data-me="B">Be ' + esc(b.name) + " " + sign(b.gender) + "</button>";
    [].forEach.call(body.querySelectorAll("[data-me]"), function (x) {
      x.onclick = function () { me = x.getAttribute("data-me"); at = 0; said = 0; step(); };
    });
  }
  function step() {
    var body = youBox.querySelector(".dyoubody");
    stop();
    if (at >= lines.length) {
      var mine = lines.filter(function (l) { return l.getAttribute("data-who") === me; }).length;
      body.innerHTML = '<p class="dqdone">You said ' + said + " of your " + mine + " lines without help.</p>"
        + '<button type="button" class="dbtn" id="dy-again">Again</button>'
        + '<button type="button" class="dbtn" id="dy-other">Be the other person</button>';
      document.getElementById("dy-again").onclick = function () { at = 0; said = 0; step(); };
      document.getElementById("dy-other").onclick = function () { me = me === "A" ? "B" : "A"; at = 0; said = 0; step(); };
      remember();
      return;
    }
    var li = lines[at], who = li.getAttribute("data-who"), p = person(who);
    var th = li.querySelector(".sx"), sr = li.querySelector(".sr"), st = li.querySelector(".st");
    var thTxt = th ? th.innerHTML : "", srTxt = sr ? sr.innerHTML : "", stTxt = st ? st.textContent : "";
    var head = '<div class="dyou-n">' + (at + 1) + " / " + lines.length + " · " + esc(p.name) + " " + sign(p.gender) + "</div>";
    if (who !== me) {
      body.innerHTML = head + '<div class="dyou-line them"><div class="sx" lang="th">' + thTxt + "</div>"
        + '<div class="sr">' + srTxt + '</div><div class="st">' + esc(stTxt) + "</div></div>"
        + '<button type="button" class="dbtn" id="dy-rep">🔊 Again</button>'
        + '<button type="button" class="dbtn primary" id="dy-go">Next ›</button>';
      play(li.getAttribute("data-snd"));
      document.getElementById("dy-rep").onclick = function () { stop(); play(li.getAttribute("data-snd")); };
      document.getElementById("dy-go").onclick = function () { at++; step(); };
      return;
    }
    body.innerHTML = head + '<div class="dyou-line mine"><div class="dyou-ask">Your line — say it in Thai:</div>'
      + '<div class="st big">' + esc(stTxt) + "</div>"
      + '<div class="dyou-ans" hidden><div class="sx" lang="th">' + thTxt + '</div><div class="sr">' + srTxt + "</div></div></div>"
      + '<button type="button" class="dbtn primary" id="dy-show">I\'ve said it — show me</button>'
      + '<span class="dyou-grade" hidden><button type="button" class="dbtn ok" id="dy-yes">✓ I said it</button>'
      + '<button type="button" class="dbtn" id="dy-no">Not quite</button></span>';
    document.getElementById("dy-show").onclick = function () {
      body.querySelector(".dyou-ans").hidden = false; this.hidden = true;
      body.querySelector(".dyou-grade").hidden = false;
      stop(); play(li.getAttribute("data-snd"));
    };
    document.getElementById("dy-yes").onclick = function () { said++; at++; step(); };
    document.getElementById("dy-no").onclick = function () { at++; step(); };
  }

  // keys: space plays the conversation, w shows the words
  document.addEventListener("keydown", function (e) {
    var t = e.target; if (t && /input|textarea|select/i.test(t.tagName)) return;
    if (e.key === "w" && reveal) { reveal.click(); }
  });
})();
