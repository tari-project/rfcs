"use strict";

// Fix back button cache problem
window.onunload = function () { };

// Global variable, shared between modules
function playpen_text(playpen) {
    let code_block = playpen.querySelector("code");

    if (window.ace && code_block.classList.contains("editable")) {
        let editor = window.ace.edit(code_block);
        return editor.getValue();
    } else {
        return code_block.textContent;
    }
}

(function codeSnippets() {
    const PLAYPEN_URL="https://rustpen.tari.com";

    // Hide Rust code lines prepended with a specific character
    var hiding_character = "#";

    function fetch_with_timeout(url, options, timeout = 6000) {
        return Promise.race([
            fetch(url, options),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeout))
        ]);
    }

    var playpens = Array.from(document.querySelectorAll(".playpen"));
    if (playpens.length > 0) {
        fetch_with_timeout(PLAYPEN_URL + '/meta/crates', {
            headers: {
                'Content-Type': "application/json",
            },
            method: 'POST',
            mode: 'cors',
        })
        .then(response => response.json())
        .then(response => {
            // get list of crates available in the rust playground
            let playground_crates = response.crates.map(item => item["id"]);
            playpens.forEach(block => handle_crate_list_update(block, playground_crates));
        });
    }

    function handle_crate_list_update(playpen_block, playground_crates) {
        // update the play buttons after receiving the response
        update_play_button(playpen_block, playground_crates);

        // and install on change listener to dynamically update ACE editors
        if (window.ace) {
            let code_block = playpen_block.querySelector("code");
            if (code_block.classList.contains("editable")) {
                let editor = window.ace.edit(code_block);
                editor.addEventListener("change", function (e) {
                    update_play_button(playpen_block, playground_crates);
                });
            }
        }
    }

    // updates the visibility of play button based on `no_run` class and
    // used crates vs ones available on http://play.rust-lang.org
    function update_play_button(pre_block, playground_crates) {
        var play_button = pre_block.querySelector(".play-button");

        // skip if code is `no_run`
        if (pre_block.querySelector('code').classList.contains("no_run")) {
            play_button.classList.add("hidden");
            return;
        }

        // get list of `extern crate`'s from snippet
        var txt = playpen_text(pre_block);
        var re = /extern\s+crate\s+([a-zA-Z_0-9]+)\s*;/g;
        var snippet_crates = [];
        var item;
        while (item = re.exec(txt)) {
            snippet_crates.push(item[1]);
        }

        // check if all used crates are available on play.rust-lang.org
        var all_available = snippet_crates.every(function (elem) {
            return playground_crates.indexOf(elem) > -1;
        });

        if (all_available) {
            play_button.classList.remove("hidden");
        } else {
            play_button.classList.add("hidden");
        }
    }

    function run_rust_code(code_block) {
        var result_block = code_block.querySelector(".result");
        if (!result_block) {
            result_block = document.createElement('code');
            result_block.className = 'result hljs language-bash';

            code_block.append(result_block);
        }

        let text = playpen_text(code_block);

        var params = {
            version: "stable",
            optimize: "0",
            code: text
        };

        if (text.indexOf("#![feature") !== -1) {
            params.version = "nightly";
        }

        result_block.innerText = "Running...";

        fetch_with_timeout(PLAYPEN_URL + '/evaluate.json', {
            headers: {
                'Content-Type': "application/json",
            },
            method: 'POST',
            mode: 'cors',
            body: JSON.stringify(params)
        })
        .then(response => response.json())
        .then(response => result_block.innerText = response.result)
        .catch(error => result_block.innerText = "Playground Communication: " + error.message);
    }

    // Syntax highlighting Configuration
    hljs.configure({
        tabReplace: '    ', // 4 spaces
        languages: [],      // Languages used for auto-detection
    });

    if (window.ace) {
        // language-rust class needs to be removed for editable
        // blocks or highlightjs will capture events
        Array
            .from(document.querySelectorAll('code.editable'))
            .forEach(function (block) { block.classList.remove('language-rust'); });

        Array
            .from(document.querySelectorAll('code:not(.editable)'))
            .forEach(function (block) { hljs.highlightBlock(block); });
    } else {
        Array
            .from(document.querySelectorAll('code'))
            .forEach(function (block) { hljs.highlightBlock(block); });
    }

    // Adding the hljs class gives code blocks the color css
    // even if highlighting doesn't apply
    Array
        .from(document.querySelectorAll('code'))
        .forEach(function (block) { block.classList.add('hljs'); });

    Array.from(document.querySelectorAll("code.language-rust")).forEach(function (block) {

        var code_block = block;
        var pre_block = block.parentNode;
        // hide lines
        var lines = code_block.innerHTML.split("\n");
        var first_non_hidden_line = false;
        var lines_hidden = false;
        var trimmed_line = "";

        for (var n = 0; n < lines.length; n++) {
            trimmed_line = lines[n].trim();
            if (trimmed_line[0] == hiding_character && trimmed_line[1] != hiding_character) {
                if (first_non_hidden_line) {
                    lines[n] = "<span class=\"hidden\">" + "\n" + lines[n].replace(/(\s*)# ?/, "$1") + "</span>";
                }
                else {
                    lines[n] = "<span class=\"hidden\">" + lines[n].replace(/(\s*)# ?/, "$1") + "\n" + "</span>";
                }
                lines_hidden = true;
            }
            else if (first_non_hidden_line) {
                lines[n] = "\n" + lines[n];
            }
            else {
                first_non_hidden_line = true;
            }
            if (trimmed_line[0] == hiding_character && trimmed_line[1] == hiding_character) {
                lines[n] = lines[n].replace("##", "#")
            }
        }
        code_block.innerHTML = lines.join("");

        // If no lines were hidden, return
        if (!lines_hidden) { return; }

        var buttons = document.createElement('div');
        buttons.className = 'buttons';
        buttons.innerHTML = "<button class=\"fa fa-expand\" title=\"Show hidden lines\" aria-label=\"Show hidden lines\"></button>";

        // add expand button
        pre_block.insertBefore(buttons, pre_block.firstChild);

        pre_block.querySelector('.buttons').addEventListener('click', function (e) {
            if (e.target.classList.contains('fa-expand')) {
                var lines = pre_block.querySelectorAll('span.hidden');

                e.target.classList.remove('fa-expand');
                e.target.classList.add('fa-compress');
                e.target.title = 'Hide lines';
                e.target.setAttribute('aria-label', e.target.title);

                Array.from(lines).forEach(function (line) {
                    line.classList.remove('hidden');
                    line.classList.add('unhidden');
                });
            } else if (e.target.classList.contains('fa-compress')) {
                var lines = pre_block.querySelectorAll('span.unhidden');

                e.target.classList.remove('fa-compress');
                e.target.classList.add('fa-expand');
                e.target.title = 'Show hidden lines';
                e.target.setAttribute('aria-label', e.target.title);

                Array.from(lines).forEach(function (line) {
                    line.classList.remove('unhidden');
                    line.classList.add('hidden');
                });
            }
        });
    });

    Array.from(document.querySelectorAll('pre code')).forEach(function (block) {
        var pre_block = block.parentNode;
        if (!pre_block.classList.contains('playpen')) {
            var buttons = pre_block.querySelector(".buttons");
            if (!buttons) {
                buttons = document.createElement('div');
                buttons.className = 'buttons';
                pre_block.insertBefore(buttons, pre_block.firstChild);
            }

            var clipButton = document.createElement('button');
            clipButton.className = 'fa fa-copy clip-button';
            clipButton.title = 'Copy to clipboard';
            clipButton.setAttribute('aria-label', clipButton.title);
            clipButton.innerHTML = '<i class=\"tooltiptext\"></i>';

            buttons.insertBefore(clipButton, buttons.firstChild);
        }
    });

    // Process playpen code blocks
    Array.from(document.querySelectorAll(".playpen")).forEach(function (pre_block) {
        // Add play button
        var buttons = pre_block.querySelector(".buttons");
        if (!buttons) {
            buttons = document.createElement('div');
            buttons.className = 'buttons';
            pre_block.insertBefore(buttons, pre_block.firstChild);
        }

        var runCodeButton = document.createElement('button');
        runCodeButton.className = 'fa fa-play play-button';
        runCodeButton.hidden = true;
        runCodeButton.title = 'Run this code';
        runCodeButton.setAttribute('aria-label', runCodeButton.title);

        var copyCodeClipboardButton = document.createElement('button');
        copyCodeClipboardButton.className = 'fa fa-copy clip-button';
        copyCodeClipboardButton.innerHTML = '<i class="tooltiptext"></i>';
        copyCodeClipboardButton.title = 'Copy to clipboard';
        copyCodeClipboardButton.setAttribute('aria-label', copyCodeClipboardButton.title);

        buttons.insertBefore(runCodeButton, buttons.firstChild);
        buttons.insertBefore(copyCodeClipboardButton, buttons.firstChild);

        runCodeButton.addEventListener('click', function (e) {
            run_rust_code(pre_block);
        });

        let code_block = pre_block.querySelector("code");
        if (window.ace && code_block.classList.contains("editable")) {
            var undoChangesButton = document.createElement('button');
            undoChangesButton.className = 'fa fa-history reset-button';
            undoChangesButton.title = 'Undo changes';
            undoChangesButton.setAttribute('aria-label', undoChangesButton.title);

            buttons.insertBefore(undoChangesButton, buttons.firstChild);

            undoChangesButton.addEventListener('click', function () {
                let editor = window.ace.edit(code_block);
                editor.setValue(editor.originalCode);
                editor.clearSelection();
            });
        }
    });
})();

