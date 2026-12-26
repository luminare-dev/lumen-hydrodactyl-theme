/*
 * Lumen theme boot script. Runs in <head> before the panel's React bundles.
 *
 * - picks the mode: the user's saved choice (server), else this browser's, else the default
 *   from the tokens; with the toggle switched off, always the default;
 * - writes it to the panel's own appearance key, so the panel's theme toggle and settings agree;
 * - sets data-theme and the layout attributes on <html>;
 * - exposes window.Lumen.persistMode(), which the patched saveAppearance() calls;
 * - keeps the sidebar indicator on the item under the mouse (or the active one);
 * - marks API keys in admin tables so the stylesheet can blur them until hovered.
 */
(function () {
    'use strict';
    var cfg = window.LumenAppearance || {};
    var modeCfg = cfg.mode || { default: 'system', allowToggle: true };
    var root = document.documentElement;
    var KEY = 'hydrodactyl:appearance';
    var MODES = ['system', 'dark', 'light'];

    function read() {
        try {
            var value = JSON.parse(window.localStorage.getItem(KEY) || 'null');
            return value && typeof value === 'object' ? value : {};
        } catch (e) {
            return {};
        }
    }

    function write(value) {
        try {
            window.localStorage.setItem(KEY, JSON.stringify(value));
        } catch (e) {
            /* private mode: the panel shows its own notice */
        }
    }

    function systemDark() {
        return !window.matchMedia || window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function resolve(mode) {
        return mode === 'system' ? (systemDark() ? 'dark' : 'light') : mode;
    }

    function applyAttributes(attributes) {
        Object.keys(attributes || {}).forEach(function (name) {
            root.setAttribute(name, attributes[name]);
        });
    }

    var saved = read();
    var mode = modeCfg.default;
    if (modeCfg.allowToggle) {
        if (cfg.user && MODES.indexOf(cfg.user.mode) !== -1) {
            mode = cfg.user.mode;
        } else if (MODES.indexOf(saved.mode) !== -1) {
            mode = saved.mode;
        }
    }

    saved.mode = mode;
    saved.palette = 'neutral';
    saved.accent = 'panel';
    write(saved);

    var theme = resolve(mode);
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
    applyAttributes(cfg.attributes);

    if (mode === 'system' && window.matchMedia) {
        var media = window.matchMedia('(prefers-color-scheme: dark)');
        var follow = function () {
            if (read().mode === 'system') {
                root.setAttribute('data-theme', resolve('system'));
                root.style.colorScheme = resolve('system');
            }
        };
        if (media.addEventListener) media.addEventListener('change', follow);
    }

    var lastSent = cfg.user ? cfg.user.mode : null;

    window.Lumen = {
        config: cfg,
        applyAttributes: applyAttributes,
        persistMode: function (next) {
            if (!cfg.user || !cfg.endpoints || MODES.indexOf(next) === -1 || next === lastSent) return;
            lastSent = next;
            var token = document.querySelector('meta[name="csrf-token"]');
            try {
                window.fetch(cfg.endpoints.mode, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-CSRF-TOKEN': token ? token.getAttribute('content') : '',
                    },
                    body: JSON.stringify({ mode: next }),
                });
            } catch (e) {
                /* offline: the browser keeps the choice */
            }
        },
    };

    // ---- Sidebar indicator ------------------------------------------------------------------
    // The panel moves the indicator with nth-child × (--nav-item-height + --nav-item-spacing).
    // That drifts as soon as an item is taller than the variable says (two-line labels in the
    // narrow rail) or the list holds more entries than it shows. Measure the real item instead.
    function placeIndicator(container, li) {
        if (!container) return;
        var ind = container.querySelector('.sidebar-indicator');
        if (!ind) return;
        if (!li) {
            ind.style.removeProperty('top');
            return;
        }
        ind.style.setProperty('top', li.offsetTop + 'px', 'important');
    }

    function activeItem(container) {
        return container.querySelector('.sidebar-nav-main > li[data-active="true"]');
    }

    document.addEventListener('mouseover', function (ev) {
        var li = ev.target && ev.target.closest && ev.target.closest('.sidebar-nav-main > li');
        if (li) placeIndicator(li.closest('.sidebar-container'), li);
    }, true);

    document.addEventListener('mouseout', function (ev) {
        var container = ev.target && ev.target.closest && ev.target.closest('.sidebar-container');
        if (!container || (ev.relatedTarget && container.contains(ev.relatedTarget))) return;
        placeIndicator(container, activeItem(container));
    }, true);

    // ---- API keys -----------------------------------------------------------------------------
    var KEY_RE = /^(ptla|ptlc|ptlr|ptlu)_[A-Za-z0-9]{16,}$/;

    function markSecrets(scope) {
        var codes = (scope.querySelectorAll ? scope : document).querySelectorAll('code:not([data-lumen-secret])');
        for (var i = 0; i < codes.length; i++) {
            if (KEY_RE.test((codes[i].textContent || '').trim())) {
                codes[i].setAttribute('data-lumen-secret', '');
                codes[i].setAttribute('tabindex', '0');
                codes[i].setAttribute('title', 'Hover or focus to show');
            }
        }
    }

    document.addEventListener('click', function (ev) {
        var code = ev.target && ev.target.closest && ev.target.closest('code[data-lumen-secret]');
        if (code) code.toggleAttribute('data-revealed');
    });

    function watch() {
        markSecrets(document);
        document.querySelectorAll('.sidebar-container').forEach(function (c) {
            placeIndicator(c, activeItem(c));
        });
        if (!window.MutationObserver) return;
        var pending = false;
        new MutationObserver(function () {
            if (pending) return;
            pending = true;
            window.requestAnimationFrame(function () {
                pending = false;
                markSecrets(document);
                document.querySelectorAll('.sidebar-container').forEach(function (c) {
                    if (!c.matches(':hover')) placeIndicator(c, activeItem(c));
                });
            });
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-active'] });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
    else watch();
})();
