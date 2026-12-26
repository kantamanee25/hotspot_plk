(() => {
  "use strict";

  const state = {
    dashboard: null,
    selectedYear: null,
    map: null,
    mapResizeObserver: null,
    boundary: null,
    activeHeat: null,
    activeBurn: null,
    activeRecurring: null,
    hotspotRenderer: null,
    recurringRenderer: null,
    layerCache: new Map(),
    mapRenderToken: 0,
    mapHotspotFeatures: [],
    mapHotspotYear: null,
    charts: {},
    districtMetric: "hotspots"
  };

  const numberFormat = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });
  const areaFormat = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
  const monthLabels = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const pieColors = ["#ef6c35", "#0e9f86", "#2563eb", "#d94f70", "#8b5cf6", "#d99a18", "#0e7490", "#8b5e3c", "#64748b"];
  const hotspotPopupFields = [
    { key: "LATITUDE", label: "ละติจูด" },
    { key: "LONGITUDE", label: "ลองจิจูด" },
    { key: "UTM_Zone", label: "โซนพิกัด UTM" },
    { key: "th_date", label: "วันที่ตรวจจับ (เวลาไทย)" },
    { key: "th_time", label: "เวลาตรวจจับ (เวลาไทย)" },
    { key: "LU_CODE", label: "รหัสประเภทพื้นที่" },
    { key: "LU_NAME", label: "ประเภทพื้นที่รับผิดชอบ" },
    { key: "LU_HP", label: "รหัสประเภทการใช้ที่ดิน" },
    { key: "LU_HP_Name", label: "ประเภทการใช้ที่ดิน" },
    { key: "TB_TN", label: "ตำบล (ภาษาไทย)" },
    { key: "TB_EN", label: "ตำบล (ภาษาอังกฤษ)" },
    { key: "AP_TN", label: "อำเภอ (ภาษาไทย)" },
    { key: "AP_EN", label: "อำเภอ (ภาษาอังกฤษ)" },
    { key: "PV_TN", label: "จังหวัด (ภาษาไทย)" },
    { key: "PV_EN", label: "จังหวัด (ภาษาอังกฤษ)" },
    { key: "village", label: "หมู่บ้านใกล้เคียง" },
    { key: "v_dist", label: "ระยะห่างจากหมู่บ้าน (กิโลเมตร)" },
    { key: "v_direct", label: "ทิศจากหมู่บ้าน" },
    { key: "linkGMap", label: "ลิงก์ Google Maps" }
  ];
  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function renderHotspotPopup(properties, year) {
    const sourceFields = properties.excelFields || {};
    const rows = hotspotPopupFields.map(({ key, label }) => {
      const rawValue = String(sourceFields[key] ?? "");
      let value = rawValue || "ไม่ระบุ";
      if (key === "th_date" && rawValue) value = formatExcelDate(rawValue);
      if (key === "th_time" && /^\d{3,4}$/.test(rawValue)) {
        const time = rawValue.padStart(4, "0");
        value = `${time.slice(0, 2)}:${time.slice(2)}`;
      }
      if (key === "v_direct" && rawValue) {
        const direction = {
          n: "ทิศเหนือ", ne: "ทิศตะวันออกเฉียงเหนือ", e: "ทิศตะวันออก",
          se: "ทิศตะวันออกเฉียงใต้", s: "ทิศใต้", sw: "ทิศตะวันตกเฉียงใต้",
          w: "ทิศตะวันตก", nw: "ทิศตะวันตกเฉียงเหนือ"
        }[rawValue.toLowerCase()];
        if (direction) value = `${direction} (${rawValue.toUpperCase()})`;
      }
      const renderedValue = key === "linkGMap"
        ? renderGoogleMapsLink(value)
        : escapeHtml(value);
      return `<tr><th scope="row">${escapeHtml(label)}</th><td>${renderedValue}</td></tr>`;
    }).join("");
    return `<div class="hotspot-popup-body"><h3 class="hotspot-popup-title">รายละเอียดจุดความร้อน · พ.ศ. ${yearName(year)}</h3><table class="hotspot-popup-table"><tbody>${rows}</tbody></table></div>`;
  }

  function renderGoogleMapsLink(value) {
    const url = String(value || "");
    if (!/^https?:\/\/(?:maps\.google\.com|(?:www\.)?google\.com)\/maps(?:[/?#]|$)/i.test(url)) {
      return escapeHtml(url || "—");
    }
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="เปิดตำแหน่งนี้ใน Google Maps">${escapeHtml(url)}</a>`;
  }

  function formatExcelDate(value) {
    if (/^\d{8}$/.test(value)) {
      return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
    }
    if (/^\d{4,5}(?:\.\d+)?$/.test(value)) {
      const serial = Number(value);
      if (serial >= 30000 && serial <= 80000) {
        const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
        return date.toISOString().slice(0, 10);
      }
    }
    const yearFirst = value.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
    if (yearFirst) return `${yearFirst[1]}-${yearFirst[2].padStart(2, "0")}-${yearFirst[3].padStart(2, "0")}`;
    const dayFirst = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dayFirst) return `${dayFirst[3]}-${dayFirst[2].padStart(2, "0")}-${dayFirst[1].padStart(2, "0")}`;
    return value;
  }

  function showError(message) {
    const box = $("error-message");
    box.textContent = message;
    box.hidden = false;
  }

  async function getJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-cache" });
    if (!response.ok) {
      let detail = `โหลดข้อมูลไม่สำเร็จ (${response.status})`;
      try {
        const body = await response.json();
        if (body.error) detail = body.error;
      } catch (_) {
        // Keep the HTTP error visible when the response is not JSON.
      }
      throw new Error(detail);
    }
    return response.json();
  }

  function yearName(year) {
    return String(year + 543);
  }

  function yearData(year) {
    return state.dashboard.years.find((item) => item.year === year);
  }

  function previousYearData(year) {
    return yearData(year - 1);
  }

  function percentChange(current, previous) {
    if (!previous || previous === 0) return "ไม่มีข้อมูลเปรียบเทียบปีก่อน";
    const delta = ((current - previous) / previous) * 100;
    const direction = delta > 0 ? "เพิ่มขึ้น" : delta < 0 ? "ลดลง" : "เท่าเดิม";
    return `${direction} ${Math.abs(delta).toFixed(1)}% จากปีก่อน`;
  }

  function updateSummary() {
    const current = yearData(state.selectedYear);
    const previous = previousYearData(state.selectedYear);
    const hotspotDistricts = [...current.districts].sort((a, b) => b.hotspots - a.hotspots);

    $("hotspot-total").textContent = numberFormat.format(current.hotspots);
    $("hotspot-period").textContent = `พ.ศ. ${yearName(current.year)}`;
    $("hotspot-change").textContent = percentChange(current.hotspots, previous && previous.hotspots);
    $("burned-total").textContent = areaFormat.format(current.burnedRai);
    $("burned-change").textContent = current.burnCoverage || percentChange(current.burnedRai, previous && previous.burnedRai);
    $("top-hotspot-district").textContent = hotspotDistricts[0] ? hotspotDistricts[0].name : "ไม่มีข้อมูล";
    $("top-hotspot-count").textContent = hotspotDistricts[0] ? `${numberFormat.format(hotspotDistricts[0].hotspots)} จุดความร้อน` : "ไม่มีข้อมูลรายอำเภอ";
    $("map-year-badge").textContent = `พ.ศ. ${yearName(current.year)}`;
    $("top-subdistrict-year").textContent = `พ.ศ. ${yearName(current.year)}`;
    if (state.mapHotspotYear === current.year && state.mapHotspotFeatures) {
      renderTopSubdistricts(state.mapHotspotFeatures);
    } else {
      $("top-subdistrict-rows").innerHTML = '<tr><td colspan="4">กำลังโหลดข้อมูล…</td></tr>';
    }
    renderDistrictChart();
    renderPieCharts();
    renderTemporalCharts();
  }

  function baseChartOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: "#172d3d", padding: 10, titleFont: { family: "IBM Plex Sans Thai" }, bodyFont: { family: "IBM Plex Sans Thai" } }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: "#647a70", font: { family: "IBM Plex Sans Thai", size: 11 } } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: "#edf1ee" }, ticks: { color: "#71847b", font: { family: "IBM Plex Sans Thai", size: 11 }, precision: 0 } }
      }
    };
  }

  function createAnnualChart(canvasId, values, color, formatter) {
    const options = baseChartOptions();
    options.plugins.tooltip.callbacks = { label: (context) => ` ${formatter(context.raw)}` };
    options.scales.y.ticks.callback = (value) => numberFormat.format(value);
    return new Chart($(canvasId), {
      type: "bar",
      data: {
        labels: state.dashboard.years.map((item) => yearName(item.year)),
        datasets: [{
          data: values,
          backgroundColor: state.dashboard.years.map((item) => item.year === state.selectedYear ? color : `${color}73`),
          borderRadius: 6,
          borderSkipped: false,
          maxBarThickness: 42
        }]
      },
      options
    });
  }

  function renderAnnualCharts() {
    const years = state.dashboard.years;
    if (!state.charts.hotspots) {
      state.charts.hotspots = createAnnualChart("hotspot-chart", years.map((item) => item.hotspots), "#f0782d", (value) => `${numberFormat.format(value)} จุด`);
      state.charts.burned = createAnnualChart("burned-chart", years.map((item) => item.burnedRai), "#e45e55", (value) => `${areaFormat.format(value)} ไร่`);
      return;
    }
    [state.charts.hotspots, state.charts.burned].forEach((chart, index) => {
      const color = index === 0 ? "#f0782d" : "#e45e55";
      chart.data.datasets[0].backgroundColor = years.map((item) => item.year === state.selectedYear ? color : `${color}73`);
      chart.update();
    });
  }

  function formatThaiDate(value, includeYear) {
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return String(value);
    const day = Number(match[3]);
    const month = monthLabels[Number(match[2]) - 1];
    return includeYear ? `${day} ${month} ${Number(match[1]) + 543}` : `${day} ${month}`;
  }

  function createMonthlyHotspotChart(current) {
    const options = baseChartOptions();
    options.scales.x.ticks.maxRotation = 0;
    options.scales.y.ticks.callback = (value) => numberFormat.format(value);
    options.plugins.tooltip.callbacks = {
      label: (context) => ` ${numberFormat.format(context.raw)} จุด`
    };
    return new Chart($("monthly-hotspot-chart"), {
      type: "bar",
      data: {
        labels: monthLabels,
        datasets: [{
          data: current.monthlyHotspots,
          backgroundColor: "#f0782d",
          borderRadius: 5,
          borderSkipped: false,
          maxBarThickness: 38
        }]
      },
      options
    });
  }

  function createDailyHotspotChart(current) {
    const daily = current.dailyHotspots;
    const options = baseChartOptions();
    options.scales.x.ticks = {
      autoSkip: true,
      maxTicksLimit: 12,
      maxRotation: 0,
      minRotation: 0,
      color: "#7f9189",
      font: { family: "IBM Plex Sans Thai", size: 10 },
      callback: (_value, index) => formatThaiDate(daily[index].date, false)
    };
    options.scales.y.ticks.callback = (value) => numberFormat.format(value);
    options.plugins.tooltip.callbacks = {
      title: (items) => items.length ? formatThaiDate(items[0].label, true) : "",
      label: (context) => ` ${numberFormat.format(context.raw)} จุด`
    };
    return new Chart($("daily-hotspot-chart"), {
      type: "line",
      data: {
        labels: daily.map((item) => item.date),
        datasets: [{
          data: daily.map((item) => item.count),
          borderColor: "#e45e55",
          backgroundColor: "rgba(228,94,85,.14)",
          borderWidth: 2,
          pointRadius: 1,
          pointHoverRadius: 4,
          fill: true,
          tension: .22
        }]
      },
      options
    });
  }

  function renderTemporalCharts() {
    const current = yearData(state.selectedYear);
    if (state.charts.monthlyHotspots) state.charts.monthlyHotspots.destroy();
    if (state.charts.dailyHotspots) state.charts.dailyHotspots.destroy();
    state.charts.monthlyHotspots = createMonthlyHotspotChart(current);
    state.charts.dailyHotspots = createDailyHotspotChart(current);
  }

  function renderDistrictChart() {
    if (!state.dashboard) return;
    const current = yearData(state.selectedYear);
    const metric = state.districtMetric;
    const sorted = [...current.districts]
      .sort((a, b) => b[metric] - a[metric])
      .filter((item) => item[metric] > 0)
      .reverse();

    if (state.charts.districts) state.charts.districts.destroy();
    const options = baseChartOptions();
    options.indexAxis = "y";
    options.scales.x.ticks.callback = (value) => numberFormat.format(value);
    options.scales.y.ticks.font = { family: "IBM Plex Sans Thai", size: 11 };
    options.plugins.tooltip.callbacks = {
      label: (context) => metric === "burnedRai"
        ? ` ${areaFormat.format(context.raw)} ไร่`
        : ` ${numberFormat.format(context.raw)} จุด`
    };
    state.charts.districts = new Chart($("district-chart"), {
      type: "bar",
      data: {
        labels: sorted.map((item) => item.name),
        datasets: [{
          data: sorted.map((item) => item[metric]),
          backgroundColor: metric === "burnedRai" ? "#e45e55" : "#0e9f86",
          borderRadius: 5,
          borderSkipped: false,
          maxBarThickness: 22
        }]
      },
      options
    });
  }

  function renderTopSubdistricts(features) {
    const counts = new Map();
    features.forEach((feature) => {
      const properties = feature.properties || {};
      const district = normalizeMapLabel(properties.district);
      const subdistrict = normalizeMapLabel(properties.excelFields?.TB_TN);
      if (!district || !subdistrict) return;
      const key = `${district}\u0000${subdistrict}`;
      const item = counts.get(key) || { district, subdistrict, count: 0 };
      item.count += 1;
      counts.set(key, item);
    });

    const top = [...counts.values()]
      .sort((a, b) => b.count - a.count
        || a.subdistrict.localeCompare(b.subdistrict, "th")
        || a.district.localeCompare(b.district, "th"))
      .slice(0, 5);
    const tbody = $("top-subdistrict-rows");
    tbody.replaceChildren();
    if (top.length === 0) {
      const row = tbody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 4;
      cell.textContent = "ไม่พบข้อมูลตำบลในปีที่เลือก";
      return;
    }

    top.forEach((item, index) => {
      const row = tbody.insertRow();
      [String(index + 1), item.subdistrict, item.district, numberFormat.format(item.count)]
        .forEach((value) => {
          const cell = row.insertCell();
          cell.textContent = value;
        });
      row.cells[0].className = "subdistrict-rank";
      row.cells[3].className = "subdistrict-count";
    });
  }

  function renderPieChart(chartKey, canvasId, legendId, totalId, entries, total) {
    if (state.charts[chartKey]) state.charts[chartKey].destroy();
    const labels = entries.map((entry) => entry.name);
    const values = entries.map((entry) => entry.count);
    const colors = entries.map((_, index) => pieColors[index % pieColors.length]);
    const canvas = $(canvasId);
    const legend = $(legendId);
    const fragment = document.createDocumentFragment();

    entries.forEach((entry, index) => {
      const percent = total ? (entry.count / total) * 100 : 0;
      const item = document.createElement("li");
      const swatch = document.createElement("span");
      const category = document.createElement("span");
      const count = document.createElement("span");
      const share = document.createElement("span");

      swatch.className = "pie-swatch";
      swatch.style.backgroundColor = colors[index];
      category.className = "pie-category";
      category.textContent = entry.name;
      count.className = "pie-count";
      count.textContent = numberFormat.format(entry.count);
      share.className = "pie-percent";
      share.textContent = `${percent.toFixed(1)}%`;
      item.append(swatch, category, count, share);
      fragment.append(item);
    });

    legend.replaceChildren(fragment);
    $(totalId).textContent = numberFormat.format(total);
    state.charts[chartKey] = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: colors,
          borderColor: "#fff",
          borderWidth: 2,
          hoverOffset: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#172d3d",
            padding: 10,
            titleFont: { family: "IBM Plex Sans Thai" },
            bodyFont: { family: "IBM Plex Sans Thai" },
            callbacks: {
              label: (context) => {
                const percent = total ? (context.raw / total) * 100 : 0;
                return ` ${numberFormat.format(context.raw)} จุด (${percent.toFixed(1)}%)`;
              }
            }
          }
        }
      }
    });
  }

  function renderPieCharts() {
    const current = yearData(state.selectedYear);
    renderPieChart("landUse", "landuse-chart", "landuse-legend", "landuse-total", current.landUse, current.hotspots);
    renderPieChart("responsibility", "responsibility-chart", "responsibility-legend", "responsibility-total", current.responsibilityAreas, current.hotspots);
  }

  async function layerData(type, year) {
    const key = `${type}:${year || "all"}`;
    if (!state.layerCache.has(key)) {
      const layerFiles = {
        boundary: "boundary.geojson",
        recurring: "recurring_hotspots.geojson"
      };
      const file = layerFiles[type] || `${type}_${year}.geojson`;
      state.layerCache.set(key, getJson(`data/maps/${file}`));
    }
    try {
      return await state.layerCache.get(key);
    } catch (error) {
      state.layerCache.delete(key);
      throw error;
    }
  }

  function normalizeMapLabel(value) {
    return String(value ?? "").trim().replace(/\s+/g, " ");
  }

  function normalizeDistrictLabel(value) {
    return normalizeMapLabel(value).replace(/^อ\.\s*/, "").replace(/^อำเภอ\s*/, "");
  }

  function updateMapSubdistrictOptions() {
    const select = $("map-subdistrict-select");
    const district = normalizeMapLabel($("map-district-select").value);
    const previous = select.value;
    select.replaceChildren();

    if (!district) {
      select.add(new Option("เลือกอำเภอก่อน", ""));
      select.disabled = true;
      return;
    }

    const subdistricts = [...new Set(state.mapHotspotFeatures
      .filter((feature) => normalizeMapLabel(feature.properties?.district) === district)
      .map((feature) => normalizeMapLabel(feature.properties?.excelFields?.TB_TN))
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "th"));

    select.add(new Option("ทุกตำบล", ""));
    subdistricts.forEach((name) => select.add(new Option(name, name)));
    select.disabled = false;
    select.value = subdistricts.includes(previous) ? previous : "";
  }

  function updateMapFilterOptions(features, year) {
    state.mapHotspotFeatures = features;
    state.mapHotspotYear = year;
    if (year === state.selectedYear) renderTopSubdistricts(features);

    const select = $("map-district-select");
    const previous = select.value;
    const districts = [...new Set(features
      .map((feature) => normalizeMapLabel(feature.properties?.district))
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "th"));

    select.replaceChildren(new Option("ทุกอำเภอ", ""));
    districts.forEach((name) => select.add(new Option(name, name)));
    select.disabled = false;
    select.value = districts.includes(previous) ? previous : "";
    updateMapSubdistrictOptions();
  }

  function zoomToSelectedMapArea(features, district, subdistrict) {
    if (subdistrict) {
      const bounds = L.latLngBounds([]);
      features.forEach((feature) => {
        const coordinates = feature.geometry?.coordinates;
        if (feature.geometry?.type === "Point" && Array.isArray(coordinates) && coordinates.length >= 2) {
          bounds.extend([coordinates[1], coordinates[0]]);
        }
      });
      if (bounds.isValid()) {
        const southWest = bounds.getSouthWest();
        const northEast = bounds.getNorthEast();
        if (Math.abs(northEast.lat - southWest.lat) < 1e-8 && Math.abs(northEast.lng - southWest.lng) < 1e-8) {
          state.map.setView(bounds.getCenter(), 13);
        } else {
          state.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
        }
        return;
      }
    }

    if (district && state.boundary) {
      const districtBounds = L.latLngBounds([]);
      state.boundary.eachLayer((layer) => {
        const properties = layer.feature?.properties || {};
        const name = normalizeDistrictLabel(properties.amphoe_t || properties.amphoe_e);
        if (name === district && typeof layer.getBounds === "function") {
          districtBounds.extend(layer.getBounds());
        }
      });
      if (districtBounds.isValid()) {
        state.map.fitBounds(districtBounds, { padding: [36, 36], maxZoom: 11 });
        return;
      }
    }

    const provinceBounds = state.boundary?.getBounds();
    if (provinceBounds?.isValid()) state.map.fitBounds(provinceBounds, { padding: [12, 12] });
  }

  function setMapStatus(hotspotCount) {
    const current = yearData(state.selectedYear);
    const heatCount = $("toggle-hotspots").checked ? numberFormat.format(hotspotCount) : "-";
    const burnCount = $("toggle-burned").checked ? `${areaFormat.format(current.burnedRai)} ไร่` : "-";
    const recurringCount = $("toggle-recurring").checked
      ? `จุดเกิดซ้ำ ${numberFormat.format(state.dashboard.recurringHotspots)} แห่ง`
      : "";
    $("map-status").textContent = [`จุดความร้อน ${heatCount} จุด`, `พื้นที่เผาไหม้ ${burnCount}`, recurringCount].filter(Boolean).join(" · ");
  }

  async function renderMapLayers(zoomToSelection = false) {
    const year = state.selectedYear;
    const renderToken = ++state.mapRenderToken;
    if (state.activeHeat) state.map.removeLayer(state.activeHeat);
    if (state.activeBurn) state.map.removeLayer(state.activeBurn);
    if (state.activeRecurring) state.map.removeLayer(state.activeRecurring);
    state.activeHeat = null;
    state.activeBurn = null;
    state.activeRecurring = null;

    const tasks = [];
    tasks.push(layerData("hotspots", year).then((data) => {
      if (renderToken !== state.mapRenderToken || year !== state.selectedYear) return 0;
      if (!Array.isArray(data.features)) throw new Error("ไม่พบรายการจุดความร้อนของปีที่เลือก");

      updateMapFilterOptions(data.features, year);
      const district = normalizeMapLabel($("map-district-select").value);
      const subdistrict = normalizeMapLabel($("map-subdistrict-select").value);
      const features = data.features.filter((feature) => {
        const properties = feature.properties || {};
        const fields = properties.excelFields || {};
        return (!district || normalizeMapLabel(properties.district) === district)
          && (!subdistrict || normalizeMapLabel(fields.TB_TN) === subdistrict);
      });
      if (zoomToSelection) zoomToSelectedMapArea(features, district, subdistrict);

      if ($("toggle-hotspots").checked) {
        state.activeHeat = L.geoJSON({ type: "FeatureCollection", features }, {
          pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
            renderer: state.hotspotRenderer,
            pane: "hotspotPane",
            radius: 4.5,
            fillColor: "#d3533b",
            color: "#fff",
            weight: .8,
            opacity: .9,
            fillOpacity: .9,
            interactive: true
          }),
          onEachFeature: (feature, layer) => {
            const p = feature.properties || {};
            layer.bindPopup(() => renderHotspotPopup(p, year), {
              className: "hotspot-popup",
              minWidth: 280,
              maxWidth: 420,
              maxHeight: 360
            });
          }
        }).addTo(state.map);
      }
      return features.length;
    }));

    if ($("toggle-burned").checked) {
      tasks.push(layerData("burned", year).then((data) => {
      if (renderToken !== state.mapRenderToken || year !== state.selectedYear || !$("toggle-burned").checked) return;
        state.activeBurn = L.geoJSON(data, {
          renderer: L.canvas({ padding: .35 }),
          style: { color: "#e3a72d", weight: .35, opacity: .55, fillColor: "#f4bd4d", fillOpacity: .62 },
          onEachFeature: (feature, layer) => {
            const properties = feature.properties || {};
            const area = properties.Area_Map ?? properties.Area_rai ?? properties.Area_Rai ?? properties.AREA_RAI ?? properties.Rai ?? properties.AREA ?? "—";
            layer.bindPopup(`<strong>พื้นที่เผาไหม้</strong><br>ปี พ.ศ. ${yearName(year)}<br>พื้นที่ ${areaFormat.format(Number(area) || 0)} ไร่`);
          }
        }).addTo(state.map);
      }));
    }
    if ($("toggle-recurring").checked) {
      tasks.push(layerData("recurring").then((data) => {
        if (renderToken !== state.mapRenderToken || year !== state.selectedYear || !$("toggle-recurring").checked) return;
        const hotspotsVisible = $("toggle-hotspots").checked;
        state.activeRecurring = L.geoJSON(data, {
          pointToLayer: (feature, latlng) => {
            const years = Number(feature.properties?.yearCount) || 2;
            return L.circleMarker(latlng, {
              renderer: state.recurringRenderer,
              pane: "recurringPane",
              radius: hotspotsVisible ? 2.7 : 3 + years,
              fillColor: "#76539b",
              color: "#76539b",
              weight: hotspotsVisible ? 1 : 2,
              opacity: .95,
              fillOpacity: hotspotsVisible ? 0 : .55,
              interactive: true,
              bubblingMouseEvents: false
            });
          },
          onEachFeature: (feature, layer) => {
            const properties = feature.properties || {};
            const years = (properties.years || []).map((value) => `พ.ศ. ${yearName(Number(value))}`).join("、");
            layer.bindPopup(
              `<strong>พื้นที่พบจุดความร้อนซ้ำ</strong><br>เกณฑ์รัศมี ${numberFormat.format(properties.radiusMeters)} เมตร<br>พบใน ${properties.yearCount} ปี: ${escapeHtml(years)}<br>จุดในรัศมีนี้ ${numberFormat.format(properties.hotspotCount)} จุด`,
              { className: "recurring-popup", minWidth: 250, maxWidth: 360 }
            );
          }
        }).addTo(state.map);
      }));
    }

    try {
      const [hotspotCount] = await Promise.all(tasks);
      if (renderToken !== state.mapRenderToken || year !== state.selectedYear) return;
      setMapStatus(hotspotCount);
    } catch (error) {
      if (renderToken !== state.mapRenderToken) return;
      showError(error.message);
      $("map-status").textContent = "ไม่สามารถโหลดชั้นข้อมูลแผนที่";
    }
  }

  async function initializeMap() {
    state.map = L.map("map", { zoomControl: false }).setView([17.05, 100.52], 8);
    if ("ResizeObserver" in window) {
      state.mapResizeObserver = new ResizeObserver(() => {
        window.requestAnimationFrame(() => state.map?.invalidateSize({ pan: false }));
      });
      state.mapResizeObserver.observe($("map"));
    }
    window.addEventListener("dashboard:mapresize", () => {
      state.map?.invalidateSize({ pan: false });
    });
    state.map.createPane("hotspotPane").style.zIndex = "625";
    state.map.createPane("recurringPane").style.zIndex = "630";
    state.hotspotRenderer = L.canvas({ padding: .35, pane: "hotspotPane", tolerance: 8 });
    state.recurringRenderer = L.canvas({ padding: .35, pane: "recurringPane", tolerance: 4 });
    L.control.zoom({ position: "bottomright" }).addTo(state.map);
    const streets = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    const light = L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://carto.com/attributions">CARTO</a>'
    });
    streets.addTo(state.map);

    try {
      const boundaryData = await layerData("boundary");
      state.boundary = L.geoJSON(boundaryData, {
        style: { color: "#c83f3f", weight: 1.6, opacity: .96, fillColor: "#d8eadf", fillOpacity: .12 },
        onEachFeature: (feature, layer) => {
          const properties = feature.properties || {};
          const district = properties.amphoe_t || properties.amphoe_e || "ขอบเขตอำเภอ";
          layer.bindTooltip(escapeHtml(district), { sticky: true });
        }
      }).addTo(state.map);
      if (state.boundary.getBounds().isValid()) state.map.fitBounds(state.boundary.getBounds(), { padding: [12, 12] });
      L.control.layers({ "แผนที่ถนน": streets, "พื้นหลังสว่าง": light }, { "ขอบเขตอำเภอ": state.boundary }, { position: "topright", collapsed: true }).addTo(state.map);
      await renderMapLayers();
      window.setTimeout(() => state.map.invalidateSize(), 100);
    } catch (error) {
      showError(error.message);
      $("map-status").textContent = "โหลดขอบเขตแผนที่ไม่สำเร็จ";
    }
  }

  function bindControls() {
    const selectYear = (value) => {
      const year = Number(value);
      if (year === state.selectedYear) return null;
      state.selectedYear = year;
      $("year-select").value = String(year);
      $("map-year-select").value = String(year);
      if (state.mapHotspotYear !== year) {
        state.mapHotspotFeatures = [];
        state.mapHotspotYear = null;
        $("map-district-select").disabled = true;
        $("map-subdistrict-select").disabled = true;
      }
      updateSummary();
      renderAnnualCharts();
      return renderMapLayers();
    };
    $("year-select").addEventListener("change", (event) => selectYear(event.target.value));
    $("map-year-select").addEventListener("change", (event) => selectYear(event.target.value));
    $("map-district-select").addEventListener("change", () => {
      $("map-subdistrict-select").value = "";
      updateMapSubdistrictOptions();
      renderMapLayers(true);
    });
    $("map-subdistrict-select").addEventListener("change", () => renderMapLayers(true));
    $("reset-map-filters").addEventListener("click", () => {
      $("map-district-select").value = "";
      updateMapSubdistrictOptions();
      renderMapLayers(true);
    });
    $("reset-map-view").addEventListener("click", async () => {
      const defaultYear = "2022";
      $("map-district-select").value = "";
      $("map-subdistrict-select").value = "";
      $("toggle-hotspots").checked = true;
      $("toggle-burned").checked = false;
      $("toggle-recurring").checked = false;
      if (state.map) state.map.closePopup();

      const yearChanged = state.selectedYear !== Number(defaultYear);
      const pendingRender = selectYear(defaultYear);
      if (yearChanged) {
        const provinceBounds = state.boundary?.getBounds();
        if (provinceBounds?.isValid()) state.map.fitBounds(provinceBounds, { padding: [12, 12] });
        if (pendingRender) await pendingRender;
      } else {
        await renderMapLayers(true);
      }
      state.map?.invalidateSize({ pan: false });
    });
    $("toggle-hotspots").addEventListener("change", renderMapLayers);
    $("toggle-burned").addEventListener("change", renderMapLayers);
    $("toggle-recurring").addEventListener("change", renderMapLayers);
    document.querySelectorAll(".tab-button").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".tab-button").forEach((item) => item.classList.remove("is-active"));
        button.classList.add("is-active");
        state.districtMetric = button.dataset.metric;
        renderDistrictChart();
      });
    });
  }

  async function initialize() {
    if (!window.Chart || !window.L) {
      showError("โหลดไลบรารีกราฟหรือแผนที่ไม่สำเร็จ โปรดตรวจสอบการเชื่อมต่ออินเทอร์เน็ต");
      return;
    }
    try {
      state.dashboard = await getJson("data/dashboard.json");
      if (!state.dashboard.years || state.dashboard.years.length === 0) throw new Error("ไม่พบข้อมูลสถิติ");
      const years = state.dashboard.years;
      state.selectedYear = years[0].year;
      const yearOptions = years.map((item) => `<option value="${item.year}">พ.ศ. ${yearName(item.year)}</option>`).join("");
      $("year-select").innerHTML = yearOptions;
      $("map-year-select").innerHTML = yearOptions;
      $("year-select").value = String(state.selectedYear);
      $("map-year-select").value = String(state.selectedYear);
      bindControls();
      updateSummary();
      renderAnnualCharts();
      await initializeMap();
    } catch (error) {
      showError(error.message);
    }
  }

  initialize();
})();
