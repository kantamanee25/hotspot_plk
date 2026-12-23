#!/usr/bin/env python
"""Build the dashboard JSON and GeoJSON files from the local Excel and SHP sources."""

from __future__ import annotations

import json
import math
import os
import re
import shutil
import subprocess
import sys
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
YEARS = range(2022, 2027)
RECURRENCE_YEARS = range(2022, 2026)
RECURRENCE_RADIUS_METERS = 500
RECURRENCE_MIN_YEARS = 2
EARTH_RADIUS_METERS = 6_371_008.8
NS = {
    "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "office": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "package": "http://schemas.openxmlformats.org/package/2006/relationships",
}
THAI_MONTHS = {
    "มกราคม": 1, "กุมภาพันธ์": 2, "มีนาคม": 3, "เมษายน": 4,
    "พฤษภาคม": 5, "มิถุนายน": 6, "กรกฎาคม": 7, "สิงหาคม": 8,
    "กันยายน": 9, "ตุลาคม": 10, "พฤศจิกายน": 11, "ธันวาคม": 12,
}
BURN_AREA_FIELDS = {
    2022: ("Rai", "Rai"),
    2023: ("Rai", "Rai"),
    2024: ("Area_rai", "Area_rai"),
    2025: ("Area_Rai", "Area_Rai"),
    2026: ("Area_rai", "Area_Map"),
}
BURN_AREA_DIVISORS = {2022: 1, 2023: 1, 2024: 1, 2025: 1, 2026: 1600}
DISTRICT_LABELS = {
    "chat trakan": "ชาติตระการ",
    "nakhon thai": "นครไทย",
    "bang krathum": "บางกระทุ่ม",
    "bang rakam": "บางระกำ",
    "phrom phiram": "พรหมพิราม",
    "wang thong": "วังทอง",
    "wat bot": "วัดโบสถ์",
    "noen maprang": "เนินมะปราง",
    "mueang phitsanulok": "เมืองพิษณุโลก",
    "muang phitsanulok": "เมืองพิษณุโลก",
}


def cell_value(cell: ET.Element, shared_strings: list[str]) -> str:
    value = cell.find("main:v", NS)
    if cell.attrib.get("t") == "s" and value is not None:
        return shared_strings[int(value.text)]
    if cell.attrib.get("t") == "inlineStr":
        return "".join(part.text or "" for part in cell.findall(".//main:t", NS))
    return value.text if value is not None and value.text else ""


def column_index(reference: str) -> int:
    letters = re.match(r"[A-Z]+", reference)
    if not letters:
        return 0
    result = 0
    for character in letters.group(0):
        result = result * 26 + ord(character) - ord("A") + 1
    return result - 1


def workbook_rows(path: Path):
    with zipfile.ZipFile(path) as workbook:
        shared_strings = []
        if "xl/sharedStrings.xml" in workbook.namelist():
            strings_root = ET.fromstring(workbook.read("xl/sharedStrings.xml"))
            shared_strings = [
                "".join(part.text or "" for part in item.findall(".//main:t", NS))
                for item in strings_root.findall("main:si", NS)
            ]

        workbook_root = ET.fromstring(workbook.read("xl/workbook.xml"))
        relationships_root = ET.fromstring(workbook.read("xl/_rels/workbook.xml.rels"))
        relationships = {
            relation.attrib["Id"]: relation.attrib["Target"]
            for relation in relationships_root.findall("package:Relationship", NS)
        }
        sheets = workbook_root.findall("main:sheets/main:sheet", NS)
        if not sheets:
            raise ValueError(f"ไม่พบ worksheet ในไฟล์ {path.name}")

        target = relationships[sheets[0].attrib[f"{{{NS['office']}}}id"]]
        sheet_path = target.lstrip("/") if target.startswith("/") else target
        if not sheet_path.startswith("xl/"):
            sheet_path = f"xl/{sheet_path}"
        sheet_root = ET.fromstring(workbook.read(sheet_path))
        rows = sheet_root.findall(".//main:sheetData/main:row", NS)
        if not rows:
            return

        header_cells = rows[0].findall("main:c", NS)
        headers = [""] * (max((column_index(cell.attrib.get("r", "")) for cell in header_cells), default=-1) + 1)
        for cell in header_cells:
            headers[column_index(cell.attrib.get("r", ""))] = cell_value(cell, shared_strings).strip()

        for row in rows[1:]:
            values = {}
            for cell in row.findall("main:c", NS):
                index = column_index(cell.attrib.get("r", ""))
                if index < len(headers) and headers[index]:
                    values[headers[index]] = cell_value(cell, shared_strings).strip()
            if any(values.values()):
                yield values


def field(row: dict[str, str], *names: str) -> str:
    normalized = {key.casefold(): value for key, value in row.items()}
    for name in names:
        value = normalized.get(name.casefold(), "")
        if value not in ("", None):
            return str(value).strip()
    return ""


