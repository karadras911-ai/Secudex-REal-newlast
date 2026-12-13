# ASSETS.md — Внешние PBR-ассеты и HDRI (Poly Haven)

Все перечисленные файлы получены через официальный Poly Haven API (`https://api.polyhaven.com`) по лицензии **CC0 1.0 Universal (Public Domain)** и хранятся локально в `public/assets/`.

## 1. PBR-текстуры (1K, JPEG)

### `blue_metal_plate` — Конструкционный окрашенный/шлифованный индустриальный металл
- **Назначение:** корпус техно-комнаты 1-го этажа, фасадная балка, кабина 4-этажного лифта, замкнутые камеры шахты и микрорельеф/шероховатость платинового отчёта (`src/scene/financialRoomRig.js`).
- **Лицензия:** CC0 1.0 (Poly Haven, `https://polyhaven.com/a/blue_metal_plate`)
- **Разрешение:** `1024×1024` (1K)

| Карта | Локальный путь | Исходный URL (Poly Haven) | Цветовое пространство в Three.js | Размер |
|---|---|---|---|---|
| Diffuse (Base Color) | `public/assets/textures/blue_metal_plate/blue_metal_plate_diff_1k.jpg` | `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/blue_metal_plate/blue_metal_plate_diff_1k.jpg` | `THREE.SRGBColorSpace` | 387 KB (395 923 B) |
| Normal GL (`nor_gl`) | `public/assets/textures/blue_metal_plate/blue_metal_plate_nor_gl_1k.jpg` | `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/blue_metal_plate/blue_metal_plate_nor_gl_1k.jpg` | `THREE.NoColorSpace` | 233 KB (238 025 B) |
| Roughness (`Rough`) | `public/assets/textures/blue_metal_plate/blue_metal_plate_rough_1k.jpg` | `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/blue_metal_plate/blue_metal_plate_rough_1k.jpg` | `THREE.NoColorSpace` | 394 KB (402 450 B) |

> **Примечание по полу:** дополнительный 512 px набор для пола не загружался: пол 1-го этажа — металлическая палуба (использует `blue_metal_plate` поверх координатной сетки), а 2-й этаж Зала суда уже имеет собственный PBR-паркет.

## 2. Студийная HDRI-среда (1K, `.hdr`)

### `studio_small_09` — Нейтральная студийная HDRI среднего контраста
- **Назначение:** `scene.environment` через `RGBELoader` + `PMREMGenerator` в `src/core/renderer.js` (`scene.background` не затрагивается — космос сохранён; до завершения асинхронной загрузки используется мгновенный fallback `createStudioEnvironment`).
- **Лицензия:** CC0 1.0 (Poly Haven, `https://polyhaven.com/a/studio_small_09`)
- **Разрешение:** `1K` (`#?RADIANCE`, `32-bit_rle_rgb`)

| Файл | Локальный путь | Исходный URL (Poly Haven) | Размер |
|---|---|---|---|
| Radiance HDR 1K | `public/assets/hdri/studio_small_09_1k.hdr` | `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr` | 1.54 MB (1 615 248 B) |

## 3. Суммарный вес скачанных ассетов
- Текстуры (`blue_metal_plate`, 3 карты 1K): **1 036 398 байт (~1.01 MB)**
- HDRI (`studio_small_09_1k.hdr`, 1K): **1 615 248 байт (~1.54 MB)**
- **Итого:** **2 651 646 байт (~2.53 MB)**
