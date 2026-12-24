(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const GEN_LABELS = {
    1: "Huidig",
    2: "Ouders",
    3: "Grootouders",
    4: "Overgrootouders",
    5: "Betovergrootouders",
    6: "Oudouders",
    7: "Oudgrootouders",
    8: "Oudovergrootouders",
    9: "Stamouders",
    10: "Stamgrootouders",
    11: "Stamovergrootouders",
    12: "Stambetovergrootouders",
    13: "Stamoudouders",
    14: "Stamoudgrootouders",
    15: "Stamoudovergrootouders",
    16: "Stamoudbetovergrootouders"
  };

  let DATA = null;
  let branchMap = {};
  let personMap = {};
  let activeView = "fan";
  let focusBranch = "all";
  let activeListBranch = "all";
  let activeTlBranch = "all";
  let activeRelBranch = "all";
  let activeMapBranch = "all";
  let activeMapEra = "all";
  let mapSidebarMode = "places"; // "places" | "journeys" | "lineage"
  let lineageSel = null; // { ids: [oldest ... youngest], title }
  let lineageStep = null; // null = whole line
  let lineageTimer = null;
  let showMapRoutes = true;
  let selectedPlaceId = null;
  let selectedJourneyKey = null;
  let activeMapRegion = "all";
  let mapView = null; // current viewBox { x, y, w, h }; null = follow the region preset
  let mapDragged = false;
  let searchQuery = "";
  let treeZoom = 1;
  let treeExpanded = false;
  let collapsedNodes = new Set();

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k.startsWith("on")) node.addEventListener(k.slice(2).toLowerCase(), v);
        else node.setAttribute(k, v);
      });
    }
    if (children) {
      children.forEach((c) => {
        if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      });
    }
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
    }
    if (text != null) node.textContent = text;
    return node;
  }

  function shortYear(str) {
    if (!str) return "";
    const m = str.match(/\d{4}/);
    return m ? (str.startsWith("ca.") ? "~" + m[0] : m[0]) : str;
  }

  function lifespan(p) {
    const b = shortYear(p.born);
    const d = shortYear(p.died);
    if (b && d) return b + "–" + d;
    if (b) return "*" + b;
    if (d) return "†" + d;
    return "";
  }

  function trunc(str, n) {
    if (!str) return "";
    return str.length > n ? str.slice(0, n - 1) + "…" : str;
  }

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function tintHex(hex, factor) {
    // factor 0..1 -> blend toward white
    const [r, g, b] = hexToRgb(hex);
    const nr = Math.round(r + (255 - r) * factor);
    const ng = Math.round(g + (255 - g) * factor);
    const nb = Math.round(b + (255 - b) * factor);
    return "rgb(" + nr + "," + ng + "," + nb + ")";
  }

  function initTabs() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-tab");
        document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + target));
        if (target === "kaart") renderMap();
      });
    });

    document.querySelectorAll(".view-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeView = btn.getAttribute("data-view");
        document.querySelectorAll(".view-btn").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
        document.getElementById("view-fan").classList.toggle("active", activeView === "fan");
        document.getElementById("view-tree").classList.toggle("active", activeView === "tree");
        if (activeView === "tree") renderTree();
        else renderFanChart();
      });
    });
  }

  function renderMetaAndKPIs() {
    document.getElementById("site-title").textContent = DATA.meta.title;
    document.getElementById("site-subtitle").textContent = DATA.meta.subtitle;
    document.getElementById("site-updated").textContent = "Bijgewerkt: " + DATA.meta.updated;
    document.getElementById("privacy-notice").textContent = DATA.meta.privacy_notice;
    document.getElementById("search-note").textContent = DATA.meta.search_note;

    const maxGen = Math.max(...DATA.people.map((p) => p.generation || 1));
    const years = [];
    DATA.people.forEach((p) => {
      [p.born, p.died].forEach((s) => {
        if (!s) return;
        const m = s.match(/\d{4}/);
        if (m) years.push(parseInt(m[0], 10));
      });
    });
    const minY = Math.min(...years);
    const maxY = Math.max(...years);
    const srcUrls = new Set();
    let newsCount = 0;
    DATA.people.forEach((p) => {
      (p.sources || []).forEach((s) => { if (s.url) srcUrls.add(s.url); });
      newsCount += (p.news || []).length;
    });
    (DATA.relatives || []).forEach((r) => {
      (r.sources || []).forEach((s) => { if (s.url) srcUrls.add(s.url); });
    });
    DATA.timeline.forEach((t) => { if (t.url) srcUrls.add(t.url); });

    const kpis = [
      { value: String(maxGen), label: "Generaties" },
      { value: minY + "–" + maxY, label: "Gedocumenteerd" },
      { value: String(DATA.people.length), label: "Overleden voorouders" },
      { value: String((DATA.relatives || []).length), label: "Zijtakken" },
      { value: String(srcUrls.size), label: "Archiefakten & kranten" }
    ];
    const grid = document.getElementById("kpi-grid");
    grid.innerHTML = "";
    kpis.forEach((k) => {
      grid.appendChild(el("div", { class: "kpi-item" }, [
        el("span", { class: "kpi-value", text: k.value }),
        el("span", { class: "kpi-label", text: k.label })
      ]));
    });
  }

  function renderBranchSummary() {
    const grid = document.getElementById("branch-summary");
    grid.innerHTML = "";
    DATA.branches.forEach((b) => {
      const card = el("button", {
        type: "button",
        class: "branch-card" + (focusBranch === b.id ? " focused" : ""),
        style: "border-top-color:" + b.color,
        onClick: () => {
          focusBranch = focusBranch === b.id ? "all" : b.id;
          activeListBranch = focusBranch;
          renderBranchSummary();
          renderFocusFilters();
          renderBranchFilters();
          renderPeople();
          if (activeView === "fan") renderFanChart();
          else renderTree();
        }
      }, [
        el("h3", { text: b.name }),
        el("div", { class: "branch-side", text: b.side + " · vanaf " + b.earliest_year }),
        el("span", { class: "badge " + (b.confirmed ? "badge-confirmed" : "badge-unconfirmed"), text: b.status_label }),
        el("p", { text: b.origin_summary })
      ]);
      grid.appendChild(card);
    });
  }

  function buildChips(containerId, allLabel, current, onChange) {
    const wrap = document.getElementById(containerId);
    wrap.innerHTML = "";
    wrap.appendChild(el("button", {
      type: "button",
      class: "chip" + (current === "all" ? " active" : ""),
      text: allLabel,
      onClick: () => onChange("all")
    }));
    DATA.branches.forEach((b) => {
      wrap.appendChild(el("button", {
        type: "button",
        class: "chip" + (current === b.id ? " active" : ""),
        onClick: () => onChange(b.id)
      }, [
        el("span", { class: "chip-dot", style: "background:" + b.color }),
        b.name
      ]));
    });
  }

  function renderFocusFilters() {
    buildChips("focus-filters", "Volledig overzicht", focusBranch, (id) => {
      focusBranch = id;
      renderBranchSummary();
      renderFocusFilters();
      if (activeView === "fan") renderFanChart();
      else renderTree();
    });
  }

  function renderBranchFilters() {
    buildChips("branch-filters", "Alle takken", activeListBranch, (id) => {
      activeListBranch = id;
      renderBranchFilters();
      renderPeople();
    });
  }

  // Resolve a pedigree node (string ID or living placeholder object)
  function resolveNode(nodeOrId) {
    if (typeof nodeOrId === "string") {
      const p = personMap[nodeOrId];
      if (!p) return null;
      return {
        id: p.id,
        name: p.name,
        shortName: p.name.split(" (")[0],
        dates: lifespan(p),
        branch: p.branch,
        generation: p.generation,
        living: false,
        person: p,
        children: (p.parents || []).map(resolveNode).filter(Boolean)
      };
    }
    return {
      id: nodeOrId.id,
      name: nodeOrId.label,
      shortName: nodeOrId.label,
      dates: nodeOrId.role || "",
      branch: nodeOrId.branch || null,
      generation: null,
      living: true,
      person: null,
      children: (nodeOrId.parents || []).map(resolveNode).filter(Boolean)
    };
  }

  function getFocusedRoot() {
    if (focusBranch === "all") return resolveNode(DATA.pedigree);
    const branchRoots = {
      "akkerman-hollak": DATA.pedigree.parents[0].parents[0],
      "kutterik-rolwes": DATA.pedigree.parents[0].parents[1],
      "wijngaard-zierts": DATA.pedigree.parents[1].parents[0],
      "wams-post": DATA.pedigree.parents[1].parents[1]
    };
    return resolveNode(branchRoots[focusBranch] || DATA.pedigree);
  }

  function maxTreeDepth(node) {
    if (!node || !node.children.length) return 0;
    return 1 + Math.max(...node.children.map(maxTreeDepth));
  }

  // Tooltip helpers
  const tooltipEl = () => document.getElementById("fan-tooltip");
  function showTooltip(ev, node) {
    const tt = tooltipEl();
    tt.innerHTML = "";
    if (node.living) {
      tt.appendChild(el("strong", { text: "In leven" }));
      tt.appendChild(el("div", { text: node.dates || "Geanonimiseerd (AVG)" }));
    } else {
      const p = node.person;
      const gLabel = GEN_LABELS[p.generation] ? "Gen " + p.generation + " · " + GEN_LABELS[p.generation] : "Gen " + p.generation;
      tt.appendChild(el("div", { class: "tt-gen", text: gLabel }));
      tt.appendChild(el("strong", { text: p.name }));
      const meta = [
        p.born ? "* " + p.born + (p.birthplace ? " (" + p.birthplace + ")" : "") : "",
        p.died ? "† " + p.died + (p.deathplace ? " (" + p.deathplace + ")" : "") : ""
      ].filter(Boolean);
      meta.forEach((m) => tt.appendChild(el("div", { text: m })));
      if (p.occupation) tt.appendChild(el("div", { style: "font-style:italic;color:#e6cca2;margin-top:2px", text: p.occupation }));
      if (p.badges && p.badges.length) {
        const bw = el("div", { class: "tt-badges" });
        p.badges.forEach((b) => bw.appendChild(el("span", { class: "micro-badge", style: "background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.28)", text: b })));
        tt.appendChild(bw);
      }
      tt.appendChild(el("div", { style: "font-size:0.75rem;color:#b6c2cf;margin-top:5px", text: "Klik voor archiefbronnen →" }));
    }
    tt.hidden = false;
    moveTooltip(ev);
  }

  function moveTooltip(ev) {
    const tt = tooltipEl();
    if (tt.hidden) return;
    const x = Math.min(window.innerWidth - 320, ev.clientX + 16);
    const y = Math.min(window.innerHeight - 160, Math.max(12, ev.clientY - 12));
    tt.style.left = x + "px";
    tt.style.top = y + "px";
  }

  function hideTooltip() {
    tooltipEl().hidden = true;
  }

  // =========================================================================
  // MODE A: Interactive SVG Fan Chart (Kwartierstaat-waaier)
  // =========================================================================
  function polar(cx, cy, r, deg) {
    const rad = (deg - 90) * Math.PI / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }

  function wedgePath(cx, cy, rIn, rOut, a0, a1) {
    const large = (a1 - a0) > 180 ? 1 : 0;
    const [x1, y1] = polar(cx, cy, rOut, a0);
    const [x2, y2] = polar(cx, cy, rOut, a1);
    const [x3, y3] = polar(cx, cy, rIn, a1);
    const [x4, y4] = polar(cx, cy, rIn, a0);
    return (
      "M " + x1.toFixed(2) + " " + y1.toFixed(2) +
      " A " + rOut + " " + rOut + " 0 " + large + " 1 " + x2.toFixed(2) + " " + y2.toFixed(2) +
      " L " + x3.toFixed(2) + " " + y3.toFixed(2) +
      " A " + rIn + " " + rIn + " 0 " + large + " 0 " + x4.toFixed(2) + " " + y4.toFixed(2) +
      " Z"
    );
  }

  function renderFanChart() {
    const svg = document.getElementById("fan-svg");
    svg.innerHTML = "";

    const root = getFocusedRoot();
    const depth = Math.min(maxTreeDepth(root), focusBranch === "all" ? 7 : 8);
    const cx = 560;
    const cy = 590;
    const maxR = 540;
    const startAngle = -110;
    const endAngle = 110;
    const innerR = 58;
    const ringStep = (maxR - innerR) / Math.max(depth, 1);

    // Subtle concentric backdrop guide rings
    for (let d = 1; d <= depth; d++) {
      svg.appendChild(svgEl("path", {
        d: wedgePath(cx, cy, innerR + (d - 1) * ringStep, innerR + d * ringStep, startAngle, endAngle),
        fill: d % 2 === 0 ? "#f5f0e6" : "#faf7f0",
        stroke: "#e6decb",
        "stroke-width": 1
      }));
    }

    const wedges = [];

    function walk(node, d, a0, a1, lineage) {
      const myLineage = lineage.concat(node.id);
      if (d === 0) {
        // Center hub
        const g = svgEl("g", { class: "fan-wedge" + (node.living ? " living" : "") });
        const b = node.branch ? branchMap[node.branch] : null;
        g.appendChild(svgEl("circle", {
          cx, cy, r: innerR - 2,
          fill: node.living ? "#e6e0d4" : (b ? b.color : "#1c3144"),
          stroke: "#ffffff",
          "stroke-width": 3
        }));
        g.appendChild(svgEl("text", {
          x: cx, y: cy - 6,
          "text-anchor": "middle",
          class: "fan-label " + (node.living ? "muted" : "light"),
          "font-size": 12
        }, trunc(node.shortName, 14)));
        g.appendChild(svgEl("text", {
          x: cx, y: cy + 11,
          "text-anchor": "middle",
          class: "fan-label " + (node.living ? "muted" : "light"),
          "font-size": 9.5,
          opacity: 0.85
        }, trunc(node.dates, 16)));
        attachWedgeEvents(g, node, myLineage, wedges);
        svg.appendChild(g);
      } else {
        const rIn = innerR + (d - 1) * ringStep;
        const rOut = innerR + d * ringStep;
        const b = node.branch ? branchMap[node.branch] : null;
        let fill = "#ece7dc";
        let textClass = "fan-label muted";
        if (!node.living && b) {
          const factor = Math.min(0.66, (d - 1) * 0.11);
          fill = tintHex(b.color, factor);
          textClass = d <= 3 ? "fan-label light" : "fan-label";
        }
        const g = svgEl("g", {
          class: "fan-wedge" + (node.living ? " living" : ""),
          "data-id": node.id
        });
        g.appendChild(svgEl("path", {
          d: wedgePath(cx, cy, rIn, rOut, a0, a1),
          fill,
          stroke: "#ffffff",
          "stroke-width": d <= 3 ? 2 : 1.15
        }));

        const midA = (a0 + a1) / 2;
        const span = a1 - a0;
        const rMid = (rIn + rOut) / 2;
        const [tx, ty] = polar(cx, cy, rMid, midA);

        if (span >= 3.2) {
          // Decide tangential vs radial label orientation
          const tangential = (span >= 14 && d <= 4) || (span >= 22);
          let rot = tangential ? midA : (midA - 90);
          if (tangential && midA > 90) rot += 180;
          if (!tangential && midA < 0) rot += 180;
          const fontSize = Math.max(7.2, Math.min(11.5, tangential ? 11.2 - d * 0.45 : span * 0.92));
          const maxChars = Math.max(6, Math.floor((tangential ? span * 0.55 : ringStep * 0.155) * (10 / fontSize)));

          const labelG = svgEl("g", { transform: "translate(" + tx.toFixed(1) + "," + ty.toFixed(1) + ") rotate(" + rot.toFixed(1) + ")" });
          if (tangential && node.dates && rOut - rIn >= 44) {
            labelG.appendChild(svgEl("text", { "text-anchor": "middle", y: -2, class: textClass, "font-size": fontSize.toFixed(1) }, trunc(node.shortName, maxChars)));
            labelG.appendChild(svgEl("text", { "text-anchor": "middle", y: fontSize, class: textClass, "font-size": (fontSize * 0.8).toFixed(1), opacity: 0.82 }, trunc(node.dates, maxChars)));
          } else {
            labelG.appendChild(svgEl("text", { "text-anchor": "middle", y: (fontSize * 0.34).toFixed(1), class: textClass, "font-size": fontSize.toFixed(1) }, trunc(node.shortName, maxChars)));
          }
          g.appendChild(labelG);
        }
        attachWedgeEvents(g, node, myLineage, wedges);
        svg.appendChild(g);
        wedges.push({ el: g, id: node.id });
      }

      if (d < depth && node.children.length > 0) {
        const slot = (a1 - a0) / node.children.length;
        node.children.forEach((child, idx) => {
          walk(child, d + 1, a0 + idx * slot, a0 + (idx + 1) * slot, myLineage);
        });
      }
    }

    walk(root, 0, startAngle, endAngle, []);

    // Decorative outer arc title caption
    svg.appendChild(svgEl("text", {
      x: cx, y: 656,
      "text-anchor": "middle",
      fill: "#5f6c78",
      "font-size": 12.5,
      "font-style": "italic"
    }, focusBranch === "all"
      ? "Volledige kwartierstaat-waaier — klik op een takkaart hierboven of kies Boomdiagram voor generaties 11–16"
      : (maxTreeDepth(root) > depth
        ? "Takfocus: " + (branchMap[focusBranch] ? branchMap[focusBranch].name : "") + " — eerste 8 ringen getoond; schakel naar Boomdiagram voor alle generaties t/m Gen 16"
        : "Takfocus: " + (branchMap[focusBranch] ? branchMap[focusBranch].name : "") + " — beweeg over elk vak voor details")));
  }

  function attachWedgeEvents(g, node, lineage, wedges) {
    g.addEventListener("mouseenter", (ev) => {
      showTooltip(ev, node);
      const set = new Set(lineage);
      wedges.forEach((w) => {
        w.el.classList.toggle("highlighted", set.has(w.id));
        w.el.classList.toggle("dimmed", !set.has(w.id));
      });
    });
    g.addEventListener("mousemove", moveTooltip);
    g.addEventListener("mouseleave", () => {
      hideTooltip();
      wedges.forEach((w) => {
        w.el.classList.remove("highlighted", "dimmed");
      });
    });
    if (!node.living) {
      g.addEventListener("click", () => openModal(node.id));
    }
  }

  // =========================================================================
  // MODE B: Interactive SVG Curved Pedigree Tree (Boomdiagram)
  // =========================================================================
  function applyTreeZoom() {
    document.getElementById("tree-canvas").style.transform = "scale(" + treeZoom + ")";
    document.getElementById("zoom-label").textContent = Math.round(treeZoom * 100) + "%";
  }

  function renderTree() {
    const root = getFocusedRoot();
    const cardW = 196;
    const cardH = 60;
    const colGap = 54;
    const rowGap = 14;
    const colStep = cardW + colGap;

    const visibleDepthDefault = focusBranch === "all" ? 4 : 6;

    function isExpanded(node, d) {
      if (!node.children.length) return false;
      if (collapsedNodes.has(node.id)) return false;
      if (treeExpanded) return true;
      return d < visibleDepthDefault;
    }

    // First pass: assign vertical leaf positions
    let nextY = 0;
    const positioned = [];
    const links = [];
    let maxD = 0;

    function layout(node, d) {
      maxD = Math.max(maxD, d);
      const expanded = isExpanded(node, d);
      let y;
      if (!expanded) {
        y = nextY;
        nextY += cardH + rowGap;
      } else {
        const childCoords = node.children.map((ch) => layout(ch, d + 1));
        y = (childCoords[0].y + childCoords[childCoords.length - 1].y) / 2;
        childCoords.forEach((cc) => {
          links.push({ from: { x: d * colStep + cardW, y: y + cardH / 2 }, to: { x: (d + 1) * colStep, y: cc.y + cardH / 2 }, branch: cc.node.branch || node.branch });
        });
      }
      const item = { node, d, x: d * colStep + 8, y, expanded };
      positioned.push(item);
      return item;
    }

    layout(root, 0);

    const totalW = (maxD + 1) * colStep + 24;
    const totalH = Math.max(200, nextY + 12);

    // Column headers in Dutch
    const hdr = document.getElementById("gen-headers");
    hdr.innerHTML = "";
    hdr.style.width = totalW + "px";
    const startGen = root.generation || 1;
    for (let d = 0; d <= maxD; d++) {
      const gNum = focusBranch === "all" ? (d + 1) : (startGen + d);
      const label = "Gen " + gNum + (GEN_LABELS[gNum] ? " · " + GEN_LABELS[gNum] : "");
      hdr.appendChild(el("div", { class: "gen-header-cell", style: "width:" + colStep + "px", text: label }));
    }

    const svg = document.getElementById("tree-svg");
    svg.innerHTML = "";
    svg.setAttribute("width", String(totalW));
    svg.setAttribute("height", String(totalH));
    svg.setAttribute("viewBox", "0 0 " + totalW + " " + totalH);

    // Draw smooth cubic-Bezier connectors
    links.forEach((lk) => {
      const b = lk.branch ? branchMap[lk.branch] : null;
      const mx = (lk.from.x + lk.to.x) / 2;
      svg.appendChild(svgEl("path", {
        class: "tree-link",
        stroke: b ? b.color : "#7e8a96",
        d: "M " + (lk.from.x + 8) + " " + lk.from.y + " C " + (mx + 8) + " " + lk.from.y + ", " + (mx + 8) + " " + lk.to.y + ", " + (lk.to.x + 8) + " " + lk.to.y
      }));
    });

    // Draw ancestor cards
    positioned.forEach((it) => {
      const { node, x, y, expanded } = it;
      const b = node.branch ? branchMap[node.branch] : null;
      const accent = node.living ? "#9aa5b1" : (b ? b.color : "#1c3144");
      const g = svgEl("g", { class: "tree-node" + (node.living ? " living" : ""), transform: "translate(" + x + "," + y + ")" });

      g.appendChild(svgEl("rect", {
        class: "node-rect",
        x: 0, y: 0, width: cardW, height: cardH, rx: 10,
        fill: node.living ? "#efeae0" : "#ffffff",
        stroke: "#d9cfbe",
        "stroke-width": 1.2
      }));
      g.appendChild(svgEl("rect", {
        x: 0, y: 0, width: 6, height: cardH, rx: 3,
        fill: accent
      }));
      g.appendChild(svgEl("text", {
        x: 14, y: 22,
        fill: node.living ? "#596571" : "#1d2935",
        "font-size": 12.2,
        "font-weight": 700,
        "font-family": "Palatino Linotype, Book Antiqua, Georgia, serif"
      }, trunc(node.shortName, 24)));
      g.appendChild(svgEl("text", {
        x: 14, y: 38,
        fill: "#5b6773",
        "font-size": 10.3
      }, trunc(node.dates || (node.person && node.person.birthplace) || "", 28)));

      if (!node.living && node.person) {
        const sub = node.person.badges && node.person.badges.length
          ? node.person.badges.slice(0, 2).join(" ")
          : (node.person.occupation || node.person.birthplace || "");
        g.appendChild(svgEl("text", {
          x: 14, y: 52,
          fill: "#8a5a2b",
          "font-size": 9.4,
          "font-weight": 600
        }, trunc(sub, 28)));
      }

      g.addEventListener("mouseenter", (ev) => showTooltip(ev, node));
      g.addEventListener("mousemove", moveTooltip);
      g.addEventListener("mouseleave", hideTooltip);
      if (!node.living) {
        g.addEventListener("click", () => openModal(node.id));
      }

      // Expand/collapse pill if node has parents
      if (node.children.length > 0) {
        const tg = svgEl("g", { class: "tree-toggle", transform: "translate(" + (cardW - 2) + "," + (cardH / 2) + ")" });
        tg.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 9, fill: expanded ? "#fff" : accent, stroke: accent, "stroke-width": 1.6 }));
        tg.appendChild(svgEl("text", { x: 0, y: 3.5, "text-anchor": "middle", "font-size": 11, "font-weight": 700, fill: expanded ? accent : "#fff" }, expanded ? "−" : "+"));
        tg.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (expanded) collapsedNodes.add(node.id);
          else {
            collapsedNodes.delete(node.id);
            if (!treeExpanded && it.d >= visibleDepthDefault) treeExpanded = true;
          }
          renderTree();
        });
        g.appendChild(tg);
      }

      svg.appendChild(g);
    });

    applyTreeZoom();
  }

  function initTreeControls() {
    document.getElementById("zoom-in").addEventListener("click", () => {
      treeZoom = Math.min(1.6, +(treeZoom + 0.15).toFixed(2));
      applyTreeZoom();
    });
    document.getElementById("zoom-out").addEventListener("click", () => {
      treeZoom = Math.max(0.4, +(treeZoom - 0.15).toFixed(2));
      applyTreeZoom();
    });
    document.getElementById("zoom-fit").addEventListener("click", () => {
      const vp = document.getElementById("tree-viewport");
      const svg = document.getElementById("tree-svg");
      const w = parseFloat(svg.getAttribute("width")) || 900;
      treeZoom = Math.max(0.42, Math.min(1.0, +((vp.clientWidth - 28) / w).toFixed(2)));
      applyTreeZoom();
    });
    document.getElementById("tree-expand-all").addEventListener("click", (ev) => {
      treeExpanded = !treeExpanded;
      collapsedNodes.clear();
      ev.currentTarget.textContent = treeExpanded ? "Compact weergeven" : "Alle generaties uitklappen";
      renderTree();
    });
  }

  // =========================================================================
  // People Cards, Timeline, Stories, Regions, Modal
  // =========================================================================
  function renderPeople() {
    const grid = document.getElementById("people-grid");
    grid.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();
    const list = DATA.people
      .filter((p) => activeListBranch === "all" || p.branch === activeListBranch)
      .filter((p) => {
        if (!q) return true;
        const newsHay = (p.news || []).map((n) => [n.title, n.excerpt, n.paper, n.date].filter(Boolean).join(" ")).join(" ");
        const hay = [p.name, p.born, p.birthplace, p.died, p.deathplace, p.occupation, p.bio, (p.badges || []).join(" "), (p.facts || []).join(" "), newsHay].filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (a.generation - b.generation) || a.name.localeCompare(b.name, "nl"));

    document.getElementById("people-count").textContent = list.length + " overleden voorouder(s) getoond";

    if (list.length === 0) {
      grid.appendChild(el("p", { class: "muted", text: "Geen voorouders gevonden voor deze zoekopdracht." }));
      return;
    }

    list.forEach((p) => {
      const b = branchMap[p.branch];
      const life = [
        p.born ? "* " + p.born + (p.birthplace ? " (" + p.birthplace + ")" : "") : "",
        p.died ? "† " + p.died + (p.deathplace ? " (" + p.deathplace + ")" : "") : ""
      ].filter(Boolean).join(" · ");

      const parts = [
        el("span", { class: "person-gen", text: "Gen " + p.generation + (GEN_LABELS[p.generation] ? " · " + GEN_LABELS[p.generation] : "") }),
        el("h3", { text: p.name }),
        el("div", { class: "person-meta", text: life || (p.birthplace || "Geen exacte datum") })
      ];
      if (p.occupation) parts.push(el("div", { class: "person-occ", text: p.occupation }));
      if ((p.badges && p.badges.length) || (p.news && p.news.length) || (p.facts && p.facts.length)) {
        const mb = el("div", { class: "micro-badges" });
        (p.badges || []).forEach((badge) => mb.appendChild(el("span", { class: "micro-badge", text: badge })));
        if (p.facts && p.facts.length) mb.appendChild(el("span", { class: "card-news-pill", text: p.facts.length + " weetjes" }));
        parts.push(mb);
      }

      grid.appendChild(el("button", {
        type: "button",
        class: "person-card",
        style: "border-left-color:" + (b ? b.color : "#1c3144"),
        onClick: () => openModal(p.id)
      }, parts));
    });
  }

  function renderTimeline() {
    buildChips("timeline-filters", "Alle takken", activeTlBranch, (id) => {
      activeTlBranch = id;
      renderTimeline();
    });
    const list = document.getElementById("timeline-list");
    list.innerHTML = "";
    DATA.timeline
      .filter((t) => activeTlBranch === "all" || t.branch === activeTlBranch)
      .forEach((t) => {
        const b = branchMap[t.branch];
        const children = [
          el("div", { class: "tl-head" }, [
            el("span", { class: "tl-date", text: t.date }),
            el("span", { class: "tl-type", text: t.event }),
            b ? el("span", { class: "tl-type", text: b.name }) : null
          ]),
          el("p", { class: "tl-text", text: t.text })
        ];
        if (t.url) children.push(el("a", { class: "tl-link", href: t.url, target: "_blank", rel: "noopener", text: "Bekijk akte op OpenArchieven →" }));
        list.appendChild(el("li", { class: "timeline-item", style: "--dot-color:" + (b ? b.color : "#1c3144") }, children));
      });
  }

  // =========================================================================
  // INTERACTIVE ARCHIVAL MAP (Kaart tab — Plaatsen & Levensreizen!)
  // =========================================================================
  function getMapProjection() {
    const shapes = DATA.map_shapes;
    const b = shapes.bounds;
    const W = 820;
    const H = 880;
    const cosLat = Math.cos(((b.lat_min + b.lat_max) / 2) * Math.PI / 180);
    const spanX = (b.lon_max - b.lon_min) * cosLat;
    const spanY = (b.lat_max - b.lat_min);
    const pad = 18;
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
    const offX = (W - spanX * scale) / 2;
    const offY = (H - spanY * scale) / 2;
    return {
      W, H,
      project(lon, lat) {
        return [
          offX + (lon - b.lon_min) * cosLat * scale,
          offY + (b.lat_max - lat) * scale
        ];
      },
      scalePerDegLon: cosLat * scale
    };
  }

  function ringToPath(ring, proj) {
    return ring.map((pt, i) => {
      const [x, y] = proj.project(pt[0], pt[1]);
      return (i === 0 ? "M " : "L ") + x.toFixed(1) + " " + y.toFixed(1);
    }).join(" ") + " Z";
  }

  function entryMatchesEra(entry, era) {
    if (era === "all") return true;
    const lo = entry.min_year;
    const hi = entry.max_year || lo;
    if (!lo) return false;
    if (era === "1500") return lo < 1600;
    if (era === "1600") return (hi >= 1600 && lo < 1700);
    if (era === "1700") return (hi >= 1700 && lo < 1800);
    if (era === "1800") return (hi >= 1800 && lo < 1900);
    if (era === "1900") return hi >= 1900;
    return true;
  }

  // ---- Generatiereis: one line followed parent -> child across centuries ----
  const CENTURY_COLORS = [
    { until: 1600, color: "#5b2a86", label: "16e eeuw" },
    { until: 1700, color: "#1f5f99", label: "17e" },
    { until: 1800, color: "#1f7a6b", label: "18e" },
    { until: 1900, color: "#b07a32", label: "19e" },
    { until: 9999, color: "#b23a48", label: "20e" }
  ];

  function centuryColor(year) {
    if (!year) return "#7f8f99";
    return CENTURY_COLORS.find((c) => year < c.until).color;
  }

  function childOf(id) {
    return DATA.people.find((p) => (p.parents || []).includes(id)) || null;
  }

  function chainDown(id) {
    const ids = [];
    let p = personMap[id];
    while (p && !ids.includes(p.id)) {
      ids.push(p.id);
      p = childOf(p.id);
    }
    return ids;
  }

  // Longest recorded ancestor path above a person, oldest first (excluding the person)
  function deepestAbove(id) {
    let best = [];
    ((personMap[id] || {}).parents || []).forEach((pid) => {
      const path = deepestAbove(pid).concat(pid);
      if (path.length > best.length) best = path;
    });
    return best;
  }

  function lineagePoint(id) {
    const p = personMap[id];
    const hits = [];
    DATA.places.forEach((pl) => {
      pl.entries.forEach((e) => {
        if (!e.is_relative && e.person_id === id) hits.push({ place: pl, entry: e });
      });
    });
    const born = hits.find((h) => h.entry.roles.some((r) => /Gebo|Gedoopt|Doop/i.test(r)));
    const hit = born || hits.slice().sort((a, b) => (a.entry.min_year || 9999) - (b.entry.min_year || 9999))[0] || null;
    const m = String(p.born || "").match(/\d{4}/);
    const year = m ? Number(m[0]) : (hit && hit.entry.min_year) || null;
    const others = hits.filter((h) => hit && h.place.id !== hit.place.id).map((h) => h.place.name.split(" (")[0]);
    const here = hit ? hit.place.name.split(" (")[0] : "plaats onbekend";
    // Without a birth entry on the map, show the recorded birthplace instead of implying birth here
    const where = born || !p.birthplace ? here : "geb. " + p.birthplace.split(" (")[0];
    return { person: p, place: hit ? hit.place : null, year, where, others: Array.from(new Set(others)) };
  }

  function stopLineage() {
    if (lineageTimer) clearInterval(lineageTimer);
    lineageTimer = null;
  }

  function selectLineage(ids, title) {
    stopLineage();
    lineageSel = { ids, title };
    lineageStep = null;
  }

  function followLineageFrom(personId) {
    const down = chainDown(personId);
    const ids = deepestAbove(personId).concat(down);
    selectLineage(ids, "Lijn van " + personMap[personId].name.split(" (")[0]);
    mapSidebarMode = "lineage";
    selectedPlaceId = null;
    selectedJourneyKey = null;
    activeMapBranch = "all";
    activeMapEra = "all";
    activeMapRegion = "all";
    mapView = null;
    document.querySelectorAll(".map-zoom-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-region") === "all"));
    openMapTab();
    renderMap();
  }

  function setLineageStep(step) {
    lineageStep = Math.max(0, Math.min(lineageSel.ids.length - 1, step));
    renderMap();
  }

  function toggleLineagePlay() {
    if (lineageTimer) {
      stopLineage();
      renderMap();
      return;
    }
    const last = lineageSel.ids.length - 1;
    lineageStep = (lineageStep === null || lineageStep >= last) ? 0 : lineageStep;
    lineageTimer = setInterval(() => {
      // stop when the user leaves the map or the line is finished
      if (!document.getElementById("tab-kaart").classList.contains("active")) {
        stopLineage();
        return;
      }
      if (lineageStep >= last) stopLineage();
      else lineageStep += 1;
      renderMap();
    }, 1700);
    renderMap();
  }

  function drawLineage(svg, proj, points) {
    const upto = lineageStep === null ? points.length - 1 : lineageStep;
    let prev = null;
    let seg = 0;
    points.forEach((pt, i) => {
      if (!pt.place) return;
      if (prev && prev.place.id !== pt.place.id) {
        const [x1, y1] = proj.project(prev.place.lon, prev.place.lat);
        const [x2, y2] = proj.project(pt.place.lon, pt.place.lat);
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const curve = Math.min(48, Math.max(14, dist * 0.2)) * (seg % 2 === 0 ? 1 : -1);
        const nx = dist > 0 ? -(y2 - y1) / dist : 0;
        const ny = dist > 0 ? (x2 - x1) / dist : 0;
        const dPath = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " Q " + ((x1 + x2) / 2 + nx * curve).toFixed(1) + " " + ((y1 + y2) / 2 + ny * curve).toFixed(1) + " " + x2.toFixed(1) + " " + y2.toFixed(1);
        const shown = i <= upto;
        svg.appendChild(svgEl("path", { d: dPath, fill: "none", stroke: "#ffffff", "stroke-width": 6, "stroke-linecap": "round", opacity: shown ? 0.9 : 0.25 }));
        svg.appendChild(svgEl("path", { d: dPath, fill: "none", stroke: centuryColor(pt.year), "stroke-width": 3.2, "stroke-linecap": "round", opacity: shown ? 1 : 0.18 }));
        seg += 1;
      }
      prev = pt;
    });

    const groups = {};
    points.forEach((pt, i) => {
      if (!pt.place) return;
      (groups[pt.place.id] = groups[pt.place.id] || { place: pt.place, idx: [] }).idx.push(i);
    });
    Object.values(groups).forEach((g) => {
      const [x, y] = proj.project(g.place.lon, g.place.lat);
      const current = lineageStep !== null && g.idx.includes(lineageStep);
      const seen = g.idx.filter((i) => i <= upto);
      const nums = g.idx.map((i) => i + 1);
      const tag = nums.length > 2 ? nums[0] + "–" + nums[nums.length - 1] : nums.join(",");
      const r = tag.length > 2 ? 14 : 11;
      const colorIdx = current ? lineageStep : (seen.length ? seen[seen.length - 1] : g.idx[0]);
      const node = svgEl("g", { class: "journey-stop-pin", transform: "translate(" + x.toFixed(1) + "," + y.toFixed(1) + ")", opacity: seen.length ? 1 : 0.3, style: "cursor:pointer" });
      if (current) node.appendChild(svgEl("circle", { class: "ring-gold", cx: 0, cy: 0, r: r + 6 }));
      node.appendChild(svgEl("circle", { cx: 0, cy: 0, r, fill: centuryColor(points[colorIdx].year) }));
      node.appendChild(svgEl("text", { x: 0, y: 3.6, "text-anchor": "middle", "font-size": 9.5 }, tag));
      node.addEventListener("click", () => {
        stopLineage();
        setLineageStep(g.idx[0]);
      });
      svg.appendChild(node);
      const label = svgEl("text", { x: x + r + 6, y: y + 4, class: "map-city-label", opacity: seen.length ? 1 : 0.35, "data-ax": x, "data-ay": y }, g.place.name.split(" (")[0]);
      svg.appendChild(label);
    });
  }

  function renderLineageSidebar(sb, points) {
    if (!lineageSel) {
      sb.appendChild(el("h3", { text: "Generatiereis" }));
      sb.appendChild(el("p", { class: "map-sidebar-meta", text: "Volg een familielijn van ouder op kind door de eeuwen heen. Kies een lijn, of open een persoonskaart en klik op 'Volg lijn door generaties'." }));
      const list = el("div", { class: "map-person-list" });
      (DATA.lineages || []).forEach((l) => {
        const start = personMap[l.start];
        if (!start || (activeMapBranch !== "all" && start.branch !== activeMapBranch)) return;
        const ids = chainDown(l.start);
        const b = branchMap[start.branch];
        list.appendChild(el("div", { class: "map-person-item", style: "border-left-color:" + (b ? b.color : "#1c3144") }, [
          el("button", {
            type: "button",
            class: "map-person-item-btn",
            onClick: () => {
              selectLineage(ids, l.title);
              renderMap();
            }
          }, [
            el("strong", { text: l.title }),
            el("div", { class: "map-person-sub", text: ids.length + " generaties" }),
            el("div", { class: "journey-route-line", text: l.subtitle })
          ])
        ]));
      });
      sb.appendChild(list);
      return;
    }

    sb.appendChild(el("button", {
      type: "button",
      class: "map-back-btn",
      text: "← Alle familielijnen",
      onClick: () => {
        stopLineage();
        lineageSel = null;
        renderMap();
      }
    }));
    sb.appendChild(el("h3", { text: lineageSel.title }));
    sb.appendChild(el("p", { class: "map-sidebar-meta", text: points.length + " generaties, van oud naar jong" }));

    const last = points.length - 1;
    const prevBtn = el("button", { type: "button", text: "← Vorige", onClick: () => { stopLineage(); setLineageStep(lineageStep === null ? last : lineageStep - 1); } });
    const playBtn = el("button", { type: "button", text: lineageTimer ? "❚❚ Pauze" : "▶ Afspelen", onClick: toggleLineagePlay });
    const nextBtn = el("button", { type: "button", text: "Volgende →", onClick: () => { stopLineage(); setLineageStep(lineageStep === null ? 0 : lineageStep + 1); } });
    if (lineageStep === 0) prevBtn.disabled = true;
    if (lineageStep === last) nextBtn.disabled = true;
    sb.appendChild(el("div", { class: "lineage-controls" }, [prevBtn, playBtn, nextBtn]));
    sb.appendChild(el("div", { class: "lineage-legend" }, CENTURY_COLORS.map((c) =>
      el("span", null, [el("i", { style: "background:" + c.color }), document.createTextNode(c.label)])
    )));

    if (lineageStep !== null) {
      const cur = points[lineageStep];
      const p = cur.person;
      sb.appendChild(el("div", { class: "lineage-card", style: "border-left-color:" + centuryColor(cur.year) }, [
        el("strong", { text: (lineageStep + 1) + ". " + p.name }),
        el("div", { text: lifespan(p) }),
        el("div", { text: cur.place ? "📍 op de kaart: " + cur.place.name : "Niet op de kaart" }),
        p.birthplace ? el("div", { text: "Geboren: " + p.birthplace }) : null,
        cur.others.length ? el("div", { text: "Ook in: " + cur.others.join(", ") }) : null,
        p.occupation ? el("div", { text: p.occupation }) : null,
        el("button", { type: "button", class: "map-mini-btn", text: "Persoonskaart & bronnen", onClick: () => { stopLineage(); renderMap(); openModal(p.id); } })
      ]));
    }

    points.forEach((pt, i) => {
      sb.appendChild(el("button", {
        type: "button",
        class: "lineage-step" + (i === lineageStep ? " active" : ""),
        onClick: () => { stopLineage(); setLineageStep(i); }
      }, [
        el("span", { class: "lineage-num", style: "background:" + centuryColor(pt.year), text: String(i + 1) }),
        el("span", null, [
          document.createTextNode(pt.person.name),
          el("small", { text: [pt.year, pt.where].filter(Boolean).join(" · ") })
        ])
      ]));
    });
  }

  function initMapControls() {
    initMapZoom();
    document.getElementById("map-toggle-routes").addEventListener("click", (ev) => {
      showMapRoutes = !showMapRoutes;
      ev.currentTarget.textContent = "Verhuisroutes: " + (showMapRoutes ? "Aan" : "Uit");
      ev.currentTarget.classList.toggle("tool-btn-accent", showMapRoutes);
      renderMap();
    });
    document.querySelectorAll(".map-zoom-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeMapRegion = btn.getAttribute("data-region");
        mapView = null;
        document.querySelectorAll(".map-zoom-btn").forEach((b) => b.classList.toggle("active", b === btn));
        applyMapViewBox();
      });
    });
  }

  const MAP_W = 820;
  const MAP_H = 880;
  const MAP_MAX_ZOOM = 12;
  const MAP_REGIONS = {
    all: [0, 0, 820, 880],
    noord: [360, 15, 445, 375],
    oost: [410, 215, 405, 425],
    west: [120, 140, 420, 440]
  };

  function regionView(region) {
    let box = MAP_REGIONS[region];
    if (region === "groningen") {
      const proj = getMapProjection();
      const [x1, y1] = proj.project(6.35, 53.42);
      const [x2, y2] = proj.project(7.25, 52.88);
      box = [x1, y1, x2 - x1, y2 - y1];
    }
    const [x, y, w, h] = box || MAP_REGIONS.all;
    // keep the map's aspect ratio so zooming never changes the height on screen
    const fw = Math.max(w, h * MAP_W / MAP_H);
    const fh = fw * MAP_H / MAP_W;
    return { x: x - (fw - w) / 2, y: y - (fh - h) / 2, w: fw, h: fh };
  }

  function clampView(v) {
    const w = Math.min(MAP_W, Math.max(MAP_W / MAP_MAX_ZOOM, v.w));
    const h = w * MAP_H / MAP_W;
    return { x: Math.min(MAP_W - w, Math.max(0, v.x)), y: Math.min(MAP_H - h, Math.max(0, v.y)), w, h };
  }

  function applyMapViewBox() {
    const svg = document.getElementById("map-svg");
    if (!mapView) mapView = clampView(regionView(activeMapRegion));
    svg.setAttribute("viewBox", [mapView.x, mapView.y, mapView.w, mapView.h].map((n) => n.toFixed(2)).join(" "));
    svg.classList.toggle("zoomed", mapView.w < MAP_W - 1);
    scaleMapMarks(svg);
  }

  // Pins and labels keep their on-screen size, so zooming spreads clusters apart
  function scaleMapMarks(svg) {
    const k = mapView.w / MAP_W;
    const around = (x, y) => "translate(" + x + "," + y + ") scale(" + k + ") translate(" + -x + "," + -y + ")";
    svg.querySelectorAll("g.map-pin, g.journey-stop-pin").forEach((g) => {
      if (!g.dataset.pos) g.dataset.pos = g.getAttribute("transform");
      g.setAttribute("transform", g.dataset.pos + " scale(" + k + ")");
    });
    svg.querySelectorAll(":scope > text").forEach((t) => {
      const x = t.dataset.ax || t.getAttribute("x") || 0;
      const y = t.dataset.ay || t.getAttribute("y") || 0;
      t.setAttribute("transform", around(Number(x), Number(y)));
    });
    svg.querySelectorAll("marker").forEach((m) => {
      if (!m.dataset.size) m.dataset.size = m.getAttribute("markerWidth");
      m.setAttribute("markerWidth", m.dataset.size * k);
      m.setAttribute("markerHeight", m.dataset.size * k);
    });
    svg.querySelectorAll(".map-deco").forEach((e) => { e.style.display = k < 0.99 ? "none" : ""; });
    svg.querySelectorAll(".map-minor-label").forEach((e) => { e.style.display = k < 0.34 ? "" : "none"; });
  }

  // Zoom around a point given as a fraction (0..1) of the visible map
  function zoomMap(factor, fx, fy) {
    const w = Math.min(MAP_W, Math.max(MAP_W / MAP_MAX_ZOOM, mapView.w / factor));
    const h = w * MAP_H / MAP_W;
    mapView = clampView({ x: mapView.x + (mapView.w - w) * fx, y: mapView.y + (mapView.h - h) * fy, w, h });
    applyMapViewBox();
  }

  function initMapZoom() {
    const svg = document.getElementById("map-svg");
    const frac = (ev) => {
      const r = svg.getBoundingClientRect();
      return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height, r];
    };
    svg.addEventListener("wheel", (ev) => {
      // at full view, scrolling down scrolls the page as usual
      if (ev.deltaY > 0 && mapView.w >= MAP_W) return;
      ev.preventDefault();
      const [fx, fy] = frac(ev);
      zoomMap(ev.deltaY < 0 ? 1.25 : 0.8, fx, fy);
    }, { passive: false });

    const pointers = new Map();
    let travelled = 0;
    svg.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size === 1) { travelled = 0; mapDragged = false; }
    });
    window.addEventListener("pointermove", (ev) => {
      const last = pointers.get(ev.pointerId);
      if (!last) return;
      const r = svg.getBoundingClientRect();
      const now = { x: ev.clientX, y: ev.clientY };
      const other = Array.from(pointers.entries()).find(([id]) => id !== ev.pointerId);
      if (other) {
        const o = other[1];
        const before = Math.hypot(last.x - o.x, last.y - o.y);
        const after = Math.hypot(now.x - o.x, now.y - o.y);
        if (before > 0) zoomMap(after / before, ((now.x + o.x) / 2 - r.left) / r.width, ((now.y + o.y) / 2 - r.top) / r.height);
        mapDragged = true;
      } else {
        travelled += Math.hypot(now.x - last.x, now.y - last.y);
        if (travelled > 4) mapDragged = true;
        if (mapDragged && mapView.w < MAP_W) {
          svg.classList.add("dragging");
          hideTooltip();
          mapView = clampView({ x: mapView.x - (now.x - last.x) * mapView.w / r.width, y: mapView.y - (now.y - last.y) * mapView.h / r.height, w: mapView.w, h: mapView.h });
          applyMapViewBox();
        }
      }
      pointers.set(ev.pointerId, now);
    });
    const release = (ev) => {
      pointers.delete(ev.pointerId);
      svg.classList.remove("dragging");
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    // a drag that ends on a pin must not count as a click
    svg.addEventListener("click", (ev) => {
      if (mapDragged) { ev.stopPropagation(); mapDragged = false; }
    }, true);

    document.getElementById("map-zoom-in").addEventListener("click", () => zoomMap(1.6, 0.5, 0.5));
    document.getElementById("map-zoom-out").addEventListener("click", () => zoomMap(0.625, 0.5, 0.5));
    document.getElementById("map-zoom-reset").addEventListener("click", () => {
      activeMapRegion = "all";
      mapView = null;
      document.querySelectorAll(".map-zoom-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-region") === "all"));
      applyMapViewBox();
    });
  }

  function openMapTab() {
    document.getElementById("person-modal").hidden = true;
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tab") === "kaart"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-kaart"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function jumpToPlaceOnMap(placeId) {
    selectedJourneyKey = null;
    selectedPlaceId = placeId;
    mapSidebarMode = "places";
    stopLineage();
    activeMapBranch = "all";
    activeMapEra = "all";
    activeMapRegion = "all";
    mapView = null;
    document.querySelectorAll(".map-zoom-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-region") === "all"));
    openMapTab();
    renderMap();
  }

  function jumpToJourneyOnMap(journeyKey) {
    selectedPlaceId = null;
    selectedJourneyKey = journeyKey;
    mapSidebarMode = "journeys";
    stopLineage();
    activeMapBranch = "all";
    activeMapEra = "all";
    activeMapRegion = "all";
    mapView = null;
    document.querySelectorAll(".map-zoom-btn").forEach((b) => b.classList.toggle("active", b.getAttribute("data-region") === "all"));
    openMapTab();
    renderMap();
  }

  function renderMap() {
    if (!DATA.map_shapes || !DATA.places) return;
    buildChips("map-branch-filters", "Alle takken", activeMapBranch, (id) => {
      activeMapBranch = id;
      selectedPlaceId = null;
      selectedJourneyKey = null;
      renderMap();
    });

    const mapNote = document.getElementById("map-note");
    if (mapNote) {
      mapNote.textContent = "Bekijk alle " + DATA.places.length + " woon-, geboorte- en overlijdensplaatsen — én volg via Levensreizen precies hoe individuele voorouders tijdens hun leven verhuisden (1 → 2 → 3).";
    }
    const eraWrap = document.getElementById("map-era-filters");
    eraWrap.innerHTML = "";
    [["all", "Alle eeuwen"], ["1500", "16e eeuw"], ["1600", "17e eeuw"], ["1700", "18e eeuw"], ["1800", "19e eeuw"], ["1900", "20e eeuw"]].forEach(([val, lbl]) => {
      eraWrap.appendChild(el("button", {
        type: "button",
        class: "chip" + (activeMapEra === val ? " active" : ""),
        text: lbl,
        onClick: () => {
          activeMapEra = val;
          selectedPlaceId = null;
          selectedJourneyKey = null;
          renderMap();
        }
      }));
    });

    const proj = getMapProjection();
    const shapes = DATA.map_shapes;
    const svg = document.getElementById("map-svg");
    svg.innerHTML = "";
    applyMapViewBox();

    const defs = svgEl("defs");
    DATA.branches.forEach((br) => {
      const mk = svgEl("marker", {
        id: "arrow-" + br.id,
        viewBox: "0 0 10 10",
        refX: 8, refY: 5,
        markerWidth: 5, markerHeight: 5,
        orient: "auto-start-reverse"
      });
      mk.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: br.color, opacity: 0.8 }));
      defs.appendChild(mk);

      const mkBig = svgEl("marker", {
        id: "arrow-big-" + br.id,
        viewBox: "0 0 10 10",
        refX: 7, refY: 5,
        markerWidth: 6.5, markerHeight: 6.5,
        orient: "auto-start-reverse"
      });
      mkBig.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: br.color }));
      defs.appendChild(mkBig);
    });
    svg.appendChild(defs);

    // Backdrops + 12 Dutch provinces
    svg.appendChild(svgEl("path", { d: ringToPath(shapes.de_backdrop, proj), class: "map-neighbor" }));
    svg.appendChild(svgEl("path", { d: ringToPath(shapes.be_backdrop, proj), class: "map-neighbor" }));
    shapes.provinces.forEach((prov) => {
      prov.rings.forEach((ring) => {
        svg.appendChild(svgEl("path", { d: ringToPath(ring, proj), class: "map-province" }));
      });
    });

    // Subtle geography labels
    const [dx, dy] = proj.project(7.32, 52.86);
    svg.appendChild(svgEl("text", { x: dx, y: dy, "text-anchor": "middle", class: "map-prov-label", "font-size": 10 }, "EMSLAND (DE)"));
    const [nx, ny] = proj.project(4.10, 52.95);
    svg.appendChild(svgEl("text", { x: nx, y: ny, "text-anchor": "middle", fill: "#6f8a9c", "font-size": 11, "font-style": "italic", "font-family": "Palatino Linotype, Georgia, serif" }, "Noordzee"));
    const [zx, zy] = proj.project(5.32, 52.73);
    svg.appendChild(svgEl("text", { x: zx, y: zy, "text-anchor": "middle", fill: "#6f8a9c", "font-size": 9.5, "font-style": "italic", "font-family": "Palatino Linotype, Georgia, serif" }, "IJsselmeer /"));
    svg.appendChild(svgEl("text", { x: zx, y: zy + 11, "text-anchor": "middle", fill: "#6f8a9c", "font-size": 9.5, "font-style": "italic", "font-family": "Palatino Linotype, Georgia, serif" }, "Zuiderzee"));

    shapes.labels.forEach((lb) => {
      const [x, y] = proj.project(lb.lon, lb.lat);
      svg.appendChild(svgEl("text", { x, y, "text-anchor": "middle", class: "map-prov-label" }, lb.name));
    });

    const [bx1, by1] = proj.project(7.05, 52.66);
    const [bx2, by2] = proj.project(7.21, 53.00);
    svg.appendChild(svgEl("line", { x1: bx1, y1: by1, x2: bx2, y2: by2, class: "map-border-de" }));

    const allPlaceById = {};
    DATA.places.forEach((pl) => { allPlaceById[pl.id] = pl; });

    // Filtered places
    const placeById = {};
    const filteredPlaces = [];
    DATA.places.forEach((pl) => {
      const ents = pl.entries.filter((e) =>
        (activeMapBranch === "all" || e.branch === activeMapBranch) &&
        entryMatchesEra(e, activeMapEra)
      );
      if (ents.length > 0) {
        const obj = { ...pl, filteredEntries: ents };
        filteredPlaces.push(obj);
        placeById[pl.id] = obj;
      }
    });

    // Filtered lifetime journeys
    const journeyByKey = {};
    const filteredJourneys = (DATA.journeys || []).filter((j) => {
      journeyByKey[j.key] = j;
      return (activeMapBranch === "all" || j.branch === activeMapBranch) && entryMatchesEra(j, activeMapEra);
    });
    const activeJourney = selectedJourneyKey ? journeyByKey[selectedJourneyKey] : null;
    const linePoints = (mapSidebarMode === "lineage" && lineageSel) ? lineageSel.ids.map(lineagePoint) : null;
    const isolated = Boolean(activeJourney || linePoints);

    // Background migration arcs (only when no individual journey is isolated)
    if (showMapRoutes && !isolated && DATA.migrations) {
      DATA.migrations.forEach((rt) => {
        if (activeMapBranch !== "all" && rt.branch !== activeMapBranch) return;
        if (!placeById[rt.from] || !placeById[rt.to]) return;
        const f = placeById[rt.from];
        const t = placeById[rt.to];
        const [x1, y1] = proj.project(f.lon, f.lat);
        const [x2, y2] = proj.project(t.lon, t.lat);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const curve = Math.min(34, dist * 0.2);
        const nxv = dist > 0 ? -(y2 - y1) / dist : 0;
        const nyv = dist > 0 ? (x2 - x1) / dist : 0;
        const br = branchMap[rt.branch];
        svg.appendChild(svgEl("path", {
          class: "map-route",
          stroke: br ? br.color : "#1c3144",
          "marker-end": "url(#arrow-" + rt.branch + ")",
          d: "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " Q " + (mx + nxv * curve).toFixed(1) + " " + (my + nyv * curve).toFixed(1) + " " + x2.toFixed(1) + " " + y2.toFixed(1)
        }));
      });
    }

    // Draw place pins (dimmed when following an individual journey!)
    const sortedPins = filteredPlaces.slice().sort((a, b) => a.filteredEntries.length - b.filteredEntries.length);
    sortedPins.forEach((pl) => {
      const [x, y] = proj.project(pl.lon, pl.lat);
      const count = pl.filteredEntries.length;
      const r = pl.kind === "water" ? 11 : Math.min(18, Math.max(6.5, 5.5 + Math.sqrt(count) * 2.8));
      const bCounts = {};
      pl.filteredEntries.forEach((e) => { bCounts[e.branch] = (bCounts[e.branch] || 0) + 1; });
      const topBranch = Object.entries(bCounts).sort((a, b) => b[1] - a[1])[0][0];
      const color = activeMapBranch !== "all" ? (branchMap[activeMapBranch]?.color || "#1c3144") : (pl.kind === "water" ? "#2d6478" : (branchMap[topBranch]?.color || "#1c3144"));

      const g = svgEl("g", {
        class: "map-pin" + (selectedPlaceId === pl.id ? " selected" : "") + (isolated ? " dimmed" : ""),
        transform: "translate(" + x.toFixed(1) + "," + y.toFixed(1) + ")"
      });
      g.appendChild(svgEl("circle", { class: "pin-main", cx: 0, cy: 0, r: r.toFixed(1), fill: color }));
      if (pl.kind === "water") {
        g.appendChild(svgEl("text", { x: 0, y: 4, "text-anchor": "middle", "font-size": 11 }, "⛵"));
      } else if (count >= 3 || selectedPlaceId === pl.id) {
        g.appendChild(svgEl("text", { x: 0, y: 3.6, "text-anchor": "middle", "font-size": count >= 10 ? 9.5 : 10 }, String(count)));
      }

      if (!isolated) {
        g.addEventListener("mouseenter", (ev) => {
          const tt = tooltipEl();
          tt.innerHTML = "";
          tt.appendChild(el("div", { class: "tt-gen", text: pl.region }));
          tt.appendChild(el("strong", { text: pl.name }));
          tt.appendChild(el("div", { text: count + " persoon/personen" + (pl.min_year ? " (" + pl.min_year + (pl.max_year && pl.max_year !== pl.min_year ? "–" + pl.max_year : "") + ")" : "") }));
          tt.appendChild(el("div", { style: "font-size:0.75rem;color:#e6cca2;margin-top:3px", text: "Klik voor details →" }));
          tt.hidden = false;
          moveTooltip(ev);
        });
        g.addEventListener("mousemove", moveTooltip);
        g.addEventListener("mouseleave", hideTooltip);
      }
      g.addEventListener("click", () => {
        selectedJourneyKey = null;
        selectedPlaceId = pl.id;
        mapSidebarMode = "places";
        stopLineage();
        renderMap();
      });
      svg.appendChild(g);

      if (!isolated && (pl.major || selectedPlaceId === pl.id)) {
        svg.appendChild(svgEl("text", { x: x + r + 5, y: y + 4, class: "map-city-label", "data-ax": x, "data-ay": y }, pl.name.split(" (")[0]));
      } else if (!isolated) {
        // shown only when zoomed in far enough
        svg.appendChild(svgEl("text", { x: x + r + 5, y: y + 4, class: "map-city-label map-minor-label", "data-ax": x, "data-ay": y }, pl.name.split(" (")[0]));
      }
    });

    // Draw ACTIVE individual lifetime journey overlay (1 -> 2 -> 3 -> 4!)
    if (activeJourney) {
      const brColor = branchMap[activeJourney.branch]?.color || "#1c3144";
      // Subtle white under-halo + directional curved segments
      for (let i = 0; i < activeJourney.stops.length - 1; i++) {
        const s1 = activeJourney.stops[i];
        const s2 = activeJourney.stops[i + 1];
        const p1 = allPlaceById[s1.place_id];
        const p2 = allPlaceById[s2.place_id];
        if (!p1 || !p2 || s1.place_id === s2.place_id) continue;
        const [x1, y1] = proj.project(p1.lon, p1.lat);
        const [x2, y2] = proj.project(p2.lon, p2.lat);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const curve = Math.min(48, Math.max(22, dist * 0.22));
        // Alternate curvature if returning along same corridor!
        const dir = i % 2 === 0 ? 1 : -1;
        const nxv = dist > 0 ? -(y2 - y1) / dist : 0;
        const nyv = dist > 0 ? (x2 - x1) / dist : 0;
        const dPath = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " Q " + (mx + nxv * curve * dir).toFixed(1) + " " + (my + nyv * curve * dir).toFixed(1) + " " + x2.toFixed(1) + " " + y2.toFixed(1);
        svg.appendChild(svgEl("path", { d: dPath, fill: "none", stroke: "#ffffff", "stroke-width": 6.2, "stroke-linecap": "round", opacity: 0.9 }));
        svg.appendChild(svgEl("path", {
          d: dPath,
          class: "map-journey-line",
          stroke: brColor,
          "marker-end": "url(#arrow-big-" + activeJourney.branch + ")"
        }));
      }

      // Group stop numbers by place_id so return trips show e.g. "1,4" cleanly!
      const grouped = {};
      const stopOrder = [];
      activeJourney.stops.forEach((st, idx) => {
        if (!grouped[st.place_id]) {
          grouped[st.place_id] = { nums: [], years: [], labels: [] };
          stopOrder.push(st.place_id);
        }
        grouped[st.place_id].nums.push(idx + 1);
        grouped[st.place_id].years.push(st.year);
        grouped[st.place_id].labels.push(st.label);
      });

      stopOrder.forEach((plId) => {
        const pl = allPlaceById[plId];
        if (!pl) return;
        const info = grouped[plId];
        const [x, y] = proj.project(pl.lon, pl.lat);
        const tag = info.nums.join(",");
        const r = tag.length > 1 ? 15 : 13;
        const g = svgEl("g", { class: "journey-stop-pin", transform: "translate(" + x.toFixed(1) + "," + y.toFixed(1) + ")" });
        g.appendChild(svgEl("circle", { class: "ring-gold", cx: 0, cy: 0, r: r + 4 }));
        g.appendChild(svgEl("circle", { cx: 0, cy: 0, r, fill: brColor }));
        g.appendChild(svgEl("text", { x: 0, y: 4, "text-anchor": "middle", "font-size": tag.length > 2 ? 9.5 : 11 }, tag));
        svg.appendChild(g);
        svg.appendChild(svgEl("text", {
          x: x + r + 8,
          y: y + 4,
          class: "map-city-label",
          "data-ax": x,
          "data-ay": y,
          "font-size": 12
        }, pl.name.split(" (")[0] + " (" + info.years.join(" / ") + ")"));
      });
    }

    if (linePoints) drawLineage(svg, proj, linePoints);

    // Compass rose & scale bar
    const cg = svgEl("g", { class: "map-deco", transform: "translate(66, 78)", opacity: 0.72 });
    cg.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 22, fill: "rgba(255,255,255,0.45)", stroke: "#7f8f99", "stroke-width": 1 }));
    cg.appendChild(svgEl("path", { d: "M 0 -18 L 4 0 L 0 18 L -4 0 Z", fill: "#1c3144" }));
    cg.appendChild(svgEl("path", { d: "M -18 0 L 0 -4 L 18 0 L 0 4 Z", fill: "#b07a32" }));
    cg.appendChild(svgEl("text", { x: 0, y: -25, "text-anchor": "middle", fill: "#1c3144", "font-size": 10, "font-weight": 700 }, "N"));
    svg.appendChild(cg);

    const barPx = 0.725 * proj.scalePerDegLon;
    const sg = svgEl("g", { class: "map-deco", transform: "translate(34, 838)", opacity: 0.8 });
    sg.appendChild(svgEl("line", { x1: 0, y1: 0, x2: barPx.toFixed(1), y2: 0, stroke: "#1c3144", "stroke-width": 2.4 }));
    sg.appendChild(svgEl("line", { x1: 0, y1: -5, x2: 0, y2: 5, stroke: "#1c3144", "stroke-width": 2 }));
    sg.appendChild(svgEl("line", { x1: barPx.toFixed(1), y1: -5, x2: barPx.toFixed(1), y2: 5, stroke: "#1c3144", "stroke-width": 2 }));
    sg.appendChild(svgEl("text", { x: (barPx / 2).toFixed(1), y: -9, "text-anchor": "middle", fill: "#1c3144", "font-size": 10, "font-weight": 700 }, "ca. 50 km"));
    svg.appendChild(sg);

    applyMapViewBox();
    renderMapSidebar(filteredPlaces, placeById, filteredJourneys, activeJourney, allPlaceById, linePoints);
  }

  function renderMapSidebar(filteredPlaces, placeById, filteredJourneys, activeJourney, allPlaceById, linePoints) {
    const sb = document.getElementById("map-sidebar");
    sb.innerHTML = "";

    // Mode switcher: Plaatsen | Levensreizen
    sb.appendChild(el("div", { class: "map-mode-switch" }, [
      el("button", {
        type: "button",
        class: "map-mode-btn" + (mapSidebarMode === "places" ? " active" : ""),
        text: "Plaatsen (" + filteredPlaces.length + ")",
        onClick: () => {
          mapSidebarMode = "places";
          selectedJourneyKey = null;
          stopLineage();
          renderMap();
        }
      }),
      el("button", {
        type: "button",
        class: "map-mode-btn" + (mapSidebarMode === "journeys" ? " active" : ""),
        text: "Levensreizen (" + filteredJourneys.length + ")",
        onClick: () => {
          mapSidebarMode = "journeys";
          selectedPlaceId = null;
          stopLineage();
          renderMap();
        }
      }),
      el("button", {
        type: "button",
        class: "map-mode-btn" + (mapSidebarMode === "lineage" ? " active" : ""),
        text: "Generatiereis",
        onClick: () => {
          mapSidebarMode = "lineage";
          selectedPlaceId = null;
          selectedJourneyKey = null;
          renderMap();
        }
      })
    ]));

    if (mapSidebarMode === "lineage") {
      renderLineageSidebar(sb, linePoints || []);
      return;
    }

    // Active individual journey itinerary
    if (activeJourney) {
      const b = branchMap[activeJourney.branch];
      sb.appendChild(el("button", {
        type: "button",
        class: "map-back-btn",
        text: "← Alle levensreizen (" + filteredJourneys.length + ")",
        onClick: () => {
          selectedJourneyKey = null;
          renderMap();
        }
      }));
      if (b) sb.appendChild(el("span", { class: "badge badge-confirmed", style: "background:" + tintHex(b.color, 0.85) + ";color:" + b.color + ";border-color:" + tintHex(b.color, 0.55) + ";margin-bottom:6px", text: b.name }));
      sb.appendChild(el("h3", { text: activeJourney.name }));
      sb.appendChild(el("p", {
        class: "map-sidebar-meta",
        text: [activeJourney.years, activeJourney.role, activeJourney.stops.length + " stappen"].filter(Boolean).join(" · ")
      }));

      const ol = el("ol", { class: "journey-steps" });
      activeJourney.stops.forEach((st, idx) => {
        const pl = allPlaceById[st.place_id];
        ol.appendChild(el("li", { class: "journey-step" }, [
          el("span", { class: "journey-step-num", style: "background:" + (b ? b.color : "#1c3144"), text: String(idx + 1) }),
          el("div", { class: "journey-step-head" }, [
            document.createTextNode(pl ? pl.name : st.place_id),
            el("span", { class: "journey-step-year", text: st.year })
          ]),
          el("div", { class: "journey-step-desc", text: st.label })
        ]));
      });
      sb.appendChild(ol);

      sb.appendChild(el("button", {
        type: "button",
        class: "modal-map-btn",
        text: "Open persoonskaart (bronnen & krant) →",
        onClick: () => openModal(activeJourney.person_id)
      }));
      return;
    }

    // List of Levensreizen
    if (mapSidebarMode === "journeys") {
      sb.appendChild(el("h3", { text: "Levensreizen (" + filteredJourneys.length + ")" }));
      sb.appendChild(el("p", { class: "map-sidebar-meta", text: "Klik op een persoon om precies te volgen hoe hij of zij tijdens het leven van plaats naar plaats trok." }));
      const list = el("div", { class: "map-person-list" });
      filteredJourneys
        .slice()
        .sort((a, b) => (b.stops.length - a.stops.length) || ((a.min_year || 9999) - (b.min_year || 9999)))
        .forEach((j) => {
          const b = branchMap[j.branch];
          const routeTxt = j.stops.map((s) => (allPlaceById[s.place_id] ? allPlaceById[s.place_id].name.split(" (")[0] : s.place_id)).join(" → ");
          list.appendChild(el("div", { class: "map-person-item", style: "border-left-color:" + (b ? b.color : "#1c3144") }, [
            el("button", {
              type: "button",
              class: "map-person-item-btn",
              onClick: () => {
                selectedJourneyKey = j.key;
                renderMap();
              }
            }, [
              el("strong", { text: j.name }),
              el("div", { class: "map-person-sub", text: j.years + " · " + j.stops.length + " stappen" }),
              el("div", { class: "journey-route-line", text: routeTxt })
            ])
          ]));
        });
      sb.appendChild(list);
      return;
    }

    // Selected place detail view
    const sel = selectedPlaceId ? placeById[selectedPlaceId] : null;
    if (sel) {
      const journeyKeySet = new Set((DATA.journeys || []).map((j) => j.key));
      sb.appendChild(el("button", {
        type: "button",
        class: "map-back-btn",
        text: "← Alle plaatsen (" + filteredPlaces.length + ")",
        onClick: () => {
          selectedPlaceId = null;
          renderMap();
        }
      }));
      sb.appendChild(el("h3", { text: sel.name }));
      sb.appendChild(el("p", {
        class: "map-sidebar-meta",
        text: sel.region + " · " + sel.filteredEntries.length + " persoon/personen" + (sel.min_year ? " · " + sel.min_year + (sel.max_year && sel.max_year !== sel.min_year ? "–" + sel.max_year : "") : "")
      }));

      const list = el("div", { class: "map-person-list" });
      sel.filteredEntries.forEach((e) => {
        const b = branchMap[e.branch];
        const jKey = e.is_relative ? ("r:" + e.relative_id) : ("p:" + e.person_id);
        const cardKids = [
          el("button", {
            type: "button",
            class: "map-person-item-btn",
            onClick: () => openModal(e.person_id)
          }, [
            el("strong", { text: e.name }),
            el("div", { class: "map-person-sub", text: [e.roles.join(" / "), e.years].filter(Boolean).join(" · ") }),
            e.occupation ? el("div", { class: "map-person-sub", style: "font-style:italic", text: e.occupation }) : null
          ])
        ];
        if (journeyKeySet.has(jKey)) {
          cardKids.push(el("button", {
            type: "button",
            class: "map-mini-btn",
            text: "🧭 Volg levensreis",
            onClick: () => {
              selectedPlaceId = null;
              selectedJourneyKey = jKey;
              mapSidebarMode = "journeys";
              renderMap();
            }
          }));
        }
        list.appendChild(el("div", { class: "map-person-item", style: "border-left-color:" + (b ? b.color : "#1c3144") }, cardKids));
      });
      sb.appendChild(list);
      return;
    }

    // Overview list of places
    sb.appendChild(el("h3", { text: "Plaatsen (" + filteredPlaces.length + ")" }));
    sb.appendChild(el("p", { class: "map-sidebar-meta", text: "Klik op een plaats op de kaart of in deze lijst — of kies 'Levensreizen' om verplaatsingen per persoon te volgen." }));
    const ul = el("ul", { class: "map-place-list" });
    filteredPlaces
      .slice()
      .sort((a, b) => (b.filteredEntries.length - a.filteredEntries.length) || a.name.localeCompare(b.name, "nl"))
      .forEach((pl) => {
        ul.appendChild(el("li", null, [
          el("button", {
            type: "button",
            class: "map-place-row",
            onClick: () => {
              selectedPlaceId = pl.id;
              renderMap();
            }
          }, [
            el("span", null, [
              el("strong", { text: pl.name }),
              el("br"),
              el("span", { class: "muted", style: "font-size:0.78rem", text: pl.region })
            ]),
            el("span", { class: "map-place-count", text: String(pl.filteredEntries.length) })
          ])
        ]));
      });
    sb.appendChild(ul);
  }

  function renderRelatives() {
    buildChips("relatives-filters", "Alle takken", activeRelBranch, (id) => {
      activeRelBranch = id;
      renderRelatives();
    });
    const grid = document.getElementById("relatives-grid");
    grid.innerHTML = "";
    const list = (DATA.relatives || []).filter((r) => activeRelBranch === "all" || r.branch === activeRelBranch);
    if (list.length === 0) {
      grid.appendChild(el("p", { class: "muted", text: "Geen zijtak-familieleden voor deze tak." }));
      return;
    }
    list.forEach((r) => {
      const b = branchMap[r.branch];
      const life = [r.born ? "* " + r.born : "", r.died ? "† " + r.died : ""].filter(Boolean).join(" · ");
      const kids = [
        el("span", { class: "relative-rel", text: r.relation_label }),
        el("h3", { text: r.name }),
        life ? el("div", { class: "relative-meta", text: life }) : null,
        r.role ? el("div", { class: "person-occ", text: r.role }) : null
      ];
      if (r.badges && r.badges.length) {
        const mb = el("div", { class: "micro-badges" });
        r.badges.forEach((badge) => mb.appendChild(el("span", { class: "micro-badge", text: badge })));
        kids.push(mb);
      }
      if (r.summary) kids.push(el("p", { class: "relative-summary", text: r.summary }));
      if (r.facts && r.facts.length) {
        const ul = el("ul", { class: "modal-facts" });
        r.facts.forEach((f) => ul.appendChild(el("li", { text: f })));
        kids.push(ul);
      }
      if (r.sources && r.sources.length) {
        const su = el("ul", { class: "modal-sources" });
        r.sources.forEach((s) => {
          su.appendChild(s.url
            ? el("li", null, [el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.label })])
            : el("li", { text: s.label }));
        });
        kids.push(su);
      }
      if (r.related_to && personMap[r.related_to]) {
        kids.push(el("button", {
          type: "button",
          class: "relative-link-btn",
          text: "Bekijk directe voorouder: " + personMap[r.related_to].name + " →",
          onClick: () => openModal(r.related_to)
        }));
      }
      grid.appendChild(el("article", { class: "relative-card", style: "border-left-color:" + (b ? b.color : "#1c3144") }, kids));
    });
  }

  function renderStories() {
    const note = document.getElementById("stories-note");
    if (note) {
      note.textContent = DATA.stories.length + " waargebeurde familieverhalen rechtstreeks uit geboorte-, doop-, huwelijks-, overlijdensaktes, historische kranten en monografieën (1520–2003).";
    }
    const grid = document.getElementById("stories-grid");
    grid.innerHTML = "";
    DATA.stories.forEach((s) => {
      const b = branchMap[s.branch];
      grid.appendChild(el("article", { class: "story-card", style: "border-top-color:" + (b ? b.color : "#b07a32") }, [
        el("p", { class: "story-era", text: s.era + (b ? " · " + b.name : "") }),
        el("h3", { text: s.title }),
        el("p", { text: s.body })
      ]));
    });
  }

  function renderRegions() {
    const tbody = document.querySelector("#regions-table tbody");
    tbody.innerHTML = "";
    DATA.regions.forEach((r) => {
      tbody.appendChild(el("tr", null, [
        el("td", null, [el("strong", { text: r.region })]),
        el("td", { text: r.places }),
        el("td", { text: r.families }),
        el("td", { text: r.period })
      ]));
    });

    const ctbody = document.querySelector("#coverage-table tbody");
    if (ctbody) {
      ctbody.innerHTML = "";
      (DATA.coverage || []).forEach((c) => {
        const done = /volledig|gecheckt \(alle|gecheckt \(directe|gecheckt$/i.test(c.status);
        const partial = /gedeeltelijk|eerste ronde|selectief/i.test(c.status);
        const cls = done ? "badge badge-confirmed" : (partial ? "badge badge-unconfirmed" : "badge");
        ctbody.appendChild(el("tr", null, [
          el("td", null, [el("strong", { text: c.source })]),
          el("td", null, [el("span", { class: cls, text: c.status })]),
          el("td", { text: c.result }),
          el("td", { text: c.next })
        ]));
      });
    }
  }

  // Simple drawing from the recorded traits; deliberately schematic, not a likeness
  function signalementSketch(look) {
    const svg = svgEl("svg", { viewBox: "0 0 100 120", class: "sig-sketch", role: "img", "aria-label": "Schematische tekening op basis van het signalement" });
    const add = (tag, attrs) => svg.appendChild(svgEl(tag, attrs));
    add("path", { d: "M18 118 Q22 94 50 94 Q78 94 82 118 Z", fill: "#3d4a5c" });
    add("ellipse", { cx: 50, cy: 58, rx: 29, ry: 37, fill: "#eac9ab" });
    add("path", { d: "M21 52 Q18 18 50 18 Q82 18 79 52 Q70 32 50 34 Q30 32 21 52 Z", fill: look.hair });
    [39, 61].forEach((x) => {
      add("path", { d: "M" + (x - 7) + " 48 Q" + x + " 44 " + (x + 7) + " 48", stroke: look.hair, "stroke-width": 2.5, fill: "none" });
      add("circle", { cx: x, cy: 56, r: 3.4, fill: look.eyes });
    });
    add("path", { d: "M50 57 L47 70 L52 71", stroke: "#b98f73", "stroke-width": 1.5, fill: "none" });
    add("path", { d: "M42 80 Q50 83 58 80", stroke: "#a96a60", "stroke-width": 2, fill: "none" });
    return svg;
  }

  function appendSignalement(box, s) {
    box.appendChild(el("h3", { text: "Zo zag hij eruit (" + s.year + ", " + s.age + " jaar)" }));
    const table = el("dl", { class: "modal-dl sig-dl" });
    s.rows.forEach(([k, v]) => {
      table.appendChild(el("dt", { text: k }));
      table.appendChild(el("dd", { text: v }));
    });
    box.appendChild(el("div", { class: "sig-block" }, [
      el("figure", { class: "sig-figure" }, [signalementSketch(s.look), el("figcaption", { text: "Schematische tekening, geen portret" })]),
      table
    ]));
    box.appendChild(el("figure", { class: "sig-scan" }, [
      el("a", { href: s.image, target: "_blank", rel: "noopener" }, [el("img", { src: s.image, alt: "Regel uit het militieregister", loading: "lazy" })]),
      el("figcaption", { text: "De regel uit het register · " + s.source })
    ]));
  }

  function openModal(id) {
    const p = personMap[id];
    if (!p) return;
    const b = branchMap[p.branch];
    const box = document.getElementById("modal-content");
    box.innerHTML = "";

    box.appendChild(el("span", {
      class: "badge " + (p.confirmed ? "badge-confirmed" : "badge-unconfirmed"),
      text: (b ? b.name + " · " : "") + "Gen " + p.generation + (GEN_LABELS[p.generation] ? " (" + GEN_LABELS[p.generation] + ")" : "")
    }));
    box.appendChild(el("h2", { id: "modal-name", text: p.name }));

    if (p.badges && p.badges.length) {
      const mb = el("div", { class: "micro-badges", style: "margin-bottom:8px" });
      p.badges.forEach((badge) => mb.appendChild(el("span", { class: "micro-badge", text: badge })));
      box.appendChild(mb);
    }

    const dl = el("dl", { class: "modal-dl" });
    const addRow = (k, v) => {
      if (!v) return;
      dl.appendChild(el("dt", { text: k }));
      dl.appendChild(el("dd", { text: v }));
    };
    addRow("Geboren", [p.born, p.birthplace].filter(Boolean).join(", "));
    addRow("Overleden", [p.died, p.deathplace].filter(Boolean).join(", "));
    addRow("Beroep", p.occupation);

    const pJourney = (DATA.journeys || []).find((j) => !j.is_relative && j.person_id === p.id);
    if (pJourney) {
      box.appendChild(el("button", {
        type: "button",
        class: "modal-map-btn",
        text: "🧭 Volg levensreis op kaart (" + pJourney.stops.length + " stappen) →",
        onClick: () => jumpToJourneyOnMap(pJourney.key)
      }));
    } else {
      const primaryPlace = (DATA.places || []).find((pl) =>
        pl.entries.some((e) => !e.is_relative && e.person_id === p.id)
      );
      if (primaryPlace) {
        box.appendChild(el("button", {
          type: "button",
          class: "modal-map-btn",
          text: "📍 Bekijk op kaart (" + primaryPlace.name + ") →",
          onClick: () => jumpToPlaceOnMap(primaryPlace.id)
        }));
      }
    }

    if ((p.parents && p.parents.length) || childOf(p.id)) {
      box.appendChild(el("button", {
        type: "button",
        class: "modal-map-btn",
        text: "🧬 Volg lijn door generaties →",
        onClick: () => followLineageFrom(p.id)
      }));
    }

    if (p.parents && p.parents.length) {
      dl.appendChild(el("dt", { text: "Ouders" }));
      const dd = el("dd");
      p.parents.forEach((pid, idx) => {
        const parent = personMap[pid];
        if (idx > 0) dd.appendChild(document.createTextNode(" & "));
        if (parent) {
          dd.appendChild(el("a", { href: "#", text: parent.name, onClick: (ev) => { ev.preventDefault(); openModal(parent.id); } }));
        }
      });
      dl.appendChild(dd);
    }
    box.appendChild(dl);

    if (p.photo && p.photo.src) {
      const fig = el("figure", { class: "modal-portrait" }, [
        el("img", { src: p.photo.src, alt: p.photo.caption || p.name, loading: "lazy" }),
        p.photo.caption ? el("figcaption", { text: p.photo.caption }) : null
      ]);
      box.appendChild(fig);
    }

    if (p.bio) box.appendChild(el("p", { text: p.bio }));

    if (p.signalement) appendSignalement(box, p.signalement);

    if (p.signatures && p.signatures.length) {
      box.appendChild(el("h3", { text: "Handtekening" }));
      p.signatures.forEach((s) => box.appendChild(el("figure", { class: "sig-hand" }, [
        el("img", { src: s.image, alt: "Handtekening van " + p.name, loading: "lazy" }),
        el("figcaption", { text: s.caption })
      ])));
    }

    if (p.facts && p.facts.length) {
      box.appendChild(el("h3", { text: "Weetjes & levensfeiten" }));
      const fl = el("ul", { class: "modal-facts" });
      p.facts.forEach((f) => fl.appendChild(el("li", { text: f })));
      box.appendChild(fl);
    }

    if (p.news && p.news.length) {
      box.appendChild(el("h3", { text: "In de krant (Delpher)" }));
      const nw = el("div", { class: "news-clippings" });
      p.news.forEach((n) => {
        const card = el("div", { class: "news-clipping" }, [
          el("div", { class: "news-clipping-meta", text: [n.date, n.paper].filter(Boolean).join(" · ") }),
          el("p", { class: "news-clipping-title", text: n.title || "Krantenbericht" }),
          n.excerpt ? el("p", { class: "news-clipping-excerpt", text: "“" + n.excerpt + "”" }) : null,
          n.url ? el("a", { href: n.url, target: "_blank", rel: "noopener", text: "Bekijk origineel knipsel op Delpher →" }) : null
        ]);
        nw.appendChild(card);
      });
      box.appendChild(nw);
    }

    const linkedRels = (DATA.relatives || []).filter((r) => r.related_to === p.id);
    if (linkedRels.length) {
      box.appendChild(el("h3", { text: "Bekende familieleden (zijtak)" }));
      const rl = el("ul", { class: "modal-relatives" });
      linkedRels.forEach((r) => {
        rl.appendChild(el("li", null, [
          el("strong", { text: r.name }),
          document.createTextNode(" — " + r.relation_label + (r.role ? " (" + r.role + ")" : ""))
        ]));
      });
      box.appendChild(rl);
    }

    if (p.sources && p.sources.length) {
      box.appendChild(el("h3", { text: "Bronnen" }));
      const ul = el("ul", { class: "modal-sources" });
      p.sources.forEach((s) => {
        ul.appendChild(s.url
          ? el("li", null, [el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.label })])
          : el("li", { text: s.label }));
      });
      box.appendChild(ul);
    }

    document.getElementById("person-modal").hidden = false;
  }

  function initModal() {
    document.getElementById("modal-close").addEventListener("click", () => { document.getElementById("person-modal").hidden = true; });
    document.getElementById("person-modal").addEventListener("click", (e) => { if (e.target.id === "person-modal") e.currentTarget.hidden = true; });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.getElementById("person-modal").hidden = true; });
  }

  fetch("data.json")
    .then((r) => {
      if (!r.ok) throw new Error("Kan data.json niet laden (" + r.status + ")");
      return r.json();
    })
    .then((json) => {
      DATA = json;
      DATA.branches.forEach((b) => { branchMap[b.id] = b; });
      DATA.people.forEach((p) => { personMap[p.id] = p; });
      initTabs();
      initModal();
      initTreeControls();
      initMapControls();
      renderMetaAndKPIs();
      renderBranchSummary();
      renderFocusFilters();
      renderBranchFilters();
      renderFanChart();
      document.getElementById("search-input").addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderPeople();
      });
      renderPeople();
      renderRelatives();
      renderTimeline();
      renderStories();
      renderRegions();
    })
    .catch((err) => {
      document.getElementById("people-grid").textContent = "Fout bij laden van stamboomgegevens: " + err.message;
    });
})();