def number(value: str) -> float | None:
    if not value:
        return None
    try:
        result = float(value.replace(",", "").strip())
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def parse_date(value: str) -> date | None:
    value = value.strip()
    if not value:
        return None
    if re.fullmatch(r"\d{8}", value):
        try:
            return datetime.strptime(value, "%Y%m%d").date()
        except ValueError:
            pass
    if re.fullmatch(r"\d{4,5}(?:\.\d+)?", value):
        serial = float(value)
        if 30000 <= serial <= 80000:
            return (datetime(1899, 12, 30) + timedelta(days=serial)).date()
    for pattern in ("%Y/%m/%d", "%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(value[:10], pattern).date()
        except ValueError:
            continue
    for thai_month, month_number in THAI_MONTHS.items():
        if thai_month in value:
            leading_day = re.search(r"\b([1-9]|[12]\d|3[01])\b", value)
            try:
                return date(2000, month_number, int(leading_day.group(1)) if leading_day else 1)
            except ValueError:
                return date(2000, month_number, 1)
    return None


def district_name(row: dict[str, str]) -> str:
    english_name = field(row, "AP_EN", "AMPHOE_E").casefold()
    if english_name in DISTRICT_LABELS:
        return DISTRICT_LABELS[english_name]
    thai_name = field(row, "AP_TN", "AMPHOE_T", "AMPHOE", "AP_CODE")
    thai_name = re.sub(r"^อ\.\s*", "", thai_name).strip()
    return thai_name or "ไม่ระบุ"


def source_file(folder: str, year: int) -> Path:
    directory = ROOT / folder
    matches = [
        path for path in directory.glob("*.xlsx")
        if not path.name.startswith("~$") and str(year) in path.name
    ]
    if len(matches) != 1:
        raise FileNotFoundError(f"ต้องมีไฟล์ Excel ของปี {year} ในโฟลเดอร์ {folder} (พบ {len(matches)} ไฟล์)")
    return matches[0]


def build_statistics():
    yearly = {
        year: {
            "year": year,
            "hotspots": 0,
            "burnedRai": 0.0,
            "districts": defaultdict(lambda: {"hotspots": 0, "burnedRai": 0.0}),
            "landUse": defaultdict(int),
            "responsibilityAreas": defaultdict(int),
            "monthlyHotspots": [0] * 12,
            "dailyHotspots": defaultdict(int),
            "dateMin": None,
            "dateMax": None,
        }
        for year in YEARS
    }
    hotspot_features = {}
    source_files = []

    for year in YEARS:
        source = source_file("NPP", year)
        source_files.append(source.relative_to(ROOT).as_posix())
        features = []
        stats = yearly[year]
        for row in workbook_rows(source):
            lat = number(field(row, "LATITUDE", "Lat"))
            lon = number(field(row, "LONGITUDE", "Lon"))
            if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            observed = parse_date(field(row, "ACQ_DATE", "th_date"))
            if observed:
                stats["dateMin"] = min(stats["dateMin"], observed) if stats["dateMin"] else observed
                stats["dateMax"] = max(stats["dateMax"], observed) if stats["dateMax"] else observed
            district = district_name(row)
            frp = number(field(row, "FRP"))
            confidence = field(row, "CONFIDENCE") or "ไม่ระบุ"
            features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {
                    "date": observed.isoformat() if observed else "ไม่ระบุ",
                    "district": district,
                    "frp": round(frp, 2) if frp is not None else None,
                    "confidence": confidence,
                    "excelFields": row,
                },
            })
            stats["hotspots"] += 1
            stats["districts"][district]["hotspots"] += 1
            stats["landUse"][field(row, "LU_HP_Name") or "ไม่ระบุ"] += 1
            stats["responsibilityAreas"][field(row, "LU_NAME") or "ไม่ระบุ"] += 1
            local_date = parse_date(field(row, "th_date"))
            if local_date:
                stats["monthlyHotspots"][local_date.month - 1] += 1
                stats["dailyHotspots"][local_date.isoformat()] += 1
        hotspot_features[year] = {"type": "FeatureCollection", "features": features}

    for year in YEARS:
        source = source_file("BURNT", year)
        source_files.append(source.relative_to(ROOT).as_posix())
        area_field = BURN_AREA_FIELDS[year][0]
        stats = yearly[year]
        for row in workbook_rows(source):
            area = number(field(row, area_field))
            if area is None or area < 0:
                continue
            area /= BURN_AREA_DIVISORS[year]
            stats["burnedRai"] += area
            stats["districts"][district_name(row)]["burnedRai"] += area
        if year == 2026:
            stats["areaSourceNote"] = (
                "แปลง Area_rai จาก ตร.ม. เป็นไร่โดยหาร 1,600; ตรวจเทียบกับ Area_Map ที่ปัดเศษรายแถว"
            )
            stats["burnCoverage"] = "Burnt S2 · 1 ม.ค.–31 พ.ค. 2569"

    result = []
    for year in YEARS:
        stats = yearly[year]
        dates = [value for value in (stats["dateMin"], stats["dateMax"]) if value]
        coverage = ""
        if dates:
            first = min(dates).strftime("%d/%m/%Y")
            last = max(dates).strftime("%d/%m/%Y")
            coverage = f"ช่วงข้อมูลจุดความร้อน {first}–{last}"
        districts = [
            {
                "name": name,
                "hotspots": item["hotspots"],
                "burnedRai": round(item["burnedRai"], 2),
            }
            for name, item in stats["districts"].items()
        ]
        land_use = [
            {"name": name, "count": count}
            for name, count in sorted(stats["landUse"].items(), key=lambda item: item[1], reverse=True)
        ]
        responsibility_areas = [
            {"name": name, "count": count}
            for name, count in sorted(stats["responsibilityAreas"].items(), key=lambda item: item[1], reverse=True)
        ]
        daily_counts = stats["dailyHotspots"]
        daily_hotspots = []
        if daily_counts:
            current_date = min(date.fromisoformat(value) for value in daily_counts)
            last_date = max(date.fromisoformat(value) for value in daily_counts)
            while current_date <= last_date:
                date_key = current_date.isoformat()
                daily_hotspots.append({"date": date_key, "count": daily_counts.get(date_key, 0)})
                current_date += timedelta(days=1)
        result.append({
            "year": year,
            "hotspots": stats["hotspots"],
            "burnedRai": round(stats["burnedRai"], 2),
            "coverage": coverage,
            "areaSourceNote": stats.get("areaSourceNote", ""),
            "burnCoverage": stats.get("burnCoverage", ""),
            "districts": districts,
            "landUse": land_use,
            "responsibilityAreas": responsibility_areas,
            "monthlyHotspots": stats["monthlyHotspots"],
            "dailyHotspots": daily_hotspots,
        })

    return {
        "years": result,
        "coverageNote": "ปี 2569 เป็นข้อมูลบางส่วน (จุดความร้อนถึง 31 ต.ค.; พื้นที่เผาไหม้ Burnt S2 ถึง 31 พ.ค.) แหล่งข้อมูลและช่วงเวลาอาจต่างจากปีก่อน",
        "generatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "sourceFiles": source_files,
    }, hotspot_features


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    temporary.replace(path)


