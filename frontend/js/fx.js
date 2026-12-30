// DailyLevel Pure JavaScript Visual & Audio FX Module
// Provides ambient shadow particles canvas + Web Audio synthesized Solo Leveling System chimes.

(function () {
  const canvas = document.getElementById('bg-particles');
  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    const particles = [];
    const COUNT = Math.min(48, Math.floor((width * height) / 28000));

    function resetParticle(p) {
      p.x = Math.random() * width;
      p.y = Math.random() * height;
      p.vx = (Math.random() - 0.5) * 0.25;
      p.vy = -0.15 - Math.random() * 0.35;
      p.size = 1 + Math.random() * 2.2;
      p.alpha = 0.2 + Math.random() * 0.45;
      p.color = Math.random() > 0.28 ? '0, 212, 255' : '157, 92, 255';
    }

    for (let i = 0; i < COUNT; i++) {
      const p = {};
      resetParticle(p);
      particles.push(p);
    }

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    function tick() {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10 || p.x < -10 || p.x > width + 10) {
          resetParticle(p);
          p.y = height + 8;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color}, ${p.alpha})`;
        ctx.shadowBlur = 8;
        ctx.shadowColor = `rgba(${p.color}, 0.6)`;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  let audioCtx = null;
  let soundEnabled = true;

  function getCtx() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(freq, duration, startOffset, type, gainPeak) {
    const c = getCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, c.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, c.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak || 0.08, c.currentTime + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(c.currentTime + startOffset);
    osc.stop(c.currentTime + startOffset + duration + 0.02);
  }

  window.DailyLevelFX = {
    setSoundEnabled(enabled) {
      soundEnabled = Boolean(enabled);
    },
    isSoundEnabled() {
      return soundEnabled;
    },
    playClick() {
      tone(780, 0.06, 0, 'triangle', 0.03);
    },
    playComplete() {
      tone(523.25, 0.14, 0, 'sine', 0.07);
      tone(659.25, 0.16, 0.08, 'sine', 0.07);
      tone(783.99, 0.24, 0.16, 'triangle', 0.08);
    },
    playLevelUp() {
      tone(440, 0.18, 0, 'triangle', 0.09);
      tone(554.37, 0.18, 0.12, 'triangle', 0.09);
      tone(659.25, 0.2, 0.24, 'triangle', 0.1);
      tone(880, 0.5, 0.36, 'sine', 0.12);
    },
    playTimerDone() {
      tone(698.46, 0.22, 0, 'sine', 0.09);
      tone(880, 0.22, 0.22, 'sine', 0.09);
      tone(1046.5, 0.36, 0.44, 'triangle', 0.1);
    },
    playAlert() {
      tone(320, 0.16, 0, 'sawtooth', 0.05);
      tone(260, 0.22, 0.14, 'sawtooth', 0.05);
    },
  };
})();