(function sidebar() {
    var html = document.querySelector("html");
    var sidebar = document.getElementById("sidebar");
    var sidebarLinks = document.querySelectorAll('#sidebar a');
    var sidebarToggleButton = document.getElementById("sidebar-toggle");
    var firstContact = null;

    function showSidebar() {
        html.classList.remove('sidebar-hidden')
        html.classList.add('sidebar-visible');
        Array.from(sidebarLinks).forEach(function (link) {
            link.setAttribute('tabIndex', 0);
        });
        sidebarToggleButton.setAttribute('aria-expanded', true);
        sidebar.setAttribute('aria-hidden', false);
        try { localStorage.setItem('mdbook-sidebar', 'visible'); } catch (e) { }
    }

    function hideSidebar() {
        html.classList.remove('sidebar-visible')
        html.classList.add('sidebar-hidden');
        Array.from(sidebarLinks).forEach(function (link) {
            link.setAttribute('tabIndex', -1);
        });
        sidebarToggleButton.setAttribute('aria-expanded', false);
        sidebar.setAttribute('aria-hidden', true);
        try { localStorage.setItem('mdbook-sidebar', 'hidden'); } catch (e) { }
    }

    // Toggle sidebar
    sidebarToggleButton.addEventListener('click', function sidebarToggle() {
        if (html.classList.contains("sidebar-hidden")) {
            showSidebar();
        } else if (html.classList.contains("sidebar-visible")) {
            hideSidebar();
        } else {
            if (getComputedStyle(sidebar)['transform'] === 'none') {
                hideSidebar();
            } else {
                showSidebar();
            }
        }
    });

    document.addEventListener('touchstart', function (e) {
        firstContact = {
            x: e.touches[0].clientX,
            time: Date.now()
        };
    }, { passive: true });

    document.addEventListener('touchmove', function (e) {
        if (!firstContact)
            return;

        var curX = e.touches[0].clientX;
        var xDiff = curX - firstContact.x,
            tDiff = Date.now() - firstContact.time;

        if (tDiff < 250 && Math.abs(xDiff) >= 150) {
            if (xDiff >= 0 && firstContact.x < Math.min(document.body.clientWidth * 0.25, 300))
                showSidebar();
            else if (xDiff < 0 && curX < 300)
                hideSidebar();

            firstContact = null;
        }
    }, { passive: true });
})();

