(function () {
  "use strict";

  let DATA = null;
  let branchMap = {};
  let personMap = {};
  let activeBranch = "all";
  let activeTlBranch = "all";
  let searchQuery = "";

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

  function initTabs() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-tab");
        document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + target));
      });
    });
  }

  function renderMeta() {
    document.getElementById("site-title").textContent = DATA.meta.title;
    document.getElementById("site-subtitle").textContent = DATA.meta.subtitle;
    document.getElementById("site-updated").textContent = "Bijgewerkt: " + DATA.meta.updated;
    document.getElementById("privacy-notice").textContent = DATA.meta.privacy_notice;
    document.getElementById("search-note").textContent = DATA.meta.search_note;
  }

  function buildChips(containerId, current, onChange) {
    const wrap = document.getElementById(containerId);
    wrap.innerHTML = "";
    const allBtn = el("button", {
      type: "button",
      class: "chip" + (current === "all" ? " active" : ""),
      text: "Alle takken",
      onClick: () => onChange("all")
    });
    wrap.appendChild(allBtn);
    DATA.branches.forEach((b) => {
      const dot = el("span", { class: "chip-dot", style: "background:" + b.color });
      const chip = el("button", {
        type: "button",
        class: "chip" + (current === b.id ? " active" : ""),
        onClick: () => onChange(b.id)
      }, [dot, b.name]);
      wrap.appendChild(chip);
    });
  }

  function renderBranchSummary() {
    const grid = document.getElementById("branch-summary");
    grid.innerHTML = "";
    DATA.branches.forEach((b) => {
      const badge = el("span", {
        class: "badge " + (b.confirmed ? "badge-confirmed" : "badge-unconfirmed"),
        text: b.status_label
      });
      const card = el("div", { class: "branch-card", style: "border-top-color:" + b.color }, [
        el("h3", { text: b.name }),
        el("div", { class: "branch-side", text: b.side + " · vanaf " + b.earliest_year }),
        badge,
        el("p", { text: b.origin_summary })
      ]);
      grid.appendChild(card);
    });
  }

  function renderTreeNode(nodeOrId, depth) {
    if (typeof nodeOrId === "string") {
      const p = personMap[nodeOrId];
      if (!p) return null;
      const b = branchMap[p.branch];
      const dates = [p.born, p.died].filter(Boolean).join(" – ");
      const card = el("button", {
        type: "button",
        class: "tree-card",
        style: "border-left-color:" + (b ? b.color : "#1f3347"),
        onClick: () => openModal(p.id)
      }, [
        el("strong", { text: p.name }),
        el("span", { text: dates || p.birthplace || "" })
      ]);
      if (depth >= 4 || !p.parents || p.parents.length === 0) {
        return el("div", { class: "tree-node-wrap" }, [card]);
      }
      const kids = el("div", { class: "tree-children" });
      p.parents.forEach((pid) => {
        const childEl = renderTreeNode(pid, depth + 1);
        if (childEl) kids.appendChild(childEl);
      });
      return el("div", { class: "tree-node-wrap" }, [card, kids]);
    }

    const b = nodeOrId.branch ? branchMap[nodeOrId.branch] : null;
    const card = el("div", {
      class: "tree-card living",
      style: b ? "border-left-color:" + b.color : ""
    }, [
      el("strong", { text: nodeOrId.label }),
      el("span", { text: nodeOrId.role })
    ]);
    if (!nodeOrId.parents || nodeOrId.parents.length === 0) {
      return el("div", { class: "tree-node-wrap" }, [card]);
    }
    const kids = el("div", { class: "tree-children" });
    nodeOrId.parents.forEach((child) => {
      const childEl = renderTreeNode(child, depth + 1);
      if (childEl) kids.appendChild(childEl);
    });
    return el("div", { class: "tree-node-wrap" }, [card, kids]);
  }

  function renderPedigree() {
    const root = document.getElementById("pedigree-tree");
    root.innerHTML = "";
    const tree = renderTreeNode(DATA.pedigree, 0);
    if (tree) root.appendChild(tree);
  }

  function renderPeople() {
    const grid = document.getElementById("people-grid");
    grid.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();
    const list = DATA.people
      .filter((p) => activeBranch === "all" || p.branch === activeBranch)
      .filter((p) => {
        if (!q) return true;
        const hay = [p.name, p.born, p.birthplace, p.died, p.deathplace, p.occupation, p.bio].filter(Boolean).join(" ").toLowerCase();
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
        el("h3", { text: p.name }),
        el("div", { class: "person-meta", text: life || (p.birthplace || "Geen exacte datum") })
      ];
      if (p.occupation) parts.push(el("div", { class: "person-occ", text: p.occupation }));
      if (!p.confirmed) parts.push(el("span", { class: "badge badge-unconfirmed", text: "Nog in afwachting van bevestiging" }));

      const card = el("button", {
        type: "button",
        class: "person-card",
        style: "border-left-color:" + (b ? b.color : "#1f3347"),
        onClick: () => openModal(p.id)
      }, parts);
      grid.appendChild(card);
    });
  }

  function renderTimeline() {
    buildChips("timeline-filters", activeTlBranch, (id) => {
      activeTlBranch = id;
      renderTimeline();
    });
    const list = document.getElementById("timeline-list");
    list.innerHTML = "";
    DATA.timeline
      .filter((t) => activeTlBranch === "all" || t.branch === activeTlBranch)
      .forEach((t) => {
        const b = branchMap[t.branch];
        const head = el("div", { class: "tl-head" }, [
          el("span", { class: "tl-date", text: t.date }),
          el("span", { class: "tl-type", text: t.event }),
          b ? el("span", { class: "tl-type", text: b.name }) : null
        ]);
        const children = [head, el("p", { class: "tl-text", text: t.text })];
        if (t.url) {
          children.push(el("a", { class: "tl-link", href: t.url, target: "_blank", rel: "noopener", text: "Bekijk akte op OpenArchieven →" }));
        }
        const item = el("li", {
          class: "timeline-item",
          style: "--dot-color:" + (b ? b.color : "#1f3347")
        }, children);
        list.appendChild(item);
      });
  }

  function renderStories() {
    const grid = document.getElementById("stories-grid");
    grid.innerHTML = "";
    DATA.stories.forEach((s) => {
      const b = branchMap[s.branch];
      grid.appendChild(el("article", {
        class: "story-card",
        style: "border-top-color:" + (b ? b.color : "#a66c27")
      }, [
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
  }

  function openModal(id) {
    const p = personMap[id];
    if (!p) return;
    const b = branchMap[p.branch];
    const box = document.getElementById("modal-content");
    box.innerHTML = "";

    box.appendChild(el("span", {
      class: "badge " + (p.confirmed ? "badge-confirmed" : "badge-unconfirmed"),
      text: (b ? b.name + " · " : "") + (p.confirmed ? "Bevestigd" : "Nog in afwachting van bevestiging")
    }));
    box.appendChild(el("h2", { id: "modal-name", text: p.name }));

    const dl = el("dl", { class: "modal-dl" });
    const addRow = (k, v) => {
      if (!v) return;
      dl.appendChild(el("dt", { text: k }));
      dl.appendChild(el("dd", { text: v }));
    };
    addRow("Generatie", "Generatie " + p.generation);
    addRow("Geboren", [p.born, p.birthplace].filter(Boolean).join(", "));
    addRow("Overleden", [p.died, p.deathplace].filter(Boolean).join(", "));
    addRow("Beroep", p.occupation);

    if (p.parents && p.parents.length) {
      dl.appendChild(el("dt", { text: "Ouders" }));
      const dd = el("dd");
      p.parents.forEach((pid, idx) => {
        const parent = personMap[pid];
        if (idx > 0) dd.appendChild(document.createTextNode(" & "));
        if (parent) {
          dd.appendChild(el("a", {
            href: "#",
            text: parent.name,
            onClick: (ev) => { ev.preventDefault(); openModal(parent.id); }
          }));
        }
      });
      dl.appendChild(dd);
    }
    box.appendChild(dl);

    if (p.bio) box.appendChild(el("p", { text: p.bio }));

    if (p.sources && p.sources.length) {
      box.appendChild(el("h3", { text: "Bronnen" }));
      const ul = el("ul", { class: "modal-sources" });
      p.sources.forEach((s) => {
        if (s.url) {
          ul.appendChild(el("li", null, [
            el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.label })
          ]));
        } else {
          ul.appendChild(el("li", { text: s.label }));
        }
      });
      box.appendChild(ul);
    }

    document.getElementById("person-modal").hidden = false;
  }

  function closeModal() {
    document.getElementById("person-modal").hidden = true;
  }

  function initModal() {
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.getElementById("person-modal").addEventListener("click", (e) => {
      if (e.target.id === "person-modal") closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });
  }

  function renderBranchFilters() {
    buildChips("branch-filters", activeBranch, (id) => {
      activeBranch = id;
      renderBranchFilters();
      renderPeople();
    });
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
      renderMeta();
      renderBranchSummary();
      renderPedigree();
      renderBranchFilters();
      document.getElementById("search-input").addEventListener("input", (e) => {
        searchQuery = e.target.value;
        renderPeople();
      });
      renderPeople();
      renderTimeline();
      renderStories();
      renderRegions();
    })
    .catch((err) => {
      document.getElementById("people-grid").textContent = "Fout bij laden van stamboomgegevens: " + err.message;
    });
})();
