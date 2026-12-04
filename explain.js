// ChemVerse — Explain Mode Utility
// Tools call ChemExplain.register(selectorOrElement, title, html). When Explain is on,
// registered elements show a tooltip on hover, on keyboard focus and on tap.
const ChemExplain = (function () {
    'use strict';

    const TOOLTIP_ID = 'chem-tooltip';
    let isActive = false;
    let tooltipEl = null;
    let toggleBtn = null;
    let current = null;          // element whose tooltip is showing
    const items = new Map();     // element -> { title, content }
    const addedTabindex = new Set();

    function prefs() {
        return (window.ChemVerse && window.ChemVerse.prefs) || null;
    }

    function init() {
        if (document.getElementById('explain-toggle')) return;

        // Inject CSS if not present
        if (!document.querySelector('link[href*="explain.css"]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = 'explain.css';
            document.head.appendChild(link);
        }

        // Toggle: a real button
        toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.id = 'explain-toggle';
        toggleBtn.className = 'explain-toggle';
        toggleBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 11.5h5M6.2 13.5h3.6M8 2a4 4 0 0 0-2.3 7.3c.4.3.6.7.6 1.2h3.4c0-.5.2-.9.6-1.2A4 4 0 0 0 8 2z"/></svg><span>Explain</span>';
        toggleBtn.setAttribute('aria-pressed', 'false');
        toggleBtn.setAttribute('aria-label', 'Explain mode');
        toggleBtn.title = 'Explain mode: hover, focus or tap a highlighted part to learn what it shows';
        toggleBtn.addEventListener('click', toggle);
        document.body.appendChild(toggleBtn);

        // Tooltip
        tooltipEl = document.createElement('div');
        tooltipEl.id = TOOLTIP_ID;
        tooltipEl.className = 'chem-tooltip';
        tooltipEl.setAttribute('role', 'tooltip');
        document.body.appendChild(tooltipEl);

        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('focusin', handleFocusIn);
        document.addEventListener('focusout', handleFocusOut);
        document.addEventListener('pointerdown', handlePointerDown, true);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('scroll', () => { if (current && !current.contains(document.activeElement)) hideTooltip(); }, { passive: true });

        const p = prefs();
        if (p && p.get('explain', false) === true) setActive(true);
    }

    function setActive(on) {
        isActive = !!on;
        if (!toggleBtn) return;
        toggleBtn.classList.toggle('active', isActive);
        toggleBtn.setAttribute('aria-pressed', String(isActive));
        document.body.classList.toggle('explain-mode-active', isActive);
        items.forEach((_, el) => setFocusable(el, isActive));
        if (!isActive) hideTooltip();
        const p = prefs();
        if (p) p.set('explain', isActive);
    }

    function toggle() {
        setActive(!isActive);
    }

    // While Explain is on, registered elements that are not focusable join the tab order.
    function setFocusable(el, on) {
        if (on) {
            if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) {
                el.setAttribute('tabindex', '0');
                addedTabindex.add(el);
            }
        } else if (addedTabindex.has(el)) {
            el.removeAttribute('tabindex');
            addedTabindex.delete(el);
        }
    }

    function register(selectorOrEl, title, content) {
        const el = typeof selectorOrEl === 'string' ? document.querySelector(selectorOrEl) : selectorOrEl;
        if (!el) return;

        el.classList.add('explainable');
        items.set(el, { title, content });
        if (isActive) setFocusable(el, true);
    }

    function findItem(node) {
        let target = node;
        while (target && target !== document.body && target.nodeType === 1) {
            if (items.has(target)) return target;
            target = target.parentElement;
        }
        return null;
    }

    function handleMouseMove(e) {
        if (!isActive) return;
        const found = findItem(e.target);
        if (found) showTooltip(found, e.clientX, e.clientY);
        else if (current && !current.contains(document.activeElement)) hideTooltip();
    }

    function handleFocusIn(e) {
        if (!isActive) return;
        const found = findItem(e.target);
        if (found) showAtElement(found);
    }

    function handleFocusOut(e) {
        if (!isActive || !current) return;
        if (!e.relatedTarget || !current.contains(e.relatedTarget)) hideTooltip();
    }

    // Tap (touch / pen): show for the tapped item, hide when tapping elsewhere.
    function handlePointerDown(e) {
        if (!isActive || e.pointerType === 'mouse') return;
        if (toggleBtn && toggleBtn.contains(e.target)) return;
        const found = findItem(e.target);
        if (found) showTooltip(found, e.clientX, e.clientY);
        else hideTooltip();
    }

    function handleKeyDown(e) {
        if (e.key === 'Escape' && current) {
            hideTooltip();
            e.stopPropagation();
        }
    }

    function showAtElement(el) {
        const r = el.getBoundingClientRect();
        showTooltip(el, Math.min(r.left + 16, window.innerWidth - 16), Math.min(r.top + 16, r.bottom), true);
    }

    function showTooltip(el, x, y) {
        const data = items.get(el);
        if (!data) return;

        if (current !== el) {
            unlink();
            tooltipEl.innerHTML = `<h4>${data.title}</h4>${data.content}`;
            current = el;
            const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
            if (!ids.includes(TOOLTIP_ID)) el.setAttribute('aria-describedby', ids.concat(TOOLTIP_ID).join(' '));
        }

        // Positioning
        const pad = 15;
        let top = y + pad;
        let left = x + pad;

        tooltipEl.classList.add('visible'); // make block to measure
        const rect = tooltipEl.getBoundingClientRect();

        if (left + rect.width > window.innerWidth) left = Math.max(8, x - rect.width - pad);
        if (top + rect.height > window.innerHeight) top = Math.max(8, y - rect.height - pad);

        tooltipEl.style.transform = `translate(${left}px, ${top}px)`;
    }

    function unlink() {
        if (!current) return;
        const ids = (current.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== TOOLTIP_ID);
        if (ids.length) current.setAttribute('aria-describedby', ids.join(' '));
        else current.removeAttribute('aria-describedby');
        current = null;
    }

    function hideTooltip() {
        if (!tooltipEl) return;
        tooltipEl.classList.remove('visible');
        unlink();
    }

    // Auto-init on load
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    return { register, toggle, init, setActive, isActive: () => isActive };
})();