(function chapterNavigation() {
    document.addEventListener('keydown', function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) { return; }
        if (window.search && window.search.hasFocus()) { return; }

        switch (e.key) {
            case 'ArrowRight':
                e.preventDefault();
                var nextButton = document.querySelector('.nav-chapters.next');
                if (nextButton) {
                    window.location.href = nextButton.href;
                }
                break;
            case 'ArrowLeft':
                e.preventDefault();
                var previousButton = document.querySelector('.nav-chapters.previous');
                if (previousButton) {
                    window.location.href = previousButton.href;
                }
                break;
        }
    });
})();

(function clipboard() {
    var clipButtons = document.querySelectorAll('.clip-button');

    function hideTooltip(elem) {
        elem.firstChild.innerText = "";
        elem.className = 'fa fa-copy clip-button';
    }

    function showTooltip(elem, msg) {
        elem.firstChild.innerText = msg;
        elem.className = 'fa fa-copy tooltipped';
    }

    var clipboardSnippets = new ClipboardJS('.clip-button', {
        text: function (trigger) {
            hideTooltip(trigger);
            let playpen = trigger.closest("pre");
            return playpen_text(playpen);
        }
    });

    Array.from(clipButtons).forEach(function (clipButton) {
        clipButton.addEventListener('mouseout', function (e) {
            hideTooltip(e.currentTarget);
        });
    });

    clipboardSnippets.on('success', function (e) {
        e.clearSelection();
        showTooltip(e.trigger, "Copied!");
    });

    clipboardSnippets.on('error', function (e) {
        showTooltip(e.trigger, "Clipboard error!");
    });
})();