def gdal_environment() -> tuple[str, dict[str, str]]:
    environment = os.environ.copy()
    if os.name == "nt":
        ms4w = Path(os.environ.get("MS4W_HOME", r"C:\ms4w"))
        cgi = ms4w / "Apache" / "cgi-bin"
        gdal = ms4w / "tools" / "gdal-ogr"
        proj_bin = ms4w / "proj" / "bin"
        environment["GDAL_DATA"] = str(ms4w / "gdaldata")
        environment["PROJ_LIB"] = str(ms4w / "proj" / "nad")
        environment["PATH"] = os.pathsep.join([str(cgi), str(gdal), str(proj_bin), environment.get("PATH", "")])
        executable = shutil.which("ogr2ogr", path=environment["PATH"])
        if executable:
            return executable, environment
    executable = shutil.which("ogr2ogr")
    if not executable:
        raise RuntimeError("ไม่พบ ogr2ogr สำหรับแปลงขอบเขตแผนที่ กรุณาติดตั้ง GDAL/OGR หรือ MS4W")
    return executable, environment


def convert_shapefile(ogr2ogr: str, environment: dict[str, str], source: Path, destination: Path,
                      select: str | None = None, source_srs: str | None = None,
                      simplify: float | None = None) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.stem + ".tmp.geojson")
    if temporary.exists():
        temporary.unlink()
    command = [ogr2ogr, "-f", "GeoJSON", str(temporary), str(source), "-t_srs", "EPSG:4326", "-dim", "XY"]
    if source_srs:
        command.extend(["-s_srs", source_srs])
    if simplify is not None:
        command.extend(["-simplify", str(simplify)])
    if select:
        command.extend(["-select", select])
    try:
        subprocess.run(command, env=environment, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    except subprocess.CalledProcessError as error:
        details = error.stderr.strip() if error.stderr else str(error)
        raise RuntimeError(f"แปลงแผนที่ {source.name} ไม่สำเร็จ: {details}") from error
    temporary.replace(destination)


def build_recurring_hotspots(hotspot_features):
    points = []
    for year in RECURRENCE_YEARS:
        for feature in hotspot_features[year]["features"]:
            longitude, latitude = feature["geometry"]["coordinates"]
            points.append((latitude, longitude, year))

    reference_latitude = math.radians(17)
    buckets = defaultdict(list)
    cells = []
    for index, (latitude, longitude, _year) in enumerate(points):
        x = EARTH_RADIUS_METERS * math.radians(longitude) * math.cos(reference_latitude)
        y = EARTH_RADIUS_METERS * math.radians(latitude)
        cell = (math.floor(x / RECURRENCE_RADIUS_METERS), math.floor(y / RECURRENCE_RADIUS_METERS))
        cells.append(cell)
        buckets[cell].append(index)

    def neighboring_cells(cell):
        return [
            (cell[0] + dx, cell[1] + dy)
            for dx in (-1, 0, 1)
            for dy in (-1, 0, 1)
        ]

    def distance_meters(first, second):
        lat1, lon1 = math.radians(first[0]), math.radians(first[1])
        lat2, lon2 = math.radians(second[0]), math.radians(second[1])
        delta_lat, delta_lon = lat2 - lat1, lon2 - lon1
        arc = (
            math.sin(delta_lat / 2) ** 2
            + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
        )
        return 2 * EARTH_RADIUS_METERS * math.asin(math.sqrt(min(1, arc)))

    candidates = []
    for index, point in enumerate(points):
        nearby = []
        for cell in neighboring_cells(cells[index]):
            nearby.extend(
                candidate for candidate in buckets[cell]
                if distance_meters(point, points[candidate]) <= RECURRENCE_RADIUS_METERS
            )
        years = sorted({points[candidate][2] for candidate in nearby})
        if len(years) >= RECURRENCE_MIN_YEARS:
            candidates.append((len(years), len(nearby), index, years))

    candidates.sort(key=lambda item: (-item[0], -item[1], item[2]))
    selected = []
    selected_buckets = defaultdict(list)
    for candidate in candidates:
        year_count, hotspot_count, index, years = candidate
        if any(
            distance_meters(points[index], points[other]) < RECURRENCE_RADIUS_METERS
            for cell in neighboring_cells(cells[index])
            for other in selected_buckets[cell]
        ):
            continue
        selected.append((year_count, hotspot_count, index, years))
        selected_buckets[cells[index]].append(index)

    features = []
    for year_count, hotspot_count, index, years in selected:
        latitude, longitude, _year = points[index]
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
            "properties": {
                "radiusMeters": RECURRENCE_RADIUS_METERS,
                "minimumYears": RECURRENCE_MIN_YEARS,
                "yearCount": year_count,
                "years": years,
                "hotspotCount": hotspot_count,
            },
        })
    return {"type": "FeatureCollection", "features": features}


