/*!
 * MathGem Experience Upgrade v1.0.0
 *  - Minimisable / dockable AI tutor that never blocks the experiment stage.
 *  - Local explanation fallback (no AI service required): numerical answers come only from
 *    the validated calculation engine or the readouts already on screen — never invented.
 *  - Accessible presentation shortcuts and small usability patches.
 */
(function () {
  'use strict';
  var doc = document;
  var S = window.MathGemScience;

  function byId(id) { return doc.getElementById(id); }
  function el(tag, cls, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  /* ---------------- AI tutor: dock / minimise ---------------- */
  function setupTutor() {
    var tutor = byId('tutor397');
    if (!tutor) {
      var chat = doc.querySelector('#workspace .chat-card');
      if (chat && chat.parentElement && !chat.parentElement.id) { tutor = el('details', ''); tutor.id = 'tutor397'; }
    }
    if (tutor && !byId('mgfTutorDock')) {
      var btn = el('button', 'mgf-dock-btn', '⤢ Dock panel'); btn.id = 'mgfTutorDock'; btn.type = 'button'; btn.title = 'Minimise or dock the AI tutor';
      (tutor.querySelector('.chat-card') || tutor).appendChild(btn);
      btn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var min = doc.body.classList.toggle('mgf-tutor-min');
        btn.textContent = min ? '⤡ Restore tutor' : '⤢ Dock panel';
        if (tutor.open != null && min) tutor.open = false;
        if (!min) { tutor.open = true; }
      });
    }
    // When opened on medium screens, dock it as a side panel instead of overlaying controls.
    var ws = byId('workspace');
    if (ws && !ws.dataset.mgfTutorPatched) {
      ws.dataset.mgfTutorPatched = '1';
      var style = doc.createElement('style');
      style.textContent = '#mg3dBotStage{pointer-events:auto} body.mgf-lab-open #mg3dBotStage{max-width:56px!important;max-height:56px!important;transform:scale(.8);bottom:14px!important;right:14px!important;opacity:.9} @media(max-width:700px){body.mgf-lab-open #mg3dBotStage{display:none!important}} body.mgf-open #mgfStage~#mg3dBotStage,body.mgf-open #mg3dBotStage{display:none!important}';
      doc.head.appendChild(style);
    }
  }

  /* ---------------- Local explanation fallback ---------------- */
  var lastQuestion = '';
  function currentContext() {
    var title = (byId('title') && byId('title').textContent || '').trim();
    var formula = (byId('formula') && byId('formula').textContent || '').trim();
    var readings = [];
    var out = byId('outputs');
    if (out) out.querySelectorAll('.out').forEach(function (o) {
      var k = o.querySelector('small'), v = o.querySelector('strong');
      if (k && v) readings.push(k.textContent.trim() + ': ' + v.textContent.trim());
    });
    if (!readings.length) {
      var ro = byId('mgfReadouts');
      if (ro) ro.querySelectorAll('.mgf-metric').forEach(function (m) { readings.push(m.querySelector('small').textContent + ': ' + m.querySelector('b').textContent); });
    }
    var detail = (byId('law397') && byId('law397').textContent || '') + ' ' + (byId('why397') && byId('why397').textContent || '');
    return { title: title, formula: formula, readings: readings.slice(0, 16), detail: detail.trim() };
  }
  function localAnswer(q) {
    q = String(q || '').toLowerCase();
    var lines = [];
    lines.push('Local MathGem tutor (no external AI service needed).');
    var ctx = currentContext();
    // Projectile flagship: use the validated engine directly when available.
    var lab = window.MathGemProjectileLab;
    if (lab && lab.getSim && (lab.state.open || /projectile/.test(ctx.title.toLowerCase()) || /projectile|range|trajectory|speed|angle|drag|spin|air/.test(q))) {
      var sim = lab.getSim();
      if (sim) {
        var explain = S.projectile.explain(sim);
        if (/why|how|formula|equation|derive|explain|drag|spin|magnus|wind|bounce|range|height|time|velocity|energy|higher|lower|increase|decrease|what/.test(q)) {
          lines.push('Projectile motion — calculated with the shared ' + (sim.model === 'ideal' ? 'ideal closed-form' : 'RK4 realistic') + ' engine:');
          lines.push(explain);
          if (/drag|air/.test(q)) lines.push('Drag acts opposite to the relative air velocity: F = −½ρCdA|v−w|(v−w). It removes energy, so range and apex normally fall below the vacuum values.');
          if (/spin|magnus/.test(q)) lines.push('The Magnus term is qualitative in this model (Cl = clamp(0.5·rω/|v|, 0, 0.6)). It is not validated for cricket seam swing or reverse swing.');
          if (/bounce|restitution|friction/.test(q)) lines.push('Bounce uses a simple textbook law: vertical speed reverses and multiplies by restitution e; friction reduces horizontal speed by μ(1+e)|v_y|.');
          lines.push('Assumptions: ' + sim.assumptions.join(' '));
          return lines.join('\n\n');
        }
      }
    }
    // Generic model: only report numbers already shown on screen.
    if (ctx.title) lines.push('Current model: ' + ctx.title);
    if (ctx.formula) lines.push('Displayed formula / relationship: ' + ctx.formula);
    if (ctx.detail) lines.push('What the model explains: ' + ctx.detail.slice(0, 420));
    if (ctx.readings.length) lines.push('Live readings from the current screen: ' + ctx.readings.slice(0, 8).join(' · '));
    lines.push('I cannot invent simulation numbers. Change a control, press Replay and read the live values, or ask about the formula shown above.');
    if (/quantum|gravity|orbit|molecule|pendulum|spring|optics|circuit|calculus|matrix|vector|integral|derivative/.test(q)) {
      lines.push('Something to try: identify the input parameter, predict the direction of change, then test it and compare with the formula. The Explain tab lists the assumptions and limits of this model.');
    }
    return lines.join('\n\n');
  }
  function setupLocalTutor() {
    var form = byId('chatForm'), messages = byId('messages'), input = byId('chatInput');
    if (!form || !messages || form.dataset.mgfLocal) return; form.dataset.mgfLocal = '1';
    // Capture the question before the legacy handler clears the input.
    doc.addEventListener('submit', function (e) { if (e.target === form && input && input.value.trim()) lastQuestion = input.value.trim(); }, true);
    doc.addEventListener('click', function (e) { if (e.target && e.target.id === 'mgSparkBtn' && input) lastQuestion = input.value.trim() || input.placeholder; }, true);
    var handled = new WeakSet();
    function markBots() {
      messages.querySelectorAll('.msg.bot').forEach(function (node) {
        if (handled.has(node)) return;
        var txt = node.textContent || '';
        if (/Unable to connect to the tutor|reply could not be displayed|took too long/i.test(txt) && lastQuestion) {
          handled.add(node);
          node.innerHTML = '';
          var wrap = doc.createElement('div'); wrap.style.whiteSpace = 'pre-wrap';
          wrap.textContent = localAnswer(lastQuestion);
          node.appendChild(wrap);
        } else if (/No answer was returned/i.test(txt) && lastQuestion) {
          handled.add(node);
          node.innerHTML = '';
          var w2 = doc.createElement('div'); w2.style.whiteSpace = 'pre-wrap'; w2.textContent = localAnswer(lastQuestion); node.appendChild(w2);
        }
      });
    }
    new MutationObserver(markBots).observe(messages, { childList: true, subtree: true, characterData: true });
    // Expose a direct local-help action so students never depend on the online service.
    if (!byId('mgLocalHelp')) {
      var b = el('button', 'mgf-btn ghost', 'Local explanation');
      b.id = 'mgLocalHelp'; b.type = 'button'; b.title = 'Explain the current model without the online AI service';
      b.style.cssText = 'margin:8px 0 0;border:1px solid rgba(140,170,230,.3);background:#0d1730;color:#cfe0fb;border-radius:9px;padding:7px 10px;font:700 11px system-ui;cursor:pointer;';
      b.addEventListener('click', function () {
        var q = (input && input.value.trim()) || 'Explain what I am observing and how the formula works';
        var node = el('div', 'msg bot'); node.style.whiteSpace = 'pre-wrap'; node.textContent = localAnswer(q);
        messages.appendChild(node); messages.scrollTop = messages.scrollHeight;
      });
      if (form.parentElement) form.parentElement.insertBefore(b, form);
    }
  }

  function boot() {
    setupTutor();
    setupLocalTutor();
    // If the workspace was rebuilt by the legacy scripts, re-apply after a short delay too.
    setTimeout(function () { setupTutor(); setupLocalTutor(); }, 1200);
    setTimeout(setupTutor, 3000);
  }
  window.MathGemUpgrade = { version: '1.0.0', localAnswer: localAnswer };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
})();