(function scrollToTop () {
    var menuTitle = document.querySelector('.menu-title');

    menuTitle.addEventListener('click', function () {
        document.scrollingElement.scrollTo({ top: 0, behavior: 'smooth' });
    });
})();

(function autoHideMenu() {
    var menu = document.getElementById('menu-bar');

    var previousScrollTop = document.scrollingElement.scrollTop;

    document.addEventListener('scroll', function () {
        if (menu.classList.contains('folded') && document.scrollingElement.scrollTop < previousScrollTop) {
            menu.classList.remove('folded');
        } else if (!menu.classList.contains('folded') && document.scrollingElement.scrollTop > previousScrollTop) {
            menu.classList.add('folded');
        }

        if (!menu.classList.contains('bordered') && document.scrollingElement.scrollTop > 0) {
            menu.classList.add('bordered');
        }

        if (menu.classList.contains('bordered') && document.scrollingElement.scrollTop === 0) {
            menu.classList.remove('bordered');
        }

        previousScrollTop = document.scrollingElement.scrollTop;
    }, { passive: true });
})();

// mdbook has a nasty bug that breaks relative links and there's not a way around it yet.
// To watch: https://github.com/rust-lang/mdBook/pull/3139
// Run before sidebarChapterFold so nested pages resolve root-relative pathnames accurately.
(function sidebarAbsoluteLinks() {
    var sidebar = document.getElementById("sidebar");
    if (!sidebar) {
        return;
    }
    Array.prototype.forEach.call(
        sidebar.querySelectorAll("a[href]"),
        function (link) {
            var rawValue = link.getAttribute("href");
            if (!rawValue) {
                return;
            }
            var needsPrefix = (
                link.href.startsWith(window.location.origin)
                && !rawValue.startsWith(window.location.origin)
                && !rawValue.startsWith("/")
                && !rawValue.startsWith("#")
            );
            if (needsPrefix) {
                link.setAttribute("href", "/" + rawValue);
            }
        }
    );
})();

