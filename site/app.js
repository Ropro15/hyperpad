/* ============================================================
   HyperPad — landing page behaviour
   ============================================================ */

(function () {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------------------------------------- nav */
  const nav = $('#nav');
  const navToggle = $('#navToggle');
  const navLinks = $('#navLinks');

  function onScroll() {
    if (nav) nav.classList.toggle('scrolled', window.scrollY > 16);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function closeMenu() {
    document.body.classList.remove('nav-open');
    if (navToggle) navToggle.setAttribute('aria-expanded', 'false');
  }

  if (navToggle) {
    navToggle.addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }
  if (navLinks) {
    navLinks.addEventListener('click', (e) => {
      if (e.target.closest('a')) closeMenu();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });

  /* ---------------------------------------------- reveal */
  const revealables = $$('.reveal');
  let observerHits = 0;

  function revealNow(el) {
    el.classList.add('in');
  }

  // Never leave above-the-fold content waiting on an observer callback.
  revealables.forEach((el) => {
    const box = el.getBoundingClientRect();
    if (box.top < window.innerHeight * 0.94 && box.bottom > 0) revealNow(el);
  });

  // The hide-until-revealed rules only apply once this script is actually live,
  // so a missing or broken script can never leave the page blank.
  document.documentElement.classList.add('js');

  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          observerHits += 1;
          revealNow(entry.target);
          io.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );
    revealables.forEach((el) => io.observe(el));

    // Occluded or backgrounded tabs can defer observer callbacks. If nothing
    // has fired shortly after load, show everything rather than risk a blank page.
    setTimeout(() => {
      if (observerHits) return;
      revealables.forEach((el) => {
        el.style.transition = 'none';
        revealNow(el);
      });
    }, 1200);
  } else {
    revealables.forEach(revealNow);
  }

  /* ---------------------------------------------- showcase */
  const SHOTS = {
    live: {
      title: 'LIVE PAD',
      caption: 'A complete controller, repainted at 60 fps. Hold a button and the surface answers instantly — tuned output or raw input.'
    },
    dualsense: {
      title: 'DUALSENSE EFFECTS',
      caption: 'Real HID output reports. Drive the lightbar, player LEDs, mic LED and both adaptive triggers from one panel.'
    },
    lab: {
      title: 'TEST LAB',
      caption: 'Drift scans, trigger travel, input rate and frame pacing roll up into one health score with a copyable report.'
    },
    macros: {
      title: 'MACRO RECORDER',
      caption: 'Record buttons, sticks and triggers on one timeline. Zoom, seek, loop and replay the ghost at 0.5× to 2×.'
    },
    feel: {
      title: 'FEEL LAB',
      caption: 'A live signal bench with your pad, auto patterns or manual input. Watch raw versus shaped, then tune any of the 100 points with search, an inspector and A/B bypass.'
    }
  };

  const tabs = $$('.shot-tab');
  const shots = $$('.shot');
  const caption = $('#shotCaption');
  const title = $('#shotTitle');

  function pickShot(key) {
    if (!SHOTS[key]) return;
    tabs.forEach((tab) => {
      const active = tab.dataset.target === key;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    shots.forEach((img) => {
      const active = img.dataset.shot === key;
      img.classList.toggle('is-active', active);
      img.setAttribute('aria-hidden', String(!active));
    });
    if (caption) caption.textContent = SHOTS[key].caption;
    if (title) title.textContent = SHOTS[key].title;
  }

  pickShot('live');

  tabs.forEach((tab, index) => {
    tab.tabIndex = index === 0 ? 0 : -1;
    tab.addEventListener('click', () => pickShot(tab.dataset.target));
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const dir = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + dir + tabs.length) % tabs.length];
      next.focus();
      pickShot(next.dataset.target);
    });
  });

  /* ---------------------------------------------- copy checksum */
  const copyBtn = $('#copySha');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const code = $('#sha');
      const value = code ? code.textContent.trim() : '';
      if (!value || /generated/i.test(value)) return;
      try {
        await navigator.clipboard.writeText(value);
        const label = copyBtn.querySelector('span');
        if (label) {
          const previous = label.textContent;
          label.textContent = 'COPIED';
          copyBtn.classList.add('copied');
          setTimeout(() => {
            label.textContent = previous;
            copyBtn.classList.remove('copied');
          }, 1600);
        }
      } catch (_) {
        /* clipboard blocked — leave the hash selectable */
      }
    });
  }

  /* ---------------------------------------------- feature spotlight */
  $$('.feature').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
      card.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
    });
  });

  /* ---------------------------------------------- hero parallax */
  const visual = $('.hero-visual');
  const art = $('.hero-art');
  const floatCard = $('.app-float');
  if (visual && !reduce && window.matchMedia('(min-width: 1100px)').matches) {
    let frame = 0;
    visual.addEventListener('pointermove', (e) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = visual.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        if (art) art.style.transform = `translate3d(${(-x * 14).toFixed(2)}px, ${(-y * 10).toFixed(2)}px, 0)`;
        if (floatCard) floatCard.style.transform = `rotate(${(-1.2 + x * 1.6).toFixed(2)}deg) translate3d(${(x * 10).toFixed(2)}px, ${(y * 8).toFixed(2)}px, 0)`;
      });
    });
    visual.addEventListener('pointerleave', () => {
      if (art) art.style.transform = '';
      if (floatCard) floatCard.style.transform = '';
    });
  }

  /* ---------------------------------------------- misc */
  const year = $('#year');
  if (year) year.textContent = String(new Date().getFullYear());
})();
