(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const select = $("year-select");
  const watch = (element, callback) => new MutationObserver(callback).observe(element, {
    childList: true,
    characterData: true,
    subtree: true
  });

  ["hotspot-change", "burned-change"].forEach((id) => {
    const element = $(id);
    watch(element, () => {
      const text = element.textContent;
      element.dataset.trend = text.startsWith("เพิ่มขึ้น") ? "up" : text.startsWith("ลดลง") ? "down" : "";
    });
  });

  const strip = document.createElement("nav");
  strip.className = "year-strip";
  strip.setAttribute("aria-label", "เลือกปีข้อมูล");
  document.querySelector(".intro").after(strip);

  const sync = () => strip.querySelectorAll(".year-chip").forEach((chip) => {
    chip.setAttribute("aria-pressed", String(chip.dataset.year === select.value));
  });
  const choose = (year) => {
    select.value = year;
    select.dispatchEvent(new Event("change"));
    sync();
  };

  function build() {
    if (strip.querySelector(".year-chip") || !select.options.length) return;
    const chart = Chart.getChart($("hotspot-chart"));
    const counts = chart ? chart.data.datasets[0].data : [];
    const max = Math.max(1, ...counts);

    [...select.options].forEach((option, index) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "year-chip";
      chip.dataset.year = option.value;
      chip.title = counts.length ? `จุดความร้อน ${counts[index].toLocaleString("th-TH")} จุด` : "";
      chip.innerHTML = `<span>พ.ศ. ${Number(option.value) + 543}</span><i><b style="width:${(counts[index] || 0) / max * 100}%"></b></i>`;
      chip.addEventListener("click", () => choose(option.value));
      strip.append(chip);
    });

    sync();

    ["hotspot-chart", "burned-chart"].forEach((id) => $(id).addEventListener("click", (event) => {
      const chartInstance = Chart.getChart($(id));
      const hit = chartInstance && chartInstance.getElementsAtEventForMode(
        event,
        "index",
        { intersect: false },
        true
      )[0];
      if (hit) choose(select.options[hit.index].value);
    }));
  }

  if (window.Chart) watch(select, build);
  [select, $("map-year-select")].forEach((element) => element.addEventListener("change", sync));

  const panel = document.querySelector(".map-panel");
  if (panel.requestFullscreen) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "full-button";
    button.textContent = "⛶ เต็มจอ";
    $("map-year-badge").before(button);
    const syncFullscreenButton = () => {
      const active = document.fullscreenElement === panel || panel.classList.contains("is-fullscreen");
      button.textContent = active ? "✕ ออกจากเต็มจอ" : "⛶ เต็มจอ";
      button.setAttribute("aria-pressed", String(active));
    };
    const resizeMap = () => window.setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("dashboard:mapresize"));
    }, 180);
    button.addEventListener("click", async () => {
      if (panel.classList.contains("is-fullscreen")) {
        panel.classList.remove("is-fullscreen");
      } else if (document.fullscreenElement === panel) {
        await document.exitFullscreen();
      } else {
        try {
          await panel.requestFullscreen();
        } catch (_) {
          panel.classList.add("is-fullscreen");
        }
      }
      syncFullscreenButton();
      resizeMap();
    });
    document.addEventListener("fullscreenchange", () => {
      syncFullscreenButton();
      resizeMap();
    });
  }
})();