def build_maps(hotspot_features, recurring_features) -> None:
    ogr2ogr, environment = gdal_environment()
    maps_directory = ROOT / "data" / "maps"
    convert_shapefile(
        ogr2ogr,
        environment,
        ROOT / "plk_amphoe.shp",
        maps_directory / "boundary.geojson",
        select="amphoe_t,amphoe_e",
        source_srs="EPSG:3857",
        simplify=12,
    )

    for year in YEARS:
        write_json(maps_directory / f"hotspots_{year}.geojson", hotspot_features[year])
        source = next((ROOT / "BURNT").glob(f"*{year}*_Phitsanulok.shp"), None)
        if source is None:
            raise FileNotFoundError(f"ไม่พบ shapefile พื้นที่เผาไหม้ปี {year}")
        source_srs = "EPSG:3857" if year == 2026 else None
        tolerance = 12 if year == 2026 else 0.00006
        convert_shapefile(
            ogr2ogr,
            environment,
            source,
            maps_directory / f"burned_{year}.geojson",
            select=BURN_AREA_FIELDS[year][1],
            source_srs=source_srs,
            simplify=tolerance,
        )
    write_json(maps_directory / "recurring_hotspots.geojson", recurring_features)


def main() -> int:
    try:
        dashboard, hotspot_features = build_statistics()
        recurring_features = build_recurring_hotspots(hotspot_features)
        dashboard["recurringHotspots"] = len(recurring_features["features"])
        dashboard["recurringCriteria"] = "รัศมี 500 เมตร พบในอย่างน้อย 2 ปี พ.ศ. 2565–2568 (ไม่รวมปี 2569)"
        build_maps(hotspot_features, recurring_features)
        write_json(ROOT / "data" / "dashboard.json", dashboard)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile, subprocess.CalledProcessError, RuntimeError) as error:
        print(f"สร้างข้อมูลแดชบอร์ดไม่สำเร็จ: {error}", file=sys.stderr)
        return 1
    print(f"สร้างข้อมูลสำเร็จ: {len(dashboard['years'])} ปี, {len(dashboard['sourceFiles'])} ไฟล์ Excel")
    print(f"บันทึกข้อมูลไว้ที่ {ROOT / 'data'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
