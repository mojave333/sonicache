"""The lines the window and the command line say, added to the engine's table.

The lookup itself and the engine's own lines live in sonicache.engine.i18n;
importing this module is what teaches that table the rest of the program.
"""

from __future__ import annotations

from .engine.i18n import ENGLISH, LANGUAGES, resolve, set_language, t

__all__ = ["ENGLISH", "LANGUAGES", "resolve", "set_language", "t"]

# Russian → English. The window has its own copy of its lines in web/i18n.js.
ENGLISH.update({
    "→ Скопировано в iTunes: {name}": "→ Copied to iTunes: {name}",
    "! Не удалось скопировать в iTunes: {error}": "! Failed to copy to iTunes: {error}",
    # Command line
    "Скачивание альбомов, синглов и треков по ссылке из Spotify, Apple Music, "
    "Deezer, YouTube, SoundCloud, Last.fm и сайтов вроде Bandcamp.":
        "Downloads albums, singles and tracks by link from Spotify, Apple Music, "
        "Deezer, YouTube, SoundCloud, Last.fm and sites yt-dlp understands, such as Bandcamp.",
    "ссылки на альбомы, плейлисты или треки — либо название: «Исполнитель - Альбом»":
        "links to albums, playlists or tracks — or a name: \"Artist - Album\"",
    "папка для музыки (по умолчанию {path})": "music folder (default {path})",
    "формат файлов: mp3 (по умолчанию, 320 кбит/с), m4a (AAC 256), opus":
        "file format: mp3 (the default, 320 kbit/s), m4a (AAC 256), opus",
    "сколько треков качать одновременно (по умолчанию 3)":
        "how many tracks to download at once (default 3)",
    "только показать найденные совпадения, ничего не скачивать":
        "only show what was matched, download nothing",
    "брать cookies из браузера (chrome, edge, firefox…): нужно для видео "
    "с возрастным ограничением":
        "take cookies from a browser (chrome, edge, firefox…): needed for age-restricted videos",
    "имена файлов: auto — исполнитель только у гостей, artist — всегда, "
    "title — только номер и название":
        "file names: auto — performer only for guests, artist — always, "
        "title — number and title only",
    "папки альбомов: flat — «Исполнитель - Альбом (Год)», "
    "nested — «Исполнитель\\Альбом (Год)», album — «Альбом (Год)»":
        "album folders: flat — \"Artist - Album (Year)\", "
        "nested — \"Artist\\Album (Year)\", album — \"Album (Year)\"",
    "ограничить скорость: 500K, 2M (по умолчанию без ограничения)":
        "limit the speed: 500K, 2M (default: no limit)",
    "прокси для метаданных и загрузки: http://127.0.0.1:1080, socks5://…":
        "proxy for metadata and downloads: http://127.0.0.1:1080, socks5://…",
    "зеркало Spotify для стран, где он закрыт (relay/worker.js); off — без него, по умолчанию встроенное":
        "Spotify relay for the countries it is closed in (relay/worker.js); off for none, the built-in one by default",
    "язык интерфейса и сообщений": "language of the interface and the messages",
    "показать версию, какие ffmpeg и Deno нашлись и что открывается из этой сети, ничего не скачивая":
        "print the version, which ffmpeg and Deno were found and what opens from this network, "
        "download nothing",
    "проверяем сеть…": "checking the network…",
    "{link}: альбомов и EP: {count}": "{link}: albums and EPs: {count}",
    "записать тексты песен из LRCLIB: в теги, синхронные — в файл .lrc рядом":
        "write lyrics from LRCLIB: into the tags, synced ones into an .lrc file beside the track",
    "открывается": "opens",
    "плеер закрыт, релизы — со страниц-превью": "the player is closed, releases come from the preview pages",
    "не открывается": "does not open",
    "работает": "works",
    "не отвечает": "does not answer",
    "не задано": "not set",
    "зеркало Spotify: {state}": "Spotify relay: {state}",
    "прокси {client}: {url} (Spotify через него: {state}) — --proxy {url}":
        "{client} proxy: {url} (Spotify through it: {state}) — --proxy {url}",
    "АДРЕС": "ADDRESS",
    "БРАУЗЕР": "BROWSER",
    "СКОРОСТЬ": "SPEED",
    "ЯЗЫК": "LANGUAGE",
    "непонятная скорость: {value}. Примеры: 500K, 2M":
        "unreadable speed: {value}. For example: 500K, 2M",
    "укажите ссылку или название (или --check, чтобы проверить установку)":
        "give a link or a name (or --check to inspect the installation)",
    "папка для музыки: {path}": "music folder: {path}",
    "журнал: {path}": "log: {path}",
    "не найден": "not found",
    "\nОстановлено.": "\nStopped.",
    "измерить громкость и записать теги ReplayGain; сам звук не меняется":
        "measure the loudness and write ReplayGain tags; the audio itself is not changed",

    # Lists of links read from a file
    "ФАЙЛ": "FILE",
    "взять ссылки и названия из файла: .txt по одной на строку или CSV-выгрузка плейлиста":
        "take links and names from a file: a .txt with one per line, or a playlist exported as CSV",
    "не прочитать {file}: {error}": "cannot read {file}: {error}",
    "{file}: взято {count}, не разобрано строк: {skipped}": "{file}: {count} taken, {skipped} lines not understood",
    "Списки ссылок (*.txt;*.csv)": "Lists of links (*.txt;*.csv)",
    "Все файлы (*.*)": "All files (*.*)",
    "Файл слишком большой для списка ссылок": "The file is too large to be a list of links",

    # Updating from inside the window
    "Ссылка на установщик не с GitHub": "The installer link does not point at GitHub",
    "GitHub не сообщил хеш установщика": "GitHub did not report a hash for the installer",
    "Скачанный установщик не совпал с хешем на GitHub":
        "The downloaded installer does not match the hash GitHub published",

    # The window itself
    "Для окна программы нужен компонент Microsoft Edge WebView2, его нет в системе.\n\n"
    "Скачать и установить его сейчас? Установщик официальный, с сайта Microsoft.":
        "The program's window needs the Microsoft Edge WebView2 component, which this "
        "system does not have.\n\nDownload and install it now? The installer is the "
        "official one, from Microsoft.",
    "Не удалось установить WebView2 ({error}).\n\nСкачайте его вручную: "
    "https://go.microsoft.com/fwlink/p/?LinkId=2124703":
        "WebView2 could not be installed ({error}).\n\nDownload it by hand: "
        "https://go.microsoft.com/fwlink/p/?LinkId=2124703",
    "не удалось удалить {path}": "could not delete {path}",
    "не удалось удалить {path}: {error}": "could not delete {path}: {error}",

    # The log and the report
    "настройки: формат {format}, потоков {threads}, cookies: {cookies}":
        "settings: format {format}, {threads} threads, cookies: {cookies}",
    "не используются": "not used",
    "папка: {folder}": "folder: {folder}",
    "проблема: {problem}": "problem: {problem}",
    "не установлен": "not installed",
    "сборка": "built",
    "из исходников": "from source",
    "\n--- {path} (последние {lines} строк) ---": "\n--- {path} (last {lines} lines) ---",

    # The notification area and its notices
    "Открыть Sonicache": "Open Sonicache",
    "Проверить слежение сейчас": "Check the watched ones now",
    "Выход": "Quit",
    "Sonicache работает в фоне": "Sonicache keeps running",
    "Загрузки и слежение продолжаются. Открыть окно или выйти — через значок у часов":
        "Downloads and watching go on. The icon by the clock opens the window or quits",
    "скачано: {count}": "downloaded: {count}",
    "уже были: {count}": "already there: {count}",
    "не скачалось: {count}": "failed: {count}",
    "Не скачалось: {title}": "Not downloaded: {title}",
    "Скачано: {title}": "Downloaded: {title}",
    "Скачано не всё: {title}": "Partly downloaded: {title}",
    "ссылок с ошибкой: {count}": "links that failed: {count}",
    "Загрузки завершены: {count}": "Downloads finished: {count}",
    # The player's playlists and the listens sent to Last.fm and ListenBrainz
    "ListenBrainz не принял этот токен": "ListenBrainz did not accept this token",
    "ListenBrainz не ответил: {error}": "ListenBrainz did not answer: {error}",
    "Last.fm не ответил: {error}": "Last.fm did not answer: {error}",
    "Недавно слушали": "Recently played",
    "Часто слушаю": "Most played",
    "Плейлисты (*.m3u8)": "Playlists (*.m3u8)",
    "Плейлисты (*.m3u8;*.m3u)": "Playlists (*.m3u8;*.m3u)",
    "Картинки (*.jpg;*.jpeg;*.png;*.webp)": "Pictures (*.jpg;*.jpeg;*.png;*.webp)",
    "Нужна картинка JPEG, PNG или WebP не больше 8 МБ": "A JPEG, PNG or WebP picture of up to 8 MB is needed",
    "Плейлиста уже нет": "The playlist is gone",
    # Syncing to a device
    "Устройство не найдено": "The device is not there",
    "На устройстве не хватает места": "There is not enough room on the device",
    "Устройство не отвечает: {error}": "The device does not answer: {error}",
    "Не удалось открыть порт {port}: {error}": "Could not open port {port}: {error}",
    "Без исполнителя": "No artist",
    "Звуки WAV (*.wav)": "WAV sounds (*.wav)",
    "Проверка уведомлений": "Notification test",
    "Файл не найден": "File not found",
    "Не удалось сохранить теги: {error}": "Could not save tags: {error}",
    "Аудиофайлы не найдены": "No audio files found",
    "Неизвестная операция": "Unknown operation",
    "Не выбраны альбомы для синхронизации": "No albums selected for sync",
    "iTunes или Apple Music не найден на этом компьютере": "iTunes or Apple Music was not found on this computer",
    "Синхронизация с iTunes уже выполняется": "iTunes sync is already running",
})
