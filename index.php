<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
?>
<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#123c35">
  <title>แดชบอร์ดจุดความร้อนและพื้นที่เผาไหม้ | พิษณุโลก</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <link rel="stylesheet" href="assets/css/dashboard.css?v=21">
</head>
<body>
  <header class="topbar">
    <a class="brand" href="./" aria-label="หน้าหลักแดชบอร์ด">
      <span class="brand-mark" aria-hidden="true"><span></span><span></span><span></span></span>
      <span class="brand-copy"><strong>PHITSANULOK</strong><small>FIRE & HOTSPOT MONITOR</small></span>
    </a>
    <div class="topbar-meta"><span class="live-dot"></span><span>ศูนย์ข้อมูลสถานการณ์ไฟป่า</span><span class="meta-divider"></span><span>จังหวัดพิษณุโลก</span></div>
  </header>

  <main class="page-shell">
    <section class="intro">
      <div>
        <p class="eyebrow"><span class="eyebrow-line"></span>สรุปสถานการณ์ย้อนหลัง 5 ปี</p>
        <h1>จุดความร้อน <span>&</span> พื้นที่เผาไหม้</h1>
        <p class="intro-copy">ติดตามแนวโน้มไฟและพื้นที่เผาไหม้ในจังหวัดพิษณุโลก · เลือกปีเพื่ออัปเดตสถิติและแผนที่พร้อมกัน</p>
      </div>
      <label class="year-control">
        <span>ปีที่แสดง</span>
        <select id="year-select" aria-label="เลือกปีข้อมูล"></select>
      </label>
    </section>

    <aside class="coverage-notice" role="note">
      <span class="notice-icon" aria-hidden="true">!</span>
      <p><strong>หมายเหตุข้อมูล:</strong> พ.ศ. 2569 ยังเป็นข้อมูลบางส่วน (จุดความร้อนถึง 31 ต.ค. และพื้นที่เผาไหม้ถึง 31 พ.ค.) ควรคำนึงถึงช่วงเวลาที่ไม่เท่ากันเมื่อนำไปเปรียบเทียบ</p>
    </aside>

    <section class="kpi-grid" aria-label="สถิติประจำปี">
      <article class="kpi-card kpi-hotspot">
        <div class="kpi-heading"><span class="kpi-icon" aria-hidden="true">✳</span><span>จุดความร้อนที่ตรวจพบ</span><span class="kpi-period" id="hotspot-period">ปีที่เลือก</span></div>
        <div class="kpi-value" id="hotspot-total">—</div>
        <div class="kpi-foot"><span class="kpi-dot"></span><span id="hotspot-change">กำลังโหลดข้อมูล</span></div>
      </article>
      <article class="kpi-card kpi-burned">
        <div class="kpi-heading"><span class="kpi-icon" aria-hidden="true">◒</span><span>พื้นที่เผาไหม้</span><span class="kpi-period">ไร่</span></div>
        <div class="kpi-value" id="burned-total">—</div>
        <div class="kpi-foot"><span class="kpi-dot"></span><span id="burned-change">พื้นที่รวมตามไฟล์ข้อมูล</span></div>
      </article>
      <article class="kpi-card kpi-district">
        <div class="kpi-heading"><span class="kpi-icon" aria-hidden="true">⌖</span><span>อำเภอที่พบจุดมากที่สุด</span></div>
        <div class="kpi-value kpi-text" id="top-hotspot-district">—</div>
        <div class="kpi-foot"><span class="kpi-dot"></span><span id="top-hotspot-count">—</span></div>
      </article>
    </section>

    <section class="chart-grid" aria-label="กราฟสถิติย้อนหลัง">
      <article class="panel chart-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">เปรียบเทียบรายปี</p><h2>จำนวนจุดความร้อน</h2></div>
          <span class="unit-pill">จุด / ปี</span>
        </div>
        <div class="chart-wrap"><canvas id="hotspot-chart" aria-label="กราฟจำนวนจุดความร้อนรายปี"></canvas></div>
        <p class="chart-note">เลือกแท่งกราฟเพื่อดูข้อมูลปีนั้น · สีเข้มคือปีที่เลือก</p>
      </article>
      <article class="panel chart-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">เปรียบเทียบรายปี</p><h2>พื้นที่เผาไหม้</h2></div>
          <span class="unit-pill">ไร่ / ปี</span>
        </div>
        <div class="chart-wrap"><canvas id="burned-chart" aria-label="กราฟพื้นที่เผาไหม้รายปี"></canvas></div>
        <p class="chart-note">ปี 2569 ใช้ข้อมูล Burnt S2 ช่วง 1 ม.ค.–31 พ.ค. จึงอาจเทียบกับปีก่อนได้ไม่ตรงช่วง</p>
      </article>
    </section>

    <section class="chart-grid temporal-chart-grid" aria-label="กราฟจุดความร้อนตามช่วงเวลา">
      <article class="panel chart-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">ดูรูปแบบตามช่วงเวลา</p><h2>จำนวนจุดความร้อนรายเดือน</h2></div>
          <span class="unit-pill">จุด / เดือน · เวลาไทย</span>
        </div>
        <div class="chart-wrap"><canvas id="monthly-hotspot-chart" aria-label="กราฟจำนวนจุดความร้อนรายเดือนตามวันที่ไทย"></canvas></div>
      </article>
      <article class="panel chart-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">ดูรูปแบบตามช่วงเวลา</p><h2>จำนวนจุดความร้อนรายวัน</h2></div>
          <span class="unit-pill">จุด / วัน · เวลาไทย</span>
        </div>
        <div class="chart-wrap"><canvas id="daily-hotspot-chart" aria-label="กราฟจำนวนจุดความร้อนรายวันตามวันที่ไทย"></canvas></div>
      </article>
    </section>

    <section class="pie-grid" aria-label="จุดความร้อนแยกตามประเภทพื้นที่และพื้นที่รับผิดชอบ">
      <article class="panel pie-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">จำแนกตามประเภทพื้นที่</p><h2>จุดความร้อนตามการใช้ที่ดิน</h2></div>
          <span class="unit-pill">จุด · ปีที่เลือก</span>
        </div>
        <div class="pie-content">
          <div class="pie-chart-wrap">
            <canvas id="landuse-chart" aria-label="กราฟวงกลมจุดความร้อนแยกตามประเภทการใช้ที่ดิน"></canvas>
            <div class="pie-center"><strong id="landuse-total">—</strong><span>จุดความร้อน</span></div>
          </div>
          <ul id="landuse-legend" class="pie-legend" aria-label="รายละเอียดประเภทการใช้ที่ดิน"></ul>
        </div>
      </article>
      <article class="panel pie-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">จำแนกตามประเภทพื้นที่</p><h2>จุดความร้อนตามพื้นที่รับผิดชอบ</h2></div>
          <span class="unit-pill">จุด · ปีที่เลือก</span>
        </div>
        <div class="pie-content">
          <div class="pie-chart-wrap">
            <canvas id="responsibility-chart" aria-label="กราฟวงกลมจุดความร้อนแยกตามพื้นที่รับผิดชอบจาก LU_NAME"></canvas>
            <div class="pie-center"><strong id="responsibility-total">—</strong><span>จุดความร้อน</span></div>
          </div>
          <ul id="responsibility-legend" class="pie-legend" aria-label="รายละเอียดประเภทพื้นที่รับผิดชอบ"></ul>
        </div>
      </article>
    </section>

    <section class="lower-grid">
      <article class="panel map-panel">
        <div class="panel-heading map-heading">
          <div><p class="panel-kicker">สำรวจตำแหน่งบนแผนที่</p><h2>แผนที่สถานการณ์</h2></div>
          <div class="map-heading-actions">
            <button type="button" class="map-clear-button" id="reset-map-view">ล้างแผนที่</button>
            <span class="map-year-badge" id="map-year-badge">—</span>
          </div>
        </div>
        <div class="map-filter-controls" aria-label="ตัวกรองพื้นที่บนแผนที่">
          <label class="map-filter-control"><span>ปีข้อมูล</span><select id="map-year-select" aria-label="เลือกปีข้อมูลของแผนที่"></select></label>
          <label class="map-filter-control"><span>อำเภอ</span><select id="map-district-select" aria-label="เลือกอำเภอ"><option value="">ทุกอำเภอ</option></select></label>
          <label class="map-filter-control"><span>ตำบล</span><select id="map-subdistrict-select" aria-label="เลือกตำบล" disabled><option value="">เลือกอำเภอก่อน</option></select></label>
          <button type="button" class="map-reset-button" id="reset-map-filters">ทุกพื้นที่</button>
        </div>
        <p class="map-subtitle">เลือกปีและพื้นที่เพื่อกรองข้อมูล · คลิกจุดบนแผนที่เพื่อดูรายละเอียด</p>
        <div class="map-toolbar">
          <span class="map-toolbar-label">ชั้นข้อมูล</span>
          <label class="layer-toggle"><input id="toggle-hotspots" type="checkbox" checked><span class="legend-dot hotspot-dot"></span>จุดความร้อน</label>
          <label class="layer-toggle"><input id="toggle-burned" type="checkbox"><span class="legend-dot burned-dot"></span>พื้นที่เผาไหม้</label>
          <label class="layer-toggle" title="จุดที่อยู่ในระยะ 500 เมตรและพบในอย่างน้อย 2 ปี ระหว่าง พ.ศ. 2565–2568"><input id="toggle-recurring" type="checkbox"><span class="legend-dot recurring-dot"></span>พื้นที่พบจุดซ้ำ (500 ม. · ≥2 ปี)</label>
          <span class="map-hint">เปลี่ยนแผนที่พื้นหลังได้ที่ปุ่มมุมขวาบน</span>
        </div>
        <div id="map" role="application" aria-label="แผนที่จุดความร้อนและพื้นที่เผาไหม้จังหวัดพิษณุโลก"></div>
        <div class="map-footer"><span><i class="legend-outline"></i>ขอบเขตอำเภอในจังหวัดพิษณุโลก</span><span id="map-status">กำลังเตรียมแผนที่</span></div>
      </article>

      <article class="panel district-panel">
        <div class="panel-heading">
          <div><p class="panel-kicker">เปรียบเทียบพื้นที่</p><h2>สถิติรายอำเภอ</h2></div>
          <span class="unit-pill">ปีที่เลือก</span>
        </div>
        <div class="district-tabs" role="group" aria-label="เลือกสถิติรายอำเภอ">
          <button type="button" class="tab-button is-active" data-metric="hotspots">จุดความร้อน</button>
          <button type="button" class="tab-button" data-metric="burnedRai">พื้นที่เผาไหม้</button>
        </div>
        <div class="district-chart-wrap"><canvas id="district-chart" aria-label="กราฟเปรียบเทียบสถิติรายอำเภอ"></canvas></div>
        <p class="chart-note">เรียงจากค่าสูงสุดในปีที่เลือก · เลือกปุ่มด้านบนเพื่อสลับประเภทข้อมูล</p>
      </article>
    </section>

    <footer class="page-footer">
      <span>แหล่งข้อมูล: ไฟล์ Excel และขอบเขตพื้นที่ที่จัดเตรียมไว้ในระบบ</span>
      <span id="data-coverage">กำลังอ่านช่วงเวลาข้อมูล…</span>
    </footer>
  </main>

  <div id="error-message" class="error-message" role="alert" hidden></div>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js"></script>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="assets/js/dashboard.js?v=26"></script>
  <script src="assets/js/enhance.js?v=4"></script>
</body>
</html>
