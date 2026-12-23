<?php
declare(strict_types=1);

$dataDirectory = __DIR__ . DIRECTORY_SEPARATOR . 'data';
$resource = $_GET['resource'] ?? 'dashboard';
$path = null;

if ($resource === 'dashboard') {
    $path = $dataDirectory . DIRECTORY_SEPARATOR . 'dashboard.json';
} elseif ($resource === 'layer') {
    $layer = $_GET['type'] ?? '';
    $year = filter_input(INPUT_GET, 'year', FILTER_VALIDATE_INT);

    if ($layer === 'boundary') {
        $path = $dataDirectory . DIRECTORY_SEPARATOR . 'maps' . DIRECTORY_SEPARATOR . 'boundary.geojson';
    } elseif ($layer === 'recurring') {
        $path = $dataDirectory . DIRECTORY_SEPARATOR . 'maps' . DIRECTORY_SEPARATOR . 'recurring_hotspots.geojson';
    } elseif (in_array($layer, ['hotspots', 'burned'], true) && $year !== false && $year >= 2022 && $year <= 2026) {
        $path = $dataDirectory . DIRECTORY_SEPARATOR . 'maps' . DIRECTORY_SEPARATOR . $layer . '_' . $year . '.geojson';
    }
}

if ($path === null) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'คำขอข้อมูลไม่ถูกต้อง'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (!is_file($path) || !is_readable($path)) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'ไม่พบข้อมูล กรุณาสร้างชุดข้อมูลด้วย tools/build_data.py'], JSON_UNESCAPED_UNICODE);
    exit;
}

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-cache, must-revalidate');
readfile($path);
