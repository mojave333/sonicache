"""The icon by the clock and the notices it gives (Windows)."""

import ctypes
import sys
from ctypes import wintypes
from pathlib import Path

import pytest

from sonicache import tray

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="the notification area is Windows'")
ICON = Path(tray.__file__).with_name("web") / "icon.ico"


class IconInfo(ctypes.Structure):
    _fields_ = [("fIcon", wintypes.BOOL), ("xHotspot", wintypes.DWORD), ("yHotspot", wintypes.DWORD),
                ("hbmMask", ctypes.c_void_p), ("hbmColor", ctypes.c_void_p)]


class Bitmap(ctypes.Structure):
    _fields_ = [("bmType", wintypes.LONG), ("bmWidth", wintypes.LONG), ("bmHeight", wintypes.LONG),
                ("bmWidthBytes", wintypes.LONG), ("bmPlanes", wintypes.WORD), ("bmBitsPixel", wintypes.WORD),
                ("bmBits", ctypes.c_void_p)]


def width(icon: int) -> int:
    user32, gdi32 = ctypes.WinDLL("user32"), ctypes.WinDLL("gdi32")
    user32.GetIconInfo.argtypes = [ctypes.c_void_p, ctypes.POINTER(IconInfo)]
    gdi32.GetObjectW.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
    gdi32.DeleteObject.argtypes = [ctypes.c_void_p]
    info, bitmap = IconInfo(), Bitmap()
    assert user32.GetIconInfo(icon, ctypes.byref(info))
    try:
        gdi32.GetObjectW(info.hbmColor, ctypes.sizeof(Bitmap), ctypes.byref(bitmap))
    finally:
        gdi32.DeleteObject(info.hbmColor)
        gdi32.DeleteObject(info.hbmMask)
    return bitmap.bmWidth


def test_the_notices_picture_is_the_icons_largest():
    """Windows shows it bigger than SM_CXICON, stretching a smaller one out of
    focus, and refuses one smaller than SM_CXICON (ERROR_INCORRECT_SIZE) once
    the window has made the process DPI-aware, which it does only after the
    icon by the clock is made."""
    icon = tray.Tray(ICON, "Sonicache", lambda: {}, on_open=lambda: None, on_check=lambda: None,
                     on_quit=lambda: None)
    if not icon.show():
        pytest.skip("no notification area here")
    try:
        assert width(icon._picture) == 256
    finally:
        icon.close()


def test_notify_sound_asset_exists_and_play_sound_handles_missing(tmp_path):
    sound = Path(tray.__file__).with_name("web") / "notify.wav"
    assert sound.is_file() and sound.read_bytes()[:4] == b"RIFF"
    assert tray.play_sound(tmp_path / "missing.wav") is False


def test_notify_silent_flag_sets_niif_nosound(monkeypatch):
    seen = []

    def fake_shell_notify(message, data_ptr):
        seen.append(data_ptr._obj.dwInfoFlags)
        return True

    icon = tray.Tray(ICON, "Sonicache", lambda: {}, on_open=lambda: None, on_check=lambda: None,
                     on_quit=lambda: None)
    icon._hwnd = 1
    monkeypatch.setattr(tray._shell32, "Shell_NotifyIconW", fake_shell_notify)
    assert icon.notify("Title", "Body", silent=True) is True
    assert icon.notify("Title", "Body", silent=False) is True
    assert seen[0] & tray._NIIF_NOSOUND
    assert not (seen[1] & tray._NIIF_NOSOUND)



def test_show_window_does_not_unmaximize_maximized_window(monkeypatch):
    from sonicache import gui

    calls = []

    class FakeWindow:
        native = None

        def show(self):
            calls.append("show")

        def restore(self):
            calls.append("restore")

    api = gui.Api()
    api._window = FakeWindow()
    api._hidden = True
    monkeypatch.setattr(api, "window_state", lambda: True)

    api.show_window()
    assert "show" in calls
    assert "restore" not in calls
    assert api._hidden is False