// Sidebar chapter folding & state persistence.
// mdBook 0.5.x renders the fold chevrons (.chapter-fold-toggle) and the
// expanded/collapsed classes via the legacy {{#toc}} helper, but the click
// behaviour and active-page detection normally live in the built-in toc.js
// web component, which this custom theme does not use. Wire them up here and
// persist expanded chapters + scroll offset across page navigations (#200).
(function sidebarChapterFold() {
    var sidebar = document.getElementById("sidebar");
    if (!sidebar) {
        return;
    }

    var EXPANDED_STORAGE_KEY = "mdbook-sidebar-expanded";
    var SCROLL_STORAGE_KEY = "mdbook-sidebar-scroll";

    function normalizePathname(pathname) {
        if (!pathname) {
            return "/";
        }
        var normalized = pathname;
        try {
            normalized = decodeURIComponent(normalized);
        } catch (e) { }
        normalized = normalized.replace(/\/index\.html$/i, "/");
        if (normalized.length > 1) {
            normalized = normalized.replace(/\/+$/, "");
        }
        return normalized;
    }

    function getDirectWrapper(item) {
        var child = item.firstElementChild;
        while (child) {
            if (child.classList && child.classList.contains("chapter-link-wrapper")) {
                return child;
            }
            child = child.nextElementSibling;
        }
        return null;
    }

    function getDirectFoldToggle(item) {
        var wrapper = getDirectWrapper(item);
        if (!wrapper) {
            return null;
        }
        var child = wrapper.firstElementChild;
        while (child) {
            if (child.classList && child.classList.contains("chapter-fold-toggle")) {
                return child;
            }
            child = child.nextElementSibling;
        }
        return null;
    }

    function isFoldableItem(item) {
        return Boolean(getDirectFoldToggle(item));
    }

    function getItemSegmentKey(item) {
        var wrapper = getDirectWrapper(item);
        if (!wrapper) {
            return "";
        }
        var child = wrapper.firstElementChild;
        while (child) {
            if (child.tagName === "A" && !child.classList.contains("chapter-fold-toggle") && child.hasAttribute("href")) {
                return normalizePathname(child.pathname);
            }
            child = child.nextElementSibling;
        }
        var labelSpan = wrapper.firstElementChild;
        if (labelSpan && !labelSpan.classList.contains("chapter-fold-toggle")) {
            return (labelSpan.textContent || "").replace(/\s+/g, " ").trim();
        }
        return "";
    }

    function getChapterKey(item) {
        var segments = [];
        var current = item;
        while (current) {
            var segment = getItemSegmentKey(current);
            if (segment) {
                segments.unshift(segment);
            }
            var parentList = current.parentElement;
            current = parentList ? parentList.closest("li.chapter-item") : null;
        }
        return segments.join(" > ");
    }

    function loadExpandedKeys() {
        try {
            var raw = localStorage.getItem(EXPANDED_STORAGE_KEY);
            if (!raw) {
                return {};
            }
            var parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) {
                return {};
            }
            var map = {};
            for (var i = 0; i < parsed.length; i++) {
                if (typeof parsed[i] === "string" && parsed[i]) {
                    map[parsed[i]] = true;
                }
            }
            return map;
        } catch (e) {
            return {};
        }
    }

    function syncFoldAria(item) {
        var toggle = getDirectFoldToggle(item);
        if (toggle) {
            toggle.setAttribute("aria-expanded", item.classList.contains("expanded") ? "true" : "false");
        }
    }

    var foldableItems = Array.prototype.filter.call(
        sidebar.querySelectorAll("li.chapter-item"),
        isFoldableItem
    );

    function saveExpandedKeys() {
        var keys = [];
        for (var i = 0; i < foldableItems.length; i++) {
            var item = foldableItems[i];
            if (item.classList.contains("expanded")) {
                var key = getChapterKey(item);
                if (key) {
                    keys.push(key);
                }
            }
        }
        try {
            localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(keys));
        } catch (e) { }
    }

    function toggleItem(item) {
        if (!item) {
            return;
        }
        item.classList.toggle("expanded");
        syncFoldAria(item);
        saveExpandedKeys();
    }

    // 1. Restore previously expanded chapters from localStorage.
    var storedExpanded = loadExpandedKeys();
    foldableItems.forEach(function (item) {
        var key = getChapterKey(item);
        if (key && storedExpanded[key]) {
            item.classList.add("expanded");
        }
    });

    // 2. Highlight the current page and expand all of its ancestors so the
    //    active page always remains visible alongside manually opened sections.
    var currentPath = normalizePathname(window.location.pathname);
    var contentLinks = Array.prototype.filter.call(
        sidebar.querySelectorAll("a[href]"),
        function (link) {
            return !link.classList.contains("chapter-fold-toggle");
        }
    );

    var activeLink = null;
    for (var i = 0; i < contentLinks.length; i++) {
        if (normalizePathname(contentLinks[i].pathname) === currentPath) {
            activeLink = contentLinks[i];
            break;
        }
    }
    if (!activeLink && currentPath === "/" && contentLinks.length > 0) {
        activeLink = contentLinks[0];
    }

    if (activeLink) {
        activeLink.classList.add("active");
        activeLink.setAttribute("aria-current", "page");
        var ancestor = activeLink.closest("li.chapter-item");
        while (ancestor) {
            if (isFoldableItem(ancestor)) {
                ancestor.classList.add("expanded");
            }
            var parentList = ancestor.parentElement;
            ancestor = parentList ? parentList.closest("li.chapter-item") : null;
        }
    }

    foldableItems.forEach(syncFoldAria);
    saveExpandedKeys();

    // 3. Toggle chapters when clicking their chevron or non-link draft heading.
    foldableItems.forEach(function (item) {
        var toggle = getDirectFoldToggle(item);
        if (toggle) {
            toggle.addEventListener("click", function (e) {
                e.preventDefault();
                toggleItem(item);
            });
        }

        var wrapper = getDirectWrapper(item);
        var firstChild = wrapper ? wrapper.firstElementChild : null;
        if (firstChild && firstChild.tagName === "SPAN" && !firstChild.classList.contains("chapter-fold-toggle")) {
            firstChild.classList.add("chapter-fold-label");
            firstChild.addEventListener("click", function (e) {
                e.preventDefault();
                toggleItem(item);
            });
        }
    });

    // 4. Preserve sidebar scroll offset across navigations, scrolling to keep
    //    the active item in view when it falls outside the visible viewport.
    var restoredScroll = false;
    try {
        var savedScroll = sessionStorage.getItem(SCROLL_STORAGE_KEY);
        if (savedScroll !== null) {
            var parsedScroll = parseInt(savedScroll, 10);
            if (!isNaN(parsedScroll) && parsedScroll >= 0) {
                sidebar.scrollTop = parsedScroll;
                restoredScroll = true;
            }
        }
    } catch (e) { }

    if (activeLink && sidebar.clientHeight > 0) {
        var linkTop = activeLink.offsetTop;
        var linkBottom = linkTop + activeLink.offsetHeight;
        var viewTop = sidebar.scrollTop;
        var viewBottom = viewTop + sidebar.clientHeight;
        if (!restoredScroll || linkTop < viewTop || linkBottom > viewBottom) {
            sidebar.scrollTop = Math.max(0, linkTop - Math.floor(sidebar.clientHeight / 3));
        }
    } else if (activeLink && !restoredScroll) {
        sidebar.scrollTop = activeLink.offsetTop;
    }

    sidebar.addEventListener("scroll", function () {
        try {
            sessionStorage.setItem(SCROLL_STORAGE_KEY, String(sidebar.scrollTop));
        } catch (e) { }
    }, { passive: true });
})();