# Sonicache для Android

Автономное Android-приложение Sonicache в стиле iPhone OS 4 / iTunes 10 по макету [`docs/design/itunes/mobile.html`](../docs/design/itunes/mobile.html).

## Архитектура

- **UI (`sonicache/mobile_web/`)** — HTML/CSS/JS интерфейс из макета `mobile.html` (Альбомы, Артисты, Исполняется с переворотом обложки, Загрузки, Каталог Deezer, Хранилище, Настройки, альбомный Cover Flow), работающий в нативном `WebView`.
- **Бэкенд (`sonicache/mobile_server.py`)** — встроенный Python 3.11 через **Chaquopy** (`yt-dlp`, `ytmusicapi`, `mutagen`, `requests[socks]`) + встроенный **FFmpeg** (`youtubedl-android:ffmpeg`).
- **Интеграция с Android (`MainActivity.kt`)**:
  - сохраняет музыку в `Music/Sonicache` и сразу регистрирует треки в `MediaScannerConnection`;
  - принимает ссылки из системного меню «Поделиться» (Spotify, YouTube, Apple Music, Deezer, Bandcamp);
  - аппаратная/жестовая кнопка «Назад» шагает назад по стеку экранов.

## Проверка интерфейса без Android SDK (на ПК)

```bash
python -m sonicache.mobile_server --port 8765
```

Откройте `http://127.0.0.1:8765` в браузере (в DevTools включите мобильный вид 390×844).

## Сборка `.apk`

### Через GitHub Actions (проще всего)
Запустите workflow **Build Android APK** (`.github/workflows/build-android.yml`) вручную или пушем тега `v*` — готовый `Sonicache-android.apk` появится в артефактах.

### Локально (Android Studio / Gradle)
Откройте папку `android/` в Android Studio (нужны JDK 17, Android SDK 34 и Python 3.11) и выполните:

```bash
cd android
gradle :app:assembleDebug
```

Готовый файл: `android/app/build/outputs/apk/debug/app-debug.apk`.
