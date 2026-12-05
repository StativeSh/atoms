// ChemVerse — shared navigation (light UI). Injects a glass pill nav into .top-nav
(function () {
    'use strict';

    const GROUPS = [
        {
            name: 'Fundamentals', links: [
                ['periodic-table', 'Periodic Table'],
                ['viewer', 'Atomic Orbitals'],
                ['mo-diagram', 'MO Diagrams'],
                ['spectroscopy', 'Spectroscopy'],
                ['nuclear', 'Nuclear Decay'],
            ]
        },
        {
            name: 'Build & React', links: [
                ['organic', 'Organic Builder'],
                ['mol3d', '3D Molecular Viewer'],
                ['reaction-lab', 'Reaction Lab'],
                ['stoichiometry', 'Stoichiometry'],
                ['mechanisms', 'Reaction Mechanisms'],
            ]
        },
        {
            name: 'Simulations', links: [
                ['titration', 'Titration Simulator'],
                ['electrochem', 'Electrochemistry'],
                ['crystal', 'Crystal Structures'],
                ['gas-laws', 'Gas Laws'],
            ]
        },
        {
            name: 'Physical Chemistry', links: [
                ['equilibrium', 'Equilibrium'],
                ['kinetics', 'Kinetics'],
                ['calorimetry', 'Calorimetry'],
                ['solubility', 'Solubility & Ksp'],
                ['phases', 'Phase Diagrams'],
            ]
        },
        {
            name: 'Learn', links: [
                ['learn', 'Learn hub'],
                ['glossary', 'Glossary'],
                ['notebook', 'Lab notebook'],
            ]
        },
    ];

    const LOGO = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
        '<circle cx="16" cy="16" r="2.4" fill="currentColor" stroke="none"/>' +
        '<ellipse cx="16" cy="16" rx="13" ry="5.2"/>' +
        '<ellipse cx="16" cy="16" rx="13" ry="5.2" transform="rotate(60 16 16)"/>' +
        '<ellipse cx="16" cy="16" rx="13" ry="5.2" transform="rotate(120 16 16)"/></svg>';
    const CHEVRON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';

    function currentPage() {
        const p = window.location.pathname.split('/').pop().replace('.html', '');
        return p || 'index';
    }

    function build(topNav) {
        const page = currentPage();
        let pageName = '';
        const cols = GROUPS.filter(g => g.links.length).map(g => {
            const links = g.links.map(([id, label]) => {
                const active = id === page;
                if (active) pageName = label;
                return '<a href="' + id + '.html"' + (active ? ' class="active" aria-current="page"' : '') + '>' + label.replace(/&/g, '&amp;') + '</a>';
            }).join('');
            return '<div class="nav-col" role="group" aria-label="' + g.name.replace(/&/g, '&amp;') + '"><span class="kicker" aria-hidden="true">' + g.name.replace(/&/g, '&amp;') + '</span>' + links + '</div>';
        }).join('');

        topNav.setAttribute('aria-label', 'Primary');
        topNav.innerHTML =
            '<a class="brand" href="index.html">' + LOGO + 'ChemVerse</a>' +
            (pageName ? '<span class="page-name">' + pageName.replace(/&/g, '&amp;') + '</span>' : '') +
            '<div class="nav-actions">' +
            '<div class="nav-menu">' +
            '<button class="nav-trigger" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="nav-tools-panel">Tools' + CHEVRON + '</button>' +
            '<div class="nav-panel glass" id="nav-tools-panel">' + cols + '</div>' +
            '</div>' +
            '<a class="nav-solid" href="index.html">Home</a>' +
            '</div>';

        const menu = topNav.querySelector('.nav-menu');
        const trigger = topNav.querySelector('.nav-trigger');
        const panelLinks = () => Array.from(menu.querySelectorAll('.nav-panel a'));
        const isOpen = () => menu.classList.contains('open');
        const setOpen = (open) => { menu.classList.toggle('open', open); menu.classList.toggle('suppress', !open && menu.matches(':hover')); trigger.setAttribute('aria-expanded', String(open)); };
        const focusLink = (i) => { const l = panelLinks(); if (l.length) l[(i + l.length) % l.length].focus(); };

        menu.addEventListener('mouseleave', () => menu.classList.remove('suppress'));
        trigger.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!isOpen()); });
        trigger.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setOpen(true);
                focusLink(e.key === 'ArrowDown' ? 0 : -1);
            }
        });
        menu.addEventListener('keydown', (e) => {
            if (!isOpen() || e.target === trigger && e.key !== 'Escape') return;
            const l = panelLinks();
            const i = l.indexOf(document.activeElement);
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); trigger.focus(); return; }
            if (i < 0) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); focusLink(i + 1); }
            else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); focusLink(i - 1); }
            else if (e.key === 'Home') { e.preventDefault(); focusLink(0); }
            else if (e.key === 'End') { e.preventDefault(); focusLink(-1); }
        });
        menu.addEventListener('focusout', (e) => { if (isOpen() && !menu.contains(e.relatedTarget)) setOpen(false); });
        document.addEventListener('click', (e) => { if (!menu.contains(e.target)) setOpen(false); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { setOpen(false); trigger.focus(); } });
    }

    // Skip link to the main content: <main>, else the first .stage, else what follows the nav.
    function addSkipLink(topNav) {
        if (document.querySelector('.skip-link')) return;
        let target = document.querySelector('main') || document.querySelector('.stage');
        if (!target) {
            target = topNav.nextElementSibling;
            while (target && (target.classList.contains('sr-only') || target.classList.contains('cv-strip') || target.getAttribute('aria-hidden') === 'true')) target = target.nextElementSibling;
        }
        if (!target) return;
        if (!target.id) target.id = 'main-content';
        if (!target.hasAttribute('tabindex') && !target.matches('a, button, input, select, textarea')) target.setAttribute('tabindex', '-1');
        const skip = document.createElement('a');
        skip.className = 'skip-link';
        skip.href = '#' + target.id;
        skip.textContent = 'Skip to content';
        skip.addEventListener('click', (e) => { e.preventDefault(); target.focus({ preventScroll: false }); target.scrollIntoView({ block: 'start' }); });
        document.body.insertBefore(skip, document.body.firstChild);
    }

    function init() {
        let topNav = document.querySelector('.top-nav');
        if (!topNav) {
            topNav = document.createElement('nav');
            topNav.className = 'top-nav';
            document.body.insertBefore(topNav, document.body.firstChild);
        }
        build(topNav);
        addSkipLink(topNav);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    // Later agents may read or extend the groups (before DOMContentLoaded) via window.ChemVerseNav.groups.
    window.ChemVerseNav = { groups: GROUPS, logo: LOGO };
})();
