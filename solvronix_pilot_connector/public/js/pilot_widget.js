/* Solvronix Pilot chat widget.
 *
 *   <script src="https://pilot.solvronix.com/assets/solvronix_pilot/js/pilot_widget.js?v=1"
 *           data-site="erp.yourcompany.com" async></script>
 *
 * Adds a floating button (bottom right, or data-position="left") that opens Pilot in a
 * panel. Everything lives in a shadow root, so the host page's CSS can't touch it and
 * ours can't leak out. The panel iframe is created on first open only, so the host page
 * loads no Pilot code until someone asks for it.
 *
 * With data-movable="1" each user can drag the button. It settles on the nearest side edge
 * and its place is remembered in that browser; data-position is only where it starts.
 */
(function () {
	"use strict";
	if (window.__solvronixPilotWidget) return;
	window.__solvronixPilotWidget = true;

	var script = document.currentScript;
	// The connector app ships this file itself (no remote script in the client's ERPNext) and
	// names the Pilot server in data-pilot-url; a plain <script> embed uses the script's origin.
	var ORIGIN = (function () {
		var given = script && script.getAttribute("data-pilot-url");
		try {
			if (given && new URL(given).protocol === "https:") return new URL(given).origin;
			if (script && script.src) return new URL(script.src).origin;
		} catch (e) {}
		return "https://pilot.solvronix.com";
	})();
	var site = (script && script.getAttribute("data-site")) || "";
	var lang = (script && script.getAttribute("data-lang")) || "";
	var side = script && script.getAttribute("data-position") === "left" ? "left" : "right";
	var label = ((script && script.getAttribute("data-label")) || "Ask Pilot").replace(/[&<>"']/g, function (c) {
		return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
	});
	var STORE = "solvronix-pilot-open";

	// Moving the button (data-movable="1"). TOP keeps it clear of the page header (Save, Menu).
	var movable = !!script && script.getAttribute("data-movable") === "1";
	var PLACE = "solvronix-pilot-position";
	var SIZE = 62, GAP = 24, TOP = 60, DRAG_FROM = 6, STEP = 80;
	var menuLabels = ["Move to other side", "Move up", "Move down", "Reset position"];
	try {
		var givenLabels = JSON.parse(script.getAttribute("data-menu-labels"));
		if (givenLabels && givenLabels.length === menuLabels.length) menuLabels = givenLabels;
	} catch (e) {}

	var CHAT = '<img src="' + ORIGIN + '/assets/solvronix_pilot/images/pilot-s.png?v=3" width="38" height="38" alt="" draggable="false">';
	var CLOSE =
		'<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

	var css =
		":host{all:initial}" +
		"*{box-sizing:border-box}" +
		".left .launcher,.left .panel{left:24px}.right .launcher,.right .panel{right:24px}" +
		".left .tip{left:96px}.right .tip{right:96px}" +
		".launcher{position:fixed;bottom:24px;z-index:2147483000;width:62px;height:62px;border:1px solid #eeeef0;border-radius:50%;cursor:pointer;color:#0b1220;" +
		"background:#fff;box-shadow:0 10px 25px rgba(59,130,246,.28),0 2px 6px rgba(0,0,0,.1);" +
		"display:grid;place-items:center;transition:transform .18s ease,box-shadow .18s ease}" +
		".launcher:hover{transform:translateY(-2px) scale(1.04);box-shadow:0 14px 30px rgba(59,130,246,.38),0 2px 6px rgba(0,0,0,.1)}" +
		".launcher img{display:block;width:38px;height:38px;pointer-events:none}" +
		".launcher:focus-visible{outline:3px solid rgba(59,130,246,.45);outline-offset:3px}" +
		".launcher .ic{display:grid;place-items:center;transition:transform .2s ease,opacity .2s ease}" +
		".launcher .ic.close{position:absolute;opacity:0;transform:rotate(-90deg)}" +
		".open .launcher .ic.chat{opacity:0;transform:rotate(90deg)}" +
		".open .launcher .ic.close{opacity:1;transform:none}" +
		".tip{position:fixed;bottom:36px;z-index:2147483000;padding:8px 14px;border-radius:999px;background:#fff;color:#0a0a0b;" +
		"font:500 13px/1.2 Inter,system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.12);border:1px solid #eeeef0;" +
		"opacity:0;transform:translateY(6px);pointer-events:none;transition:opacity .2s,transform .2s;white-space:nowrap}" +
		".tip::before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;background:#22d3ee;box-shadow:0 0 8px #22d3ee;vertical-align:1px}" +
		".left .tip::before{margin-left:8px}.right .tip::before{margin-right:8px}" +
		".launcher:hover+.tip,.tip.show{opacity:1;transform:none}" +
		".open .tip{display:none}" +
		".panel{position:fixed;bottom:96px;z-index:2147483001;width:400px;height:min(660px,calc(100vh - 120px));border-radius:20px;overflow:hidden;" +
		"background:#fff;border:1px solid #eeeef0;box-shadow:0 24px 60px rgba(0,0,0,.18),0 4px 12px rgba(0,0,0,.06);" +
		"opacity:0;transform:translateY(12px) scale(.96);pointer-events:none;visibility:hidden;" +
		"transition:opacity .18s ease,transform .18s ease,visibility 0s linear .18s}" +
		".left .panel{transform-origin:bottom left}.right .panel{transform-origin:bottom right}" +
		".open .panel{opacity:1;transform:none;pointer-events:auto;visibility:visible;transition:opacity .18s ease,transform .18s ease}" +
		".panel iframe{width:100%;height:100%;border:0;display:block;background:#fff}" +
		".loading{position:absolute;inset:0;display:grid;place-items:center;background:#fff}" +
		".loading i{width:28px;height:28px;border-radius:50%;border:3px solid #e4e4e7;border-top-color:#3b82f6;animation:spin .8s linear infinite}" +
		"@keyframes spin{to{transform:rotate(360deg)}}" +
		".movable .launcher{touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}" +
		".snapping .launcher{transition:left .2s ease,top .2s ease}" +
		".dragging .launcher{cursor:grabbing;transform:none;transition:none}" +
		".dragging .tip,.menu-open .tip{display:none}" +
		".menu{position:fixed;z-index:2147483002;min-width:180px;padding:6px;border-radius:12px;background:#fff;border:1px solid #eeeef0;box-shadow:0 14px 40px rgba(0,0,0,.16)}" +
		".menu[hidden]{display:none}" +
		".menu button{display:block;width:100%;padding:9px 12px;border:0;border-radius:8px;background:none;color:#0a0a0b;text-align:start;cursor:pointer;" +
		"font:500 13px/1.2 Inter,system-ui,-apple-system,'Segoe UI',sans-serif}" +
		".menu button:hover,.menu button:focus{background:#f4f4f5}" +
		".menu button:focus-visible{outline:2px solid #3b82f6;outline-offset:-2px}" +
		"@media (max-width:600px){.left .panel,.right .panel{inset:0;width:auto;height:auto;border-radius:0;border:0}.open .launcher{display:none}.tip{display:none}}" +
		"@media (prefers-reduced-motion:reduce){.launcher,.panel,.tip,.launcher .ic{transition:none}}";

	function build() {
		var host = document.createElement("div");
		host.id = "solvronix-pilot-widget";
		var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
		var wrap = document.createElement("div");
		wrap.className = side + (movable ? " movable" : "");
		wrap.innerHTML =
			"<style>" + css + "</style>" +
			'<button class="launcher" type="button" aria-label="' + label + '" aria-expanded="false">' +
			'<span class="ic chat">' + CHAT + '</span><span class="ic close">' + CLOSE + "</span></button>" +
			'<div class="tip" role="status">' + label + "</div>" +
			'<div class="panel" role="dialog" aria-label="Solvronix Pilot"></div>';
		root.appendChild(wrap);
		document.body.appendChild(host);

		var btn = wrap.querySelector(".launcher");
		var panel = wrap.querySelector(".panel");
		var tip = wrap.querySelector(".tip");
		var frame = null;
		var place = function () {};
		var closeMenu = function () {};
		var dragged = false; // the click that ends a drag must not open the chat

		function src() {
			var q = ["embed=1"];
			if (site) q.push("site=" + encodeURIComponent(site));
			if (lang) q.push("_lang=" + encodeURIComponent(lang));
			return ORIGIN + "/pilot?" + q.join("&");
		}

		function ensureFrame() {
			if (frame) return;
			panel.innerHTML = '<div class="loading"><i></i></div>';
			frame = document.createElement("iframe");
			frame.title = "Solvronix Pilot";
			frame.allow = "clipboard-write";
			frame.src = src();
			frame.onload = function () {
				var l = panel.querySelector(".loading");
				if (l) l.remove();
			};
			panel.appendChild(frame);
		}

		function open() {
			ensureFrame();
			closeMenu();
			place();
			wrap.classList.add("open");
			btn.setAttribute("aria-expanded", "true");
			btn.setAttribute("aria-label", "Close");
			try { sessionStorage.setItem(STORE, "1"); } catch (e) {}
			setTimeout(function () {
				try {
					frame.focus();
					frame.contentWindow.postMessage({ type: "solvronix-pilot:opened" }, ORIGIN);
				} catch (e) {}
			}, 200);
		}

		function close() {
			wrap.classList.remove("open");
			btn.setAttribute("aria-expanded", "false");
			btn.setAttribute("aria-label", label);
			try { sessionStorage.removeItem(STORE); } catch (e) {}
		}

		btn.addEventListener("click", function (e) {
			var skip = dragged && e.detail > 0; // detail 0: pressed with the keyboard
			dragged = false;
			if (skip) return;
			wrap.classList.contains("open") ? close() : open();
		});
		document.addEventListener("keydown", function (e) {
			if (e.key === "Escape" && wrap.classList.contains("open")) close();
		});
		if (movable) makeMovable();
		window.addEventListener("message", function (e) {
			if (e.origin === ORIGIN && e.data && e.data.type === "solvronix-pilot:close") {
				close();
				btn.focus();
			}
		});

		// Warm the connection while the user is still reading the page.
		var hint = document.createElement("link");
		hint.rel = "preconnect";
		hint.href = ORIGIN;
		document.head.appendChild(hint);
		// Load the panel quietly once the host page is idle, so the first click is instant.
		// It stays hidden (and never takes focus) until opened; hovering the button starts it sooner.
		btn.addEventListener("pointerenter", ensureFrame, { once: true });
		btn.addEventListener("focus", ensureFrame, { once: true });
		var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 1); };
		setTimeout(function () { idle(ensureFrame, { timeout: 3000 }); }, 2500);

		// Stay open across page loads in the same tab, like other chat widgets.
		var reopen = false;
		try { reopen = sessionStorage.getItem(STORE) === "1"; } catch (e) {}
		if (reopen) open();
		else {
			setTimeout(function () { tip.classList.add("show"); }, 1500);
			setTimeout(function () { tip.classList.remove("show"); }, 6500);
		}

		function makeMovable() {
			var spot = read(); // {side, y}: y runs from 0 (top) to 1 (bottom); null = starting position
			var drag = null;
			var settle = null;

			function read() {
				try {
					var p = JSON.parse(localStorage.getItem(PLACE));
					if (p && (p.side === "left" || p.side === "right") && typeof p.y === "number" && p.y >= 0 && p.y <= 1) return p;
				} catch (e) {}
				return null;
			}

			function save(p) {
				spot = p;
				try {
					if (p) localStorage.setItem(PLACE, JSON.stringify(p));
					else localStorage.removeItem(PLACE);
				} catch (e) {}
			}

			function clamp(v, min, max) { return Math.max(min, Math.min(v, max)); }
			function room() { return Math.max(1, window.innerHeight - GAP - SIZE - TOP); }
			function maxLeft() { return document.documentElement.clientWidth - GAP - SIZE; }

			place = function () {
				if (drag && drag.moving) return;
				clearTimeout(settle);
				wrap.classList.remove("snapping");
				var at = spot ? spot.side : side;
				wrap.classList.toggle("left", at === "left");
				wrap.classList.toggle("right", at === "right");
				[btn, tip, panel].forEach(function (el) {
					["top", "bottom", "left", "right"].forEach(function (k) { el.style[k] = ""; });
				});
				if (spot) {
					var vh = window.innerHeight;
					var top = TOP + spot.y * room();
					btn.style.top = top + "px";
					btn.style.bottom = "auto";
					tip.style.top = top + (SIZE - tip.offsetHeight) / 2 + "px";
					tip.style.bottom = "auto";
					if (window.innerWidth > 600) { // phones: full screen, from the stylesheet
						var h = Math.min(660, vh - 120);
						if (top - 10 - h >= 12) panel.style.bottom = vh - top + 10 + "px";
						else {
							panel.style.top = clamp(top + SIZE - h, 12, vh - h - 12) + "px";
							panel.style.bottom = "auto";
							panel.style[at] = GAP + SIZE + 12 + "px";
						}
					}
				}
				if (!menu.hidden) placeMenu();
			};

			// Drag. The pointer is captured, so moving over iframes or off the button is fine.
			function endDrag() {
				var d = drag;
				drag = null;
				window.removeEventListener("keydown", cancelKey, true);
				wrap.classList.remove("dragging");
				return d;
			}
			function cancelDrag() {
				if (drag) {
					endDrag();
					place();
				}
			}
			function cancelKey(e) {
				if (e.key !== "Escape" || !drag || !drag.moving) return;
				e.preventDefault();
				e.stopPropagation();
				cancelDrag();
			}
			btn.addEventListener("pointerdown", function (e) {
				if (drag) return; // a second finger
				dragged = false;
				if (e.button !== 0 || wrap.classList.contains("open")) return;
				place();
				drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: btn.offsetLeft, top: btn.offsetTop, moving: false };
				window.addEventListener("keydown", cancelKey, true);
				try { btn.setPointerCapture(e.pointerId); } catch (err) {}
			});
			btn.addEventListener("pointermove", function (e) {
				if (!drag || e.pointerId !== drag.id) return;
				var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
				if (!drag.moving) {
					if (Math.sqrt(dx * dx + dy * dy) <= DRAG_FROM) return;
					drag.moving = dragged = true;
					closeMenu();
					wrap.classList.add("dragging");
					btn.style.right = btn.style.bottom = "auto";
				}
				btn.style.left = clamp(drag.left + dx, GAP, maxLeft()) + "px";
				btn.style.top = clamp(drag.top + dy, TOP, TOP + room()) + "px";
			});
			btn.addEventListener("pointerup", function (e) {
				if (!drag || e.pointerId !== drag.id) return;
				if (!endDrag().moving) return;
				var at = btn.offsetLeft + SIZE / 2 < document.documentElement.clientWidth / 2 ? "left" : "right";
				save({ side: at, y: clamp((btn.offsetTop - TOP) / room(), 0, 1) });
				if (window.matchMedia("(prefers-reduced-motion:reduce)").matches) return place();
				wrap.classList.add("snapping");
				btn.style.left = (at === "left" ? GAP : maxLeft()) + "px";
				settle = setTimeout(place, 220);
			});
			["pointercancel", "lostpointercapture"].forEach(function (name) {
				btn.addEventListener(name, function (e) {
					if (drag && e.pointerId === drag.id) cancelDrag();
				});
			});

			// The same moves without dragging: right-click, or the keyboard's menu key.
			var menu = document.createElement("div");
			menu.className = "menu";
			menu.hidden = true;
			menu.setAttribute("role", "menu");
			menu.setAttribute("aria-label", label);
			var actions = [
				function (p) { save({ side: p.side === "left" ? "right" : "left", y: p.y }); return true; },
				function (p) { save({ side: p.side, y: clamp(p.y - STEP / room(), 0, 1) }); },
				function (p) { save({ side: p.side, y: clamp(p.y + STEP / room(), 0, 1) }); },
				function () { save(null); return true; },
			];
			actions.forEach(function (act, i) {
				var item = document.createElement("button");
				item.type = "button";
				item.setAttribute("role", "menuitem");
				item.tabIndex = -1;
				item.textContent = menuLabels[i];
				item.addEventListener("click", function () {
					// Up and down leave the menu open, so they can be pressed again.
					var done = act(spot || { side: side, y: 1 });
					place();
					if (done) {
						closeMenu();
						btn.focus();
					}
				});
				menu.appendChild(item);
			});
			wrap.appendChild(menu);

			function placeMenu() {
				var at = wrap.classList.contains("left") ? "left" : "right";
				menu.style.left = menu.style.right = "";
				menu.style[at] = GAP + SIZE + 12 + "px";
				menu.style.top = clamp(btn.offsetTop + (SIZE - menu.offsetHeight) / 2, 12, window.innerHeight - menu.offsetHeight - 12) + "px";
			}
			closeMenu = function () {
				menu.hidden = true;
				wrap.classList.remove("menu-open");
			};
			btn.addEventListener("contextmenu", function (e) {
				if (wrap.classList.contains("open")) return;
				e.preventDefault();
				if (drag && drag.moving) return;
				if (drag) endDrag();
				dragged = true; // lifting the finger after a long press is not a click
				menu.hidden = false;
				wrap.classList.add("menu-open");
				placeMenu();
				menu.firstChild.focus();
			});
			menu.addEventListener("keydown", function (e) {
				var items = [].slice.call(menu.children);
				var i = items.indexOf(root.activeElement || document.activeElement);
				var next = { ArrowDown: i + 1, ArrowUp: i - 1 + items.length, Home: 0, End: items.length - 1 }[e.key];
				if (e.key === "Tab") closeMenu();
				else if (e.key === "Escape") {
					closeMenu();
					btn.focus();
				} else if (next !== undefined) {
					e.preventDefault();
					items[next % items.length].focus();
				}
				e.stopPropagation(); // not a shortcut for the page behind
			});

			function outside(e) {
				if (!host.isConnected) return document.removeEventListener("pointerdown", outside, true);
				if (!menu.hidden && e.composedPath().indexOf(menu) < 0) closeMenu();
			}
			function resized() {
				// The connector rebuilds the button when its settings change: let the old one go.
				if (!host.isConnected) return window.removeEventListener("resize", resized);
				place();
			}
			document.addEventListener("pointerdown", outside, true);
			window.addEventListener("resize", resized);
			place();
		}
	}

	if (document.body) build();
	else document.addEventListener("DOMContentLoaded", build);
})();
