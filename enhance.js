(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const select = $("year-select");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watch = (el, fn) => new MutationObserver(fn).observe(el, { childList: true, characterData: true, subtree: true });

  // ตัวเลขวิ่งเมื่อข้อมูลเปลี่ยน
  ["hotspot-total", "burned-total"].forEach((id) => {
    const el = $(id);
    let written = "", shown = 0, frame = 0;
    watch(el, () => {
      const text = el.textContent;
      if (text === written) return;
      const target = Number(text.replace(/,/g, ""));
      if (!Number.isFinite(target)) return;
      cancelAnimationFrame(frame);
      if (reduced) { shown = target; return; }
      const from = shown, start = performance.now();
      const digits = (text.split(".")[1] || "").length;
      const step = (now) => {
        const t = Math.max(0, Math.min(1, (now - start) / 700));
        shown = from + (target - from) * (1 - Math.pow(1 - t, 3));
        written = t === 1 ? text : shown.toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: digits });
        el.textContent = written;
        if (t < 1) frame = requestAnimationFrame(step);
      };
      step(start);
    });
  });

  // สีบอกทิศทาง: เพิ่มขึ้น = แดง, ลดลง = เขียว
  ["hotspot-change", "burned-change"].forEach((id) => {
    const el = $(id);
    watch(el, () => {
      const text = el.textContent;
      el.dataset.trend = text.startsWith("เพิ่มขึ้น") ? "up" : text.startsWith("ลดลง") ? "down" : "";
    });
  });

  // แถบเลือกปี + เล่นไทม์ไลน์
  const strip = document.createElement("nav");
  strip.className = "year-strip";
  strip.setAttribute("aria-label", "เลือกปีข้อมูล");
  document.querySelector(".intro").after(strip);
  let timer = null, play = null;

  const sync = () => strip.querySelectorAll(".year-chip").forEach((chip) =>
    chip.setAttribute("aria-pressed", String(chip.dataset.year === select.value)));
  const choose = (year) => {
    select.value = year;
    select.dispatchEvent(new Event("change"));
    sync();
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
    if (play) play.textContent = "▶ เล่นทุกปี";
  };

  function build() {
    if (play || !select.options.length) return;
    const chart = Chart.getChart($("hotspot-chart"));
    const counts = chart ? chart.data.datasets[0].data : [];
    const max = Math.max(1, ...counts);
    play = document.createElement("button");
    play.type = "button";
    play.className = "play-button";
    strip.append(play);
    stop();
    [...select.options].forEach((option, i) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "year-chip";
      chip.dataset.year = option.value;
      chip.title = counts.length ? `จุดความร้อน ${counts[i].toLocaleString("th-TH")} จุด` : "";
      chip.innerHTML = `<span>${Number(option.value) + 543}</span><i><b style="width:${(counts[i] || 0) / max * 100}%"></b></i>`;
      chip.addEventListener("click", () => { stop(); choose(option.value); });
      strip.append(chip);
    });
    play.addEventListener("click", () => {
      if (timer) return stop();
      play.textContent = "❚❚ หยุด";
      let i = select.selectedIndex === select.options.length - 1 ? -1 : select.selectedIndex;
      const next = () => {
        choose(select.options[++i].value);
        if (i === select.options.length - 1) stop();
      };
      timer = setInterval(next, 2500);
      next();
    });
    sync();

    // คลิกแท่งกราฟรายปีเพื่อเลือกปี
    ["hotspot-chart", "burned-chart"].forEach((id) => $(id).addEventListener("click", (event) => {
      const bars = Chart.getChart($(id));
      const hit = bars && bars.getElementsAtEventForMode(event, "index", { intersect: false }, true)[0];
      if (hit) { stop(); choose(select.options[hit.index].value); }
    }));
  }
  if (window.Chart) watch(select, build);
  [select, $("map-year-select")].forEach((el) => el.addEventListener("change", (event) => {
    if (event.isTrusted) stop();
    sync();
  }));

  // แผนที่เต็มจอ
  const panel = document.querySelector(".map-panel");
  if (panel.requestFullscreen) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "full-button";
    button.textContent = "⛶ เต็มจอ";
    $("map-year-badge").before(button);
    button.addEventListener("click", () => document.fullscreenElement ? document.exitFullscreen() : panel.requestFullscreen());
    document.addEventListener("fullscreenchange", () => {
      button.textContent = document.fullscreenElement ? "✕ ออกจากเต็มจอ" : "⛶ เต็มจอ";
    });
  }
})();
