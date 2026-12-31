/* ==========================================================================
   途安修车 · 公司官网交互脚本（无任何第三方依赖）
   ========================================================================== */
(function () {
  'use strict';

  var docEl = document.documentElement;
  var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;

  /* ---------- 工具函数 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---------- 页脚年份 ---------- */
  var yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- 导航：滚动态 ---------- */
  var nav = $('#nav');
  var backTop = $('#backTop');
  var progressBar = $('#scrollProgress');

  function onScroll() {
    var y = window.scrollY || window.pageYOffset || 0;
    if (nav) nav.classList.toggle('scrolled', y > 24);
    if (backTop) backTop.classList.toggle('show', y > 560);
    if (progressBar) {
      var max = docEl.scrollHeight - window.innerHeight;
      var p = max > 0 ? clamp(y / max, 0, 1) : 0;
      progressBar.style.width = (p * 100).toFixed(2) + '%';
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
    });
  }

  /* ---------- 移动端菜单 ---------- */
  var menuToggle = $('#menuToggle');
  var navLinks = $('#navLinks');
  function closeMenu() {
    if (!navLinks || !menuToggle) return;
    navLinks.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', '打开菜单');
  }
  if (menuToggle && navLinks) {
    menuToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !navLinks.classList.contains('open');
      navLinks.classList.toggle('open', open);
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    });
    $$('a', navLinks).forEach(function (a) { a.addEventListener('click', closeMenu); });
    document.addEventListener('click', function (e) {
      if (navLinks.classList.contains('open') && !navLinks.contains(e.target) && e.target !== menuToggle) closeMenu();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
  }

  /* ---------- 导航高亮当前区块 ---------- */
  var navMap = {};
  $$('#navLinks a[data-nav]').forEach(function (a) { navMap[a.getAttribute('data-nav')] = a; });
  var sections = ['products', 'knowledge', 'support', 'about', 'contact'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if ('IntersectionObserver' in window && sections.length) {
    var navObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        Object.keys(navMap).forEach(function (k) { navMap[k].classList.toggle('active', k === en.target.id); });
      });
    }, { rootMargin: '-42% 0px -52% 0px', threshold: 0 });
    sections.forEach(function (s) { navObs.observe(s); });
  }

  /* ---------- 滚动入场动画 ---------- */
  var revealEls = $$('.reveal');
  if ('IntersectionObserver' in window && !prefersReduced) {
    var revealObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          revealObs.unobserve(en.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    revealEls.forEach(function (el) { revealObs.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- 诊断知识：展开 / 收起 ---------- */
  $$('.know-toggle').forEach(function (btn) {
    var card = btn.closest ? btn.closest('.know-card') : btn.parentNode;
    if (!card) return;
    btn.addEventListener('click', function () {
      var open = card.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      btn.innerHTML = open ? '收起 <span aria-hidden="true">↑</span>' : '阅读全文 <span aria-hidden="true">↓</span>';
    });
  });

  /* ---------- Hero：CAN 总线波形画布 ---------- */
  (function initSignalCanvas() {
    var canvas = $('#signalCanvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    var hero = $('.hero');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0;
    var running = false, rafId = 0, lastT = 0;
    var t = 0;
    var offsets = [0, 97];

    // 伪随机比特序列（固定种子，加载后形态稳定）
    function makeBits(seed, len) {
      var arr = new Uint8Array(len), s = seed;
      for (var i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; arr[i] = (s >> 16) & 1; }
      return arr;
    }
    var bitsA = makeBits(7, 256);
    var bitsB = makeBits(42, 256);

    // 漂浮的十六进制报文（装饰）
    var hexPool = ['7E0 02 01 00', '7E8 06 41 00', '0x18FF50E5', '22 F1 90', '3E 00', '7F 22 31', '0x7DF', '2F 01 03', '10 0C 22 F1 90', '0x7E0', '0x7E8', '03 7F 22 31'];
    var packets = [];
    function seedPackets() {
      packets = [];
      var n = Math.max(6, Math.round(W / 230));
      for (var i = 0; i < n; i++) {
        packets.push({
          x: (i + 0.3) * (W / n) + ((i * 53) % 90),
          y: H * (0.16 + 0.62 * (((i * 37) % 100) / 100)),
          speed: 6 + ((i * 13) % 9),
          text: hexPool[i % hexPool.length],
          alpha: 0.06 + 0.07 * (((i * 29) % 100) / 100),
          size: 10 + (i % 2) * 1.5
        });
      }
    }

    function resize() {
      W = canvas.clientWidth || hero.clientWidth;
      H = canvas.clientHeight || hero.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedPackets();
    }

    function drawWave(bits, offset, baseY, amp, color, lw, bitW) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      var total = bits.length * bitW;
      for (var x = -8; x <= W + 8; x += 3) {
        var pos = (((x + offset) % total) + total) % total;
        var bi = Math.floor(pos / bitW) % bits.length;
        var y = baseY + (bits[bi] ? -amp : amp);
        if (x === -8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;
      t += dt;
      offsets[0] = (offsets[0] + 46 * dt) % 100000;
      offsets[1] = (offsets[1] + 28 * dt) % 100000;

      ctx.clearRect(0, 0, W, H);

      // 背景横向参考线
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (var gy = 40; gy < H; gy += 64) {
        ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); ctx.stroke();
      }

      // 漂浮报文
      ctx.font = '10px Consolas, "Cascadia Code", monospace';
      packets.forEach(function (p) {
        p.x += p.speed * dt;
        if (p.x > W + 120) p.x = -120;
        ctx.font = p.size + 'px Consolas, "Cascadia Code", monospace';
        ctx.fillStyle = 'rgba(210, 225, 240,' + p.alpha.toFixed(3) + ')';
        ctx.fillText(p.text, p.x, p.y);
      });

      // 通道 B：青色方波（下层）
      var yB = H * 0.78;
      var yA = H * 0.30;
      ctx.save();
      drawWave(bitsB, offsets[1], yB, 14, 'rgba(61, 214, 196, 0.30)', 1.4, 22);
      drawWave(bitsB, offsets[1] + 4000, yB + 74, 9, 'rgba(61, 214, 196, 0.16)', 1, 15);

      // 通道 A：黄色方波（上层，主信号）
      ctx.shadowColor = 'rgba(242, 214, 75, 0.55)';
      ctx.shadowBlur = 10;
      drawWave(bitsA, offsets[0], yA, 20, 'rgba(242, 214, 75, 0.44)', 1.8, 26);
      ctx.restore();
      drawWave(bitsA, offsets[0] + 5200, yA + 70, 10, 'rgba(242, 214, 75, 0.16)', 1.2, 17);

      rafId = window.requestAnimationFrame(frame);
    }

    function start() {
      if (running || prefersReduced) return;
      running = true;
      lastT = performance.now();
      rafId = window.requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
    }

    resize();
    if (prefersReduced) {
      // 静态画一帧
      ctx.clearRect(0, 0, W, H);
      drawWave(bitsB, 0, H * 0.78, 14, 'rgba(61, 214, 196, 0.26)', 1.4, 22);
      drawWave(bitsA, 0, H * 0.30, 20, 'rgba(242, 214, 75, 0.36)', 1.8, 26);
    } else {
      start();
      if ('IntersectionObserver' in window && hero) {
        new IntersectionObserver(function (entries) {
          entries.forEach(function (en) { if (en.isIntersecting) start(); else stop(); });
        }, { threshold: 0 }).observe(hero);
      }
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stop(); else start();
      });
    }

    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 150);
    });
  })();

  /* ---------- 诊断演示：终端打字动画 ---------- */
  (function initTerminal() {
    var wrap = $('#terminal');
    var codeEl = $('#termCode');
    var caret = $('#termCaret');
    if (!wrap || !codeEl) return;

    var lines = [
      { cls: 'tl-cmd', text: 'tuan-diag --system BMS --scan' },
      { cls: 'tl-dim', text: '[ 连接 ]  VCI 已接入 · CAN 500 kbit/s · 车型识别成功' },
      { cls: 'tl-info', text: '[ 读码 ]  BMS 系统：检出 1 个故障码  P0AA6 高压系统绝缘故障' },
      { cls: 'tl-dim', text: '[ 数据 ]  总电压 386.5 V · SOC 62% · SOH 96%' },
      { cls: 'tl-info', text: '[ 数据 ]  单体最高 3.987 V · 最低 3.975 V · 压差 12 mV' },
      { cls: 'tl-ok', text: '[ 结论 ]  压差正常 · 绝缘电阻 1200 MΩ' },
      { cls: 'tl-warn', text: '[ 提示 ]  已生成检测报告，可一键导出' },
      { cls: 'tl-ok', text: '✔ 诊断完成' }
    ];

    function renderAll() {
      codeEl.innerHTML = '';
      lines.forEach(function (l) {
        var s = document.createElement('span');
        s.className = 'tl ' + l.cls;
        s.textContent = l.text;
        codeEl.appendChild(s);
      });
      if (caret) caret.style.display = 'none';
    }

    if (prefersReduced) { renderAll(); return; }

    var started = false;
    function play() {
      if (started) return;
      started = true;
      var li = 0, ci = 0;
      var span = null;

      function step() {
        if (li >= lines.length) {
          window.setTimeout(function () { if (caret) caret.style.display = 'none'; }, 1600);
          return;
        }
        if (ci === 0) {
          span = document.createElement('span');
          span.className = 'tl ' + lines[li].cls;
          codeEl.appendChild(span);
        }
        var text = lines[li].text;
        ci += 1;
        span.textContent = text.slice(0, ci);
        if (ci >= text.length) {
          li += 1; ci = 0;
          window.setTimeout(step, 150 + Math.random() * 130);
        } else {
          var ch = text.charAt(ci - 1);
          var delay = lines[li].cls === 'tl-cmd' ? 28 : (ch === ' ' ? 6 : 13 + Math.random() * 14);
          window.setTimeout(step, delay);
        }
      }
      window.setTimeout(step, 420);
    }

    if ('IntersectionObserver' in window) {
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { play(); obs.disconnect(); } });
      }, { threshold: 0.3 });
      obs.observe(wrap);
    } else {
      play();
    }
  })();

  /* ---------- 诊断仪界面卡片微倾（仅精确指针设备） ---------- */
  (function initTilt() {
    var card = $('#deviceCard');
    var stage = $('.device-stage');
    if (!card || !stage || !finePointer || prefersReduced) return;
    stage.addEventListener('mousemove', function (e) {
      var r = stage.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width - 0.5;
      var py = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = 'perspective(900px) rotateY(' + (px * 12).toFixed(2) + 'deg) rotateX(' + (-py * 12).toFixed(2) + 'deg) translateZ(6px)';
    });
    stage.addEventListener('mouseleave', function () {
      card.style.transform = '';
    });
  })();

})();
