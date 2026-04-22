    (function () {
      'use strict';

      /* ── CURSOR ─────────────────────────────────────────────── */
      var curEl = document.getElementById('cur');
      document.addEventListener('mousemove', function (e) {
        curEl.style.left = e.clientX + 'px';
        curEl.style.top = e.clientY + 'px';
      });

      /* ── CANVAS ─────────────────────────────────────────────── */
      var cv = document.getElementById('cv');
      var ctx = cv.getContext('2d');
      var HH = 68;
      var CX = 0, CY = 0, AR = 0;
      var hexCache = null;

      function resize() {
        cv.width = window.innerWidth;
        cv.height = window.innerHeight - HH;
        CX = cv.width / 2;
        CY = cv.height / 2;
        AR = Math.min(cv.width, cv.height) * 0.41;
        hexCache = null;
        if (!gameRunning) {
          if (RAF) { cancelAnimationFrame(RAF); RAF = null; }
          idleDraw();
        }
      }
      resize();
      window.addEventListener('resize', resize);

      /* ── PERSISTENCE ─────────────────────────────────────────── */
      function loadSess() {
        try { return JSON.parse(localStorage.getItem('ad5') || '{"r":0,"b":0}'); }
        catch (e) { return { r: 0, b: 0 }; }
      }
      function saveSess() {
        try { localStorage.setItem('ad5', JSON.stringify(sess)); } catch (e) { }
        document.getElementById('SR').textContent = sess.r;
        document.getElementById('SB').textContent = sess.b;
      }
      var sess = loadSess();
      saveSess();

      /* ── AUDIO ───────────────────────────────────────────────── */
      var _ac = null;
      function getAC() {
        if (!_ac) _ac = new (window.AudioContext || window.webkitAudioContext)();
        if (_ac.state === 'suspended') _ac.resume();
        return _ac;
      }

      function tone(freq, endF, type, dur, vol, delay) {
        delay = delay || 0;
        try {
          var a = getAC(), o = a.createOscillator(), g = a.createGain();
          var t = a.currentTime + delay;
          o.type = type;
          o.frequency.setValueAtTime(freq, t);
          o.frequency.exponentialRampToValueAtTime(Math.max(endF, 0.001), t + dur);
          g.gain.setValueAtTime(vol * 0.3, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(g); g.connect(a.destination);
          o.start(t); o.stop(t + dur + 0.01);
        } catch (e) { }
      }

      function noise(dur, cut, vol, env) {
        try {
          var a = getAC();
          var buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
          var d = buf.getChannelData(0);
          for (var i = 0; i < d.length; i++)
            d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * env));
          var src = a.createBufferSource();
          var flt = a.createBiquadFilter();
          var g = a.createGain();
          src.buffer = buf; flt.type = 'lowpass'; flt.frequency.value = cut;
          g.gain.setValueAtTime(vol * 0.3, a.currentTime);
          g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
          src.connect(flt); flt.connect(g); g.connect(a.destination);
          src.start(); src.stop(a.currentTime + dur);
        } catch (e) { }
      }

      var SFX = {
        assault_rifle: function () { tone(190, 45, 'sawtooth', .09, .9); noise(.08, 500, .55, .04); },
        shotgun: function () { noise(.2, 340, 1.8, .065); tone(72, 20, 'sawtooth', .17, .9); },
        revolver: function () { tone(90, 16, 'sawtooth', .32, 2); noise(.11, 950, .8, .022); },
        smg: function () { tone(265, 62, 'square', .055, .45); },
        minigun: function () { tone(205, 48, 'sawtooth', .042, .52); },
        knife: function () { tone(2200, 560, 'sine', .13, 1.1); tone(1500, 360, 'sine', .09, .5, 0.04); },
        hit: function () { tone(640, 185, 'sine', .11, 1.3); },
        heart: function () { tone(330, 135, 'sine', .18, 1.2); noise(.05, 580, .45, .022); },
        pickup: function () { tone(470, 470, 'sine', .12, .85); tone(695, 695, 'sine', .12, .85, .07); tone(920, 920, 'sine', .12, .85, .14); },
        countdown: function () { tone(880, 880, 'sine', .1, 1.5); },
        go: function () { tone(880, 880, 'sine', .13, 1.5); tone(1100, 1100, 'sine', .15, 1.5, .11); },
        win: function () {
          tone(523, 523, 'sine', .28, 1.3); tone(659, 659, 'sine', .28, 1.3, .18);
          tone(784, 784, 'sine', .28, 1.3, .36); tone(1047, 1047, 'sine', .28, 1.3, .54);
        },
        empty: function () { tone(320, 280, 'square', .04, .6); tone(240, 200, 'square', .04, .4, .05); }
      };

      /* ── WEAPONS ─────────────────────────────────────────────── */
      var WD = {
        assault_rifle: { label: 'ASSAULT RIFLE', icon: '🔫', col: '#ffaa22', rate: 9, dmg: 1, spd: 10, spr: .07, n: 1, rcl: 2, bs: 3, life: 72, knife: false, ammo: 24 },
        shotgun: { label: 'SHOTGUN', icon: '💥', col: '#ff7700', rate: 52, dmg: 1.5, spd: 7, spr: .40, n: 7, rcl: 6, bs: 4, life: 36, knife: false, ammo: 5 },
        revolver: { label: 'REVOLVER', icon: '🔫', col: '#dd3300', rate: 58, dmg: 3, spd: 15, spr: .02, n: 1, rcl: 5, bs: 5, life: 80, knife: false, ammo: 6 },
        smg: { label: 'SMG', icon: '🔫', col: '#22ddff', rate: 4, dmg: .5, spd: 9, spr: .14, n: 1, rcl: .8, bs: 2, life: 58, knife: false, ammo: 40 },
        minigun: { label: 'MINIGUN', icon: '⚙️', col: '#ffee00', rate: 2, dmg: .25, spd: 9, spr: .24, n: 1, rcl: .4, bs: 2, life: 52, knife: false, ammo: 80 },
        knife: { label: 'COMBAT KNIFE', icon: '🔪', col: '#c8cfe0', rate: 32, dmg: 2.5, spd: 12, spr: .01, n: 1, rcl: 2.5, bs: 6, life: 88, knife: true, ammo: 3 }
      };
      var WK = Object.keys(WD);

      /* ── PARTICLES ───────────────────────────────────────────── */
      var PARTS = [];

      function spawnP(x, y, col, n, minS, maxS, opts) {
        if (!opts) opts = {};
        for (var i = 0; i < n; i++) {
          var base = (opts.angle !== undefined) ? opts.angle : Math.random() * Math.PI * 2;
          var arc = (opts.arc !== undefined) ? opts.arc : Math.PI * 2;
          var ang = base + (Math.random() - .5) * arc;
          var spd = minS + Math.random() * (maxS - minS);
          PARTS.push({
            x: x, y: y,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            col: col, life: 1,
            dec: opts.dec || (.02 + Math.random() * .032),
            r: opts.r || (1.4 + Math.random() * 3.6),
            line: !!opts.line, ang: ang, len: opts.len || 10
          });
        }
      }

      function muzzle(x, y, ang) {
        spawnP(x, y, '#fff', 3, 5, 15, { angle: ang, arc: .28, dec: .15, r: 1.5, line: true, len: 14 });
        spawnP(x, y, '#ffee44', 5, 3, 9, { angle: ang, arc: .44, dec: .13, r: 2 });
      }

      function tickParts() {
        for (var i = PARTS.length - 1; i >= 0; i--) {
          var p = PARTS[i];
          p.x += p.vx; p.y += p.vy;
          p.vx *= .89; p.vy *= .89;
          p.life -= p.dec;
          if (p.life <= 0) PARTS.splice(i, 1);
        }
      }

      function drawParts() {
        for (var i = 0; i < PARTS.length; i++) {
          var p = PARTS[i];
          var a = Math.max(0, p.life);
          ctx.save();
          ctx.globalAlpha = a;
          ctx.shadowColor = p.col; ctx.shadowBlur = 8;
          ctx.strokeStyle = ctx.fillStyle = p.col;
          if (p.line) {
            ctx.lineWidth = p.r; ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - Math.cos(p.ang) * p.len * a, p.y - Math.sin(p.ang) * p.len * a);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.1, p.r * a), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      /* ── FLOATING DAMAGE ─────────────────────────────────────── */
      function floatDmg(x, y, val, col) {
        var el = document.createElement('div');
        el.className = 'df';
        el.style.color = col;
        var br = cv.getBoundingClientRect();
        el.style.left = (br.left + x - 20) + 'px';
        el.style.top = (br.top + y - 28) + 'px';
        el.textContent = val >= 1 ? ('-' + Math.round(val) + '\u2665') : '\xb7';
        document.body.appendChild(el);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 850);
      }

      /* ── KILL FEED ───────────────────────────────────────────── */
      function killfeed(pid, wpnLabel) {
        var kf = document.getElementById('kf');
        var el = document.createElement('div');
        el.className = 'kfi ' + (pid === 0 ? 'rk' : 'bk');
        el.innerHTML = (pid === 0 ? 'P1 RED' : 'P2 BLUE') +
          ' <span style="opacity:.4">\u21af</span>' +
          ' <span style="opacity:.5;font-size:8px">' + wpnLabel + '</span>';
        kf.insertBefore(el, kf.firstChild);
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3100);
      }

      /* ── SCREEN FLASH + SHAKE ────────────────────────────────── */
      var flashEl = document.getElementById('fl');
      function doFlash(col, str) {
        flashEl.style.transition = 'none';
        flashEl.style.background = col;
        flashEl.style.opacity = String(str || 0.18);
        requestAnimationFrame(function () {
          flashEl.style.transition = 'opacity .24s ease';
          flashEl.style.opacity = '0';
        });
      }

      var shakeId = null;
      function shake(big) {
        if (shakeId) clearTimeout(shakeId);
        var mag = big ? 6 : 3;
        var dur = big ? 300 : 200;
        var start = Date.now();
        function step() {
          var t = (Date.now() - start) / dur;
          if (t >= 1) { cv.style.transform = ''; shakeId = null; return; }
          var decay = 1 - t;
          var x = (Math.random() - .5) * 2 * mag * decay;
          var y = (Math.random() - .5) * 2 * mag * decay;
          cv.style.transform = 'translate(' + x + 'px,' + y + 'px)';
          shakeId = setTimeout(step, 16);
        }
        step();
      }

      /* ── HEARTS HUD ──────────────────────────────────────────── */
      function hsvg(col) {
        return '<svg viewBox="0 0 20 18" xmlns="http://www.w3.org/2000/svg">' +
          '<path fill="' + col + '" d="M10 16.5S1 10.5 1 5.5C1 3 3 1 5.5 1' +
          'c1.74 0 3.41.81 4.5 2.09C11.09 1.81 12.76 1 14.5 1' +
          ' 17 1 19 3 19 5.5c0 5-9 11-9 11z"/></svg>';
      }

      function buildHearts(id, col) {
        var row = document.getElementById(id);
        row.innerHTML = '';
        for (var i = 0; i < 10; i++) {
          var s = document.createElement('div');
          s.className = 'hs'; s.id = id + '_' + i;
          s.innerHTML = hsvg(col);
          row.appendChild(s);
        }
      }

      function syncHearts(id, hp) {
        for (var i = 0; i < 10; i++) {
          var s = document.getElementById(id + '_' + i);
          if (s) s.classList.toggle('dead', i >= hp);
        }
      }

      function popHeart(id, idx) {
        var s = document.getElementById(id + '_' + idx);
        if (!s) return;
        s.classList.remove('pop');
        void s.offsetWidth;
        s.classList.add('pop');
      }

      function setWeaponBadge(wrapId, nameId, ammoId, wpn, ammo) {
        var wrap = document.getElementById(wrapId);
        var wi = wrap.querySelector('.wi');
        var wn = document.getElementById(nameId);
        var wa = document.getElementById(ammoId);
        if (wpn) {
          wi.textContent = WD[wpn].icon;
          wn.textContent = WD[wpn].label;
          wrap.style.color = WD[wpn].col;
          wrap.style.opacity = '.88';
          if (wa) {
            wa.textContent = ammo + '/' + WD[wpn].ammo;
            wa.classList.toggle('low', ammo <= Math.ceil(WD[wpn].ammo * 0.3));
          }
        } else {
          wi.textContent = '\u2014';
          wn.textContent = 'UNARMED';
          wrap.style.color = '';
          wrap.style.opacity = '.22';
          if (wa) { wa.textContent = ''; wa.classList.remove('low'); }
        }
      }

      /* ── INPUT ───────────────────────────────────────────────── */
      var KS = Object.create(null);
      window.addEventListener('keydown', function (e) {
        KS[e.code] = true; KS[e.key] = true;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) > -1)
          e.preventDefault();
      });
      window.addEventListener('keyup', function (e) {
        KS[e.code] = false; KS[e.key] = false;
      });

      /* ── CONSTANTS ───────────────────────────────────────────── */
      var MAX_HP = 10;
      var PR = 22;
      var PSPD = 3.5;
      var FRIC = 0.79;

      /* ── GAME STATE ──────────────────────────────────────────── */
      var G = null;
      var RAF = null;
      var gameRunning = false;

      function newGame() {
        CX = cv.width / 2; CY = cv.height / 2;
        AR = Math.min(cv.width, cv.height) * 0.41;
        PARTS.length = 0;

        G = {
          frame: 0, start: 0, running: false,
          shots: [0, 0], wpns: [new Set(), new Set()],
          spTimer: 140, spInt: 300, spawn: null,
          bullets: [],
          P: [
            {
              id: 0, name: 'PLAYER 1', col: '#ff1f40',
              hid: 'H1', wid: 'W1', nid: 'WN1', aid: 'WA1',
              x: CX - AR * .42, y: CY, vx: 0, vy: 0,
              hp: MAX_HP, acc: 0, wpn: null, ammo: 0, ft: 0, inv: 0, rx: 0, ry: 0,
              fx: 1, fy: 0, trail: [],
              up: 'KeyW', dn: 'KeyS', lt: 'KeyA', rt: 'KeyD'
            },
            {
              id: 1, name: 'PLAYER 2', col: '#00aaff',
              hid: 'H2', wid: 'W2', nid: 'WN2', aid: 'WA2',
              x: CX + AR * .42, y: CY, vx: 0, vy: 0,
              hp: MAX_HP, acc: 0, wpn: null, ammo: 0, ft: 0, inv: 0, rx: 0, ry: 0,
              fx: -1, fy: 0, trail: [],
              up: 'ArrowUp', dn: 'ArrowDown', lt: 'ArrowLeft', rt: 'ArrowRight'
            },
          ]
        };

        buildHearts('H1', '#ff1f40'); syncHearts('H1', MAX_HP);
        buildHearts('H2', '#00aaff'); syncHearts('H2', MAX_HP);
        setWeaponBadge('W1', 'WN1', 'WA1', null, 0);
        setWeaponBadge('W2', 'WN2', 'WA2', null, 0);
      }

      /* ── WEAPON SPAWN ────────────────────────────────────────── */
      function tickSpawn() {
        if (!G) return;
        G.spTimer--;
        if (G.spTimer <= 0 && !G.spawn) {
          G.spawn = { type: WK[Math.floor(Math.random() * WK.length)], rot: 0, rr: 0, pulse: 0, sc: 0 };
          G.spTimer = G.spInt;
        }
        if (!G.spawn) return;
        var sp = G.spawn;
        sp.rot += .036; sp.rr += .019;
        sp.pulse = (Math.sin(G.frame * .07) + 1) / 2;
        sp.sc = Math.min(1, sp.sc + .09);

        for (var i = 0; i < G.P.length; i++) {
          var p = G.P[i];
          var dx = p.x - CX, dy = p.y - CY;
          var threshold = PR + 36 * sp.sc;
          if (dx * dx + dy * dy < threshold * threshold) {
            p.wpn = sp.type; p.ft = 0;
            p.ammo = WD[sp.type].ammo;
            setWeaponBadge(p.wid, p.nid, p.aid, p.wpn, p.ammo);
            spawnP(CX, CY, WD[sp.type].col, 24, 2, 8, {});
            try { SFX.pickup(); } catch (e) { }
            G.spawn = null;
            G.spTimer = G.spInt;
            break;
          }
        }
      }

      function drawSpawn() {
        if (!G) return;
        if (!G.spawn) {
          if (G.spTimer < G.spInt * .35) {
            var prog = 1 - G.spTimer / (G.spInt * .35);
            ctx.save();
            ctx.globalAlpha = prog * .26;
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
            ctx.setLineDash([4, 10]);
            ctx.lineDashOffset = -G.frame * .5;
            ctx.beginPath(); ctx.arc(CX, CY, 36, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
          return;
        }
        var sp = G.spawn;
        var def = WD[sp.type];
        var r = 34 * sp.sc;

        ctx.save();
        ctx.translate(CX, CY);
        ctx.scale(sp.sc, sp.sc);

        ctx.strokeStyle = def.col + '70'; ctx.lineWidth = 1.5;
        ctx.setLineDash([7, 13]); ctx.lineDashOffset = -sp.rr * 60;
        ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);

        var grd = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.5);
        grd.addColorStop(0, def.col + '38');
        grd.addColorStop(.65, def.col + '10');
        grd.addColorStop(1, 'transparent');
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2); ctx.fill();

        ctx.save(); ctx.rotate(sp.rot);
        for (var di = 0; di < 8; di++) {
          ctx.save(); ctx.rotate(di / 8 * Math.PI * 2);
          ctx.shadowColor = def.col; ctx.shadowBlur = 7;
          ctx.fillStyle = def.col; ctx.globalAlpha = .55;
          ctx.beginPath(); ctx.arc(r * .82, 0, 2.5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        ctx.shadowColor = def.col; ctx.shadowBlur = 14 + sp.pulse * 10;
        ctx.strokeStyle = def.col; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();

        ctx.rotate(sp.rot * .35);
        ctx.font = '26px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowBlur = 22;
        ctx.fillText(def.icon, 0, 0);

        ctx.restore();

        ctx.save();
        ctx.font = '700 9px Orbitron,sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = def.col;
        ctx.globalAlpha = .55 + sp.pulse * .35;
        ctx.fillText(def.label, CX, CY + r * sp.sc + 20);
        ctx.restore();
      }

      /* ── BULLETS ─────────────────────────────────────────────── */
      function fireBullets(p) {
        var opp = G.P[1 - p.id];
        var def = WD[p.wpn];
        var ba = Math.atan2(opp.y - p.y, opp.x - p.x);
        var ox = Math.cos(ba) * (PR + 7);
        var oy = Math.sin(ba) * (PR + 7);

        for (var i = 0; i < def.n; i++) {
          var a = ba + (Math.random() - .5) * def.spr;
          G.bullets.push({
            x: p.x + ox, y: p.y + oy,
            vx: Math.cos(a) * def.spd, vy: Math.sin(a) * def.spd,
            owner: p.id, dmg: def.dmg,
            col: p.col, sz: def.bs,
            life: def.life, knife: def.knife, ang: a,
            trail: []
          });
        }
        p.rx -= Math.cos(ba) * def.rcl;
        p.ry -= Math.sin(ba) * def.rcl;
        muzzle(p.x + ox, p.y + oy, ba);
        p.fx = Math.cos(ba); p.fy = Math.sin(ba);
        try { SFX[p.wpn](); } catch (e) { }
        G.shots[p.id]++;
        G.wpns[p.id].add(p.wpn);

        // consume ammo
        p.ammo -= def.n;
        if (p.ammo <= 0) {
          // weapon depleted — drop it
          p.ammo = 0;
          var dropCol = WD[p.wpn].col;
          spawnP(p.x, p.y, dropCol, 12, 1, 5, { dec: .06 });
          try { SFX.empty(); } catch (e) { }
          p.wpn = null;
          setWeaponBadge(p.wid, p.nid, p.aid, null, 0);
        } else {
          setWeaponBadge(p.wid, p.nid, p.aid, p.wpn, p.ammo);
        }
      }

      function tickBullets() {
        if (!G) return;
        for (var i = G.bullets.length - 1; i >= 0; i--) {
          var b = G.bullets[i];
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 6) b.trail.shift();
          b.x += b.vx; b.y += b.vy;
          b.life--;

          var dx = b.x - CX, dy = b.y - CY;
          var edgeR = AR - 5;
          if (dx * dx + dy * dy > edgeR * edgeR || b.life <= 0) {
            spawnP(b.x, b.y, b.col, 4, 1, 3, { dec: .09 });
            G.bullets.splice(i, 1);
            continue;
          }

          var t = G.P[1 - b.owner];
          var tx = b.x - t.x, ty = b.y - t.y;
          var hitR = PR + b.sz;
          if (tx * tx + ty * ty < hitR * hitR && t.inv <= 0) {
            var prevFloor = Math.floor(t.acc);
            t.acc += b.dmg;
            var lost = Math.floor(t.acc) - prevFloor;

            if (lost > 0) {
              var oldHp = t.hp;
              t.hp = Math.max(0, t.hp - lost);
              t.acc -= lost;
              t.inv = 24;
              for (var h = t.hp; h < oldHp; h++) popHeart(t.hid, h);
              syncHearts(t.hid, t.hp);
              spawnP(t.x, t.y, t.col, 24, 2, 9, { dec: .026 });
              floatDmg(t.x, t.y - PR - 10, lost, t.col);
              doFlash(t.col, .12 + lost * .04);
              shake(lost >= 2);
              try { SFX.heart(); } catch (e) { }

              if (t.hp <= 0) {
                G.bullets.splice(i, 1);
                endMatch(G.P[b.owner]);
                return;
              }
            } else {
              spawnP(b.x, b.y, t.col, 8, 2, 4, { dec: .07 });
              try { SFX.hit(); } catch (e) { }
            }
            spawnP(b.x, b.y, '#fff', 5, 2, 4, { r: 1.5, dec: .14 });
            G.bullets.splice(i, 1);
          }
        }
      }

      function drawBullets() {
        if (!G) return;
        for (var bi = 0; bi < G.bullets.length; bi++) {
          var b = G.bullets[bi];
          ctx.save();
          if (b.trail.length > 1) {
            ctx.beginPath();
            ctx.moveTo(b.trail[0].x, b.trail[0].y);
            for (var ti = 0; ti < b.trail.length; ti++) ctx.lineTo(b.trail[ti].x, b.trail[ti].y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = b.col + '33'; ctx.lineWidth = b.sz * .72; ctx.lineCap = 'round';
            ctx.stroke();
          }
          if (b.knife) {
            ctx.translate(b.x, b.y); ctx.rotate(b.ang);
            ctx.shadowColor = '#aaa'; ctx.shadowBlur = 9;
            ctx.fillStyle = '#c8cfe0'; ctx.fillRect(-9, -2, 18, 4);
            ctx.fillStyle = '#666'; ctx.fillRect(-9, -2, 5, 4);
          } else {
            ctx.shadowColor = b.col; ctx.shadowBlur = 14; ctx.fillStyle = b.col;
            ctx.beginPath(); ctx.arc(b.x, b.y, b.sz, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.shadowBlur = 0;
            ctx.beginPath(); ctx.arc(b.x - b.sz * .22, b.y - b.sz * .22, b.sz * .38, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
      }

      /* ── PLAYERS ─────────────────────────────────────────────── */
      function lighten(h, a) {
        var r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
        return 'rgb(' + Math.min(255, r + a) + ',' + Math.min(255, g + a) + ',' + Math.min(255, b + a) + ')';
      }
      function darken(h, a) {
        var r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
        return 'rgb(' + Math.max(0, r - a) + ',' + Math.max(0, g - a) + ',' + Math.max(0, b - a) + ')';
      }

      function tickPlayers() {
        if (!G) return;
        for (var pi = 0; pi < G.P.length; pi++) {
          var p = G.P[pi];
          var ax = 0, ay = 0;
          if (KS[p.up]) ay -= 1;
          if (KS[p.dn]) ay += 1;
          if (KS[p.lt]) ax -= 1;
          if (KS[p.rt]) ax += 1;

          if (ax || ay) {
            var m = Math.sqrt(ax * ax + ay * ay);
            p.vx += (ax / m) * .65;
            p.vy += (ay / m) * .65;
          }
          p.vx += p.rx * .22; p.vy += p.ry * .22;
          p.rx *= .52; p.ry *= .52;
          p.vx *= FRIC; p.vy *= FRIC;

          var spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
          if (spd > PSPD) { p.vx = p.vx / spd * PSPD; p.vy = p.vy / spd * PSPD; }

          p.x += p.vx; p.y += p.vy;

          // arena boundary
          var dx = p.x - CX, dy = p.y - CY;
          var dd = Math.sqrt(dx * dx + dy * dy);
          if (dd > AR - PR) {
            var nx = dx / dd, ny = dy / dd;
            p.x = CX + nx * (AR - PR); p.y = CY + ny * (AR - PR);
            var dot = p.vx * nx + p.vy * ny;
            p.vx -= 2 * dot * nx * .52; p.vy -= 2 * dot * ny * .52;
            if (Math.abs(dot) > 1.5) spawnP(p.x, p.y, p.col, 4, 1, 3, { dec: .1 });
          }

          // player–player collision — move BOTH equally
          var o = G.P[1 - p.id];
          var cdx = p.x - o.x, cdy = p.y - o.y;
          var cd = Math.sqrt(cdx * cdx + cdy * cdy);
          var md = PR * 2 + 2;
          if (cd < md && cd > .01) {
            var push = (md - cd) / 2 + .5;
            p.x += (cdx / cd) * push; p.y += (cdy / cd) * push;
            o.x -= (cdx / cd) * push; o.y -= (cdy / cd) * push;
          }

          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > 9) p.trail.shift();

          var opp = G.P[1 - p.id];
          var fdx = opp.x - p.x, fdy = opp.y - p.y;
          var fl = Math.sqrt(fdx * fdx + fdy * fdy);
          if (fl > .01) { p.fx = fdx / fl; p.fy = fdy / fl; }

          if (p.inv > 0) p.inv--;

          if (p.wpn && --p.ft <= 0) {
            var prevWpn = p.wpn;
            fireBullets(p);
            // p.wpn may now be null (ammo depleted inside fireBullets), so use saved key
            p.ft = WD[prevWpn].rate;
          }
        }
      }

      function drawPlayers() {
        if (!G) return;
        for (var pi = 0; pi < G.P.length; pi++) {
          var p = G.P[pi];
          if (p.inv > 0 && Math.floor(G.frame / 3) % 2 === 0) continue;
          ctx.save();

          // motion trail
          for (var ti = 0; ti < p.trail.length; ti++) {
            var tr = p.trail[ti], tf = ti / p.trail.length;
            ctx.globalAlpha = tf * .18; ctx.fillStyle = p.col;
            ctx.beginPath(); ctx.arc(tr.x, tr.y, PR * tf * .6, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;

          // outer glow halo
          var hr = PR + 9 + Math.sin(G.frame * .08 + p.id) * 3;
          var hg = ctx.createRadialGradient(p.x, p.y, PR - 2, p.x, p.y, hr);
          hg.addColorStop(0, p.col + '55'); hg.addColorStop(1, 'transparent');
          ctx.fillStyle = hg;
          ctx.beginPath(); ctx.arc(p.x, p.y, hr, 0, Math.PI * 2); ctx.fill();

          // body gradient
          var bg = ctx.createRadialGradient(p.x - PR * .3, p.y - PR * .3, 1, p.x, p.y, PR);
          bg.addColorStop(0, lighten(p.col, 88));
          bg.addColorStop(.52, p.col);
          bg.addColorStop(1, darken(p.col, 58));
          ctx.shadowColor = p.col; ctx.shadowBlur = 20; ctx.fillStyle = bg;
          ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.fill();

          // rim
          ctx.strokeStyle = lighten(p.col, 48);
          ctx.lineWidth = 1.5; ctx.shadowBlur = 5; ctx.stroke();

          // specular
          ctx.globalAlpha = .3; ctx.fillStyle = '#fff'; ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.ellipse(p.x - PR * .3, p.y - PR * .32, PR * .26, PR * .15, -Math.PI / 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;

          // direction dot
          ctx.fillStyle = '#fff'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(p.x + p.fx * PR * .72, p.y + p.fy * PR * .72, 3.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }
      }

      /* ── HEX GRID ────────────────────────────────────────────── */
      function getHex() {
        if (hexCache) return hexCache;
        var hc = document.createElement('canvas');
        hc.width = cv.width; hc.height = cv.height;
        var c2 = hc.getContext('2d');
        var hs = 26, w = hs * 2, h = Math.sqrt(3) * hs;
        c2.strokeStyle = 'rgba(255,255,255,.03)'; c2.lineWidth = .7;
        for (var row = -2; row < cv.height / h + 3; row++) {
          for (var col = -2; col < cv.width / w + 3; col++) {
            var xo = (row % 2) * hs;
            var cx2 = col * w * 1.5 + xo, cy2 = row * h;
            c2.beginPath();
            for (var j = 0; j < 6; j++) {
              var a = j * Math.PI / 3;
              var hx = cx2 + hs * Math.cos(a), hy = cy2 + hs * Math.sin(a);
              if (j === 0) c2.moveTo(hx, hy); else c2.lineTo(hx, hy);
            }
            c2.closePath(); c2.stroke();
          }
        }
        hexCache = hc;
        return hc;
      }

      /* ── ARENA DRAW ──────────────────────────────────────────── */
      function drawArena() {
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.fillStyle = '#03040b';
        ctx.fillRect(0, 0, cv.width, cv.height);

        ctx.save();
        ctx.beginPath(); ctx.arc(CX, CY, AR, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(getHex(), 0, 0);

        if (G && G.P) {
          for (var pi = 0; pi < G.P.length; pi++) {
            var p = G.P[pi];
            var lg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, AR * .72);
            lg.addColorStop(0, p.col + '18'); lg.addColorStop(1, 'transparent');
            ctx.fillStyle = lg; ctx.fillRect(0, 0, cv.width, cv.height);
          }
        }

        var vg = ctx.createRadialGradient(CX, CY, AR * .18, CX, CY, AR);
        vg.addColorStop(0, 'transparent');
        vg.addColorStop(1, 'rgba(0,0,0,.62)');
        ctx.fillStyle = vg;
        ctx.beginPath(); ctx.arc(CX, CY, AR, 0, Math.PI * 2); ctx.fill();
        ctx.restore();

        [.65, .35].forEach(function (f) {
          ctx.strokeStyle = 'rgba(255,255,255,.048)'; ctx.lineWidth = .8;
          ctx.beginPath(); ctx.arc(CX, CY, AR * f, 0, Math.PI * 2); ctx.stroke();
        });

        ctx.strokeStyle = 'rgba(255,255,255,.03)'; ctx.lineWidth = .7;
        ctx.beginPath(); ctx.moveTo(CX - AR, CY); ctx.lineTo(CX + AR, CY); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(CX, CY - AR); ctx.lineTo(CX, CY + AR); ctx.stroke();

        for (var i = 0; i < 48; i++) {
          var ang = i / 48 * Math.PI * 2, main = i % 6 === 0, len = main ? 9 : 4;
          ctx.strokeStyle = main ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.07)';
          ctx.lineWidth = main ? 1.4 : .7;
          ctx.beginPath();
          ctx.moveTo(CX + Math.cos(ang) * AR, CY + Math.sin(ang) * AR);
          ctx.lineTo(CX + Math.cos(ang) * (AR - len), CY + Math.sin(ang) * (AR - len));
          ctx.stroke();
        }

        [[5, .05], [2.5, .32], [1.2, .92]].forEach(function (arr) {
          ctx.strokeStyle = 'rgba(255,255,255,' + arr[1] + ')';
          ctx.lineWidth = arr[0];
          ctx.shadowColor = 'rgba(255,255,255,.5)';
          ctx.shadowBlur = arr[0] === 1.2 ? 18 : 4;
          ctx.beginPath(); ctx.arc(CX, CY, AR, 0, Math.PI * 2); ctx.stroke();
        });
        ctx.shadowBlur = 0;
      }

      /* ── TIMER ───────────────────────────────────────────────── */
      function updateTimer() {
        var el = document.getElementById('rt');
        if (!G || !G.running) { el.textContent = ''; el.classList.remove('urg'); return; }
        var sec = Math.floor((Date.now() - G.start) / 1000);
        el.textContent = String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
        el.classList.toggle('urg', sec > 0 && sec % 60 >= 50);
      }

      /* ── GAME LOOP ───────────────────────────────────────────── */
      function loop() {
        if (!G || !G.running) return;
        G.frame++;
        tickSpawn(); tickPlayers(); tickBullets(); tickParts(); updateTimer();
        drawArena(); drawSpawn(); drawBullets(); drawParts(); drawPlayers();
        RAF = requestAnimationFrame(loop);
      }

      /* ── COUNTDOWN ───────────────────────────────────────────── */
      function startWithCountdown() {
        try { getAC(); } catch (e) { }
        if (RAF) { cancelAnimationFrame(RAF); RAF = null; }
        gameRunning = false;

        document.getElementById('ovS').classList.add('h');
        document.getElementById('ovW').classList.add('h');

        newGame();
        hexCache = null;
        drawArena();

        var cdEl = document.getElementById('cd');
        var cdN = document.getElementById('CDN');
        cdEl.classList.remove('h');

        function show(v) {
          cdN.textContent = v;
          cdN.style.animation = 'none';
          void cdN.offsetWidth;
          cdN.style.animation = '';
        }

        var n = 3;
        show(3);
        try { SFX.countdown(); } catch (e) { }

        var iv = setInterval(function () {
          n--;
          if (n > 0) {
            show(n);
            try { SFX.countdown(); } catch (e) { }
          } else if (n === 0) {
            show('GO!');
            try { SFX.go(); } catch (e) { }
          } else {
            clearInterval(iv);
            cdEl.classList.add('h');
            if (G) {
              G.running = true;
              G.start = Date.now();
              gameRunning = true;
              loop();
            }
          }
        }, 900);
      }

      /* ── END MATCH ───────────────────────────────────────────── */
      function endMatch(winner) {
        if (!G) return;

        // 1. Capture the state into "snap" variables before G is cleared
        var snapP = JSON.parse(JSON.stringify(G.P));
        var snapStart = G.start;
        var snapShots = [...G.shots];
        var snapWpns = [G.wpns[0].size, G.wpns[1].size];

        // 2. Stop the core engine
        G.running = false;
        gameRunning = false;
        if (RAF) { cancelAnimationFrame(RAF); RAF = null; }

        // Update session and UI
        if (winner.id === 0) sess.r++; else sess.b++;
        saveSess();
        killfeed(winner.id, winner.wpn ? WD[winner.wpn].label : 'UNARMED');
        doFlash(winner.col, .4);
        try { SFX.win(); } catch (e) { }

        // Victory Fireworks
        for (var i = 0; i < 8; i++) {
          setTimeout(function () {
            var a = Math.random() * Math.PI * 2, d = AR * (.15 + Math.random() * .72);
            spawnP(CX + Math.cos(a) * d, CY + Math.sin(a) * d, winner.col, 28, 2, 10, { dec: .022 });
          }, i * 115);
        }

        // 3. Victory Render Loop (Uses snapP instead of G.P)
        var ex = 0;
        function xr() {
          if (ex++ > 110) return;
          tickParts();
          drawArena();

          snapP.forEach(function(p) {
            ctx.save();
            var bg = ctx.createRadialGradient(p.x - PR * .3, p.y - PR * .3, 1, p.x, p.y, PR);
            bg.addColorStop(0, lighten(p.col, 85));
            bg.addColorStop(.55, p.col);
            bg.addColorStop(1, darken(p.col, 55));
            ctx.shadowColor = p.col; ctx.shadowBlur = 20; ctx.fillStyle = bg;
            ctx.beginPath(); ctx.arc(p.x, p.y, PR, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          });

          drawParts();
          requestAnimationFrame(xr);
        }
        requestAnimationFrame(xr);

        // 4. Final Scoreboard UI
        setTimeout(function () {
          var dur = Math.floor((Date.now() - snapStart) / 1000);
          document.getElementById('WN').textContent = winner.name;
          document.getElementById('WN').className = 'wname ' + (winner.id === 0 ? 'red' : 'blue');
          document.getElementById('WSB').textContent = (winner.id === 0 ? 'RED' : 'BLUE') + ' WINS THE ROUND';
          document.getElementById('MSH').textContent = snapShots[0] + snapShots[1];
          document.getElementById('MST').textContent = String(Math.floor(dur / 60)).padStart(2, '0') + ':' + String(dur % 60).padStart(2, '0');
          document.getElementById('MSW').textContent = snapWpns[0] + snapWpns[1];
          document.getElementById('ovW').classList.remove('h');
          updateTimer();
        }, 1750);

        // Clear the game state now that we have our snaps
        G = null;
      }

      /* ── BUTTON HANDLERS ─────────────────────────────────────── */
      document.getElementById('btnS').addEventListener('click', startWithCountdown);
      document.getElementById('btnR').addEventListener('click', function () {
        sess.r = 0; sess.b = 0;
        saveSess();
      });
      document.getElementById('btnRM').addEventListener('click', startWithCountdown);
      document.getElementById('btnMN').addEventListener('click', function () {
        document.getElementById('ovS').classList.remove('h');
        document.getElementById('ovW').classList.add('h');
        gameRunning = false;
        if (RAF) { cancelAnimationFrame(RAF); RAF = null; }
        idleDraw();
      });

      function idleDraw() {
        drawArena();
        RAF = requestAnimationFrame(idleDraw);
      }

      document.getElementById('ovS').classList.remove('h');
    })();
