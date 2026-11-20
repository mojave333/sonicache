"""Custom OS X / Growl-style desktop toast notification (Windows, GDI+ layered window).

Shows a crisp, alpha-blended notification card in the bottom-right corner above
the taskbar without stealing focus, without a taskbar button, and without the
Windows 11 header bar or low-res tray icon.
"""

from __future__ import annotations

import ctypes
import sys
import threading
import time
from ctypes import wintypes
from pathlib import Path
from typing import Callable

SUPPORTED = sys.platform == "win32"

_active_lock = threading.Lock()
_active_hwnd: int = 0
_class_registered = False

if SUPPORTED:
    _user32 = ctypes.WinDLL("user32", use_last_error=True)
    _gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
    _kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _gdiplus = ctypes.WinDLL("gdiplus", use_last_error=True)

    _LRESULT = getattr(wintypes, "LRESULT", ctypes.c_ssize_t)
    _WNDPROC = ctypes.WINFUNCTYPE(_LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

    _WS_POPUP = 0x80000000
    _WS_EX_TOPMOST = 0x00000008
    _WS_EX_TOOLWINDOW = 0x00000080
    _WS_EX_LAYERED = 0x00080000
    _WS_EX_NOACTIVATE = 0x08000000
    _SW_SHOWNOACTIVATE = 4
    _WM_DESTROY = 0x0002
    _WM_CLOSE = 0x0010
    _WM_LBUTTONUP = 0x0202
    _WM_RBUTTONUP = 0x0205
    _WM_TIMER = 0x0113
    _SPI_GETWORKAREA = 0x0030
    _ULW_ALPHA = 0x00000002
    _AC_SRC_OVER = 0x00
    _AC_SRC_ALPHA = 0x01
    _DIB_RGB_COLORS = 0
    _BI_RGB = 0
    _IDC_HAND = 32649

    class _WNDCLASSW(ctypes.Structure):
        _fields_ = [
            ("style", wintypes.UINT), ("lpfnWndProc", _WNDPROC),
            ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
            ("hInstance", wintypes.HINSTANCE), ("hIcon", wintypes.HICON),
            ("hCursor", wintypes.HICON), ("hbrBackground", wintypes.HBRUSH),
            ("lpszMenuName", wintypes.LPCWSTR), ("lpszClassName", wintypes.LPCWSTR),
        ]

    class _BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [
            ("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
            ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
            ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG),
            ("biYPelsPerMeter", wintypes.LONG), ("biClrUsed", wintypes.DWORD),
            ("biClrImportant", wintypes.DWORD),
        ]

    class _BITMAPINFO(ctypes.Structure):
        _fields_ = [("bmiHeader", _BITMAPINFOHEADER), ("bmiColors", wintypes.DWORD * 3)]

    class _BLENDFUNCTION(ctypes.Structure):
        _fields_ = [
            ("BlendOp", ctypes.c_byte), ("BlendFlags", ctypes.c_byte),
            ("SourceConstantAlpha", ctypes.c_byte), ("AlphaFormat", ctypes.c_byte),
        ]

    class _SIZE(ctypes.Structure):
        _fields_ = [("cx", wintypes.LONG), ("cy", wintypes.LONG)]

    class _POINT(ctypes.Structure):
        _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]

    class _RECTF(ctypes.Structure):
        _fields_ = [
            ("X", ctypes.c_float), ("Y", ctypes.c_float),
            ("Width", ctypes.c_float), ("Height", ctypes.c_float),
        ]

    class _GdiplusStartupInput(ctypes.Structure):
        _fields_ = [
            ("GdiplusVersion", wintypes.UINT),
            ("DebugEventCallback", ctypes.c_void_p),
            ("SuppressBackgroundThread", wintypes.BOOL),
            ("SuppressExternalCodecs", wintypes.BOOL),
        ]

    _kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
    _kernel32.GetModuleHandleW.restype = wintypes.HINSTANCE
    _user32.RegisterClassW.argtypes = [ctypes.POINTER(_WNDCLASSW)]
    _user32.RegisterClassW.restype = wintypes.ATOM
    _user32.LoadCursorW.argtypes = [wintypes.HINSTANCE, wintypes.LPCWSTR]
    _user32.LoadCursorW.restype = wintypes.HICON
    _user32.CreateWindowExW.argtypes = [
        wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
    ]
    _user32.CreateWindowExW.restype = wintypes.HWND
    _user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    _user32.DefWindowProcW.restype = _LRESULT
    _user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    _user32.DestroyWindow.argtypes = [wintypes.HWND]
    _user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    _user32.PostQuitMessage.argtypes = [ctypes.c_int]
    _user32.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
    _user32.DispatchMessageW.argtypes = [ctypes.POINTER(wintypes.MSG)]
    _user32.SetTimer.argtypes = [wintypes.HWND, ctypes.c_size_t, wintypes.UINT, ctypes.c_void_p]
    _user32.KillTimer.argtypes = [wintypes.HWND, ctypes.c_size_t]
    _user32.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, ctypes.c_void_p, wintypes.UINT]
    _user32.GetDC.argtypes = [wintypes.HWND]
    _user32.GetDC.restype = wintypes.HDC
    _user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
    _user32.UpdateLayeredWindow.argtypes = [
        wintypes.HWND, wintypes.HDC, ctypes.POINTER(_POINT), ctypes.POINTER(_SIZE),
        wintypes.HDC, ctypes.POINTER(_POINT), wintypes.COLORREF,
        ctypes.POINTER(_BLENDFUNCTION), wintypes.DWORD,
    ]
    _user32.UpdateLayeredWindow.restype = wintypes.BOOL

    _gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    _gdi32.CreateCompatibleDC.restype = wintypes.HDC
    _gdi32.DeleteDC.argtypes = [wintypes.HDC]
    _gdi32.CreateDIBSection.argtypes = [
        wintypes.HDC, ctypes.POINTER(_BITMAPINFO), wintypes.UINT,
        ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.DWORD,
    ]
    _gdi32.CreateDIBSection.restype = wintypes.HBITMAP
    _gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    _gdi32.SelectObject.restype = wintypes.HGDIOBJ
    _gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]

    # GDI+ bindings
    _gdiplus.GdiplusStartup.argtypes = [ctypes.POINTER(ctypes.c_size_t), ctypes.POINTER(_GdiplusStartupInput), ctypes.c_void_p]
    _gdiplus.GdiplusShutdown.argtypes = [ctypes.c_size_t]
    _gdiplus.GdipCreateFromHDC.argtypes = [wintypes.HDC, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDeleteGraphics.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipSetSmoothingMode.argtypes = [ctypes.c_void_p, ctypes.c_int]
    _gdiplus.GdipSetInterpolationMode.argtypes = [ctypes.c_void_p, ctypes.c_int]
    _gdiplus.GdipSetTextRenderingHint.argtypes = [ctypes.c_void_p, ctypes.c_int]
    _gdiplus.GdipCreatePath.argtypes = [ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDeletePath.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipAddPathArc.argtypes = [ctypes.c_void_p, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float]
    _gdiplus.GdipClosePathFigure.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipCreateSolidFill.argtypes = [wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipCreateLineBrushFromRect.argtypes = [ctypes.POINTER(_RECTF), wintypes.DWORD, wintypes.DWORD, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDeleteBrush.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipFillPath.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
    _gdiplus.GdipCreatePen1.argtypes = [wintypes.DWORD, ctypes.c_float, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDeletePen.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipDrawPath.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
    _gdiplus.GdipLoadImageFromFile.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDisposeImage.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipDrawImageRect.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float]
    _gdiplus.GdipCreateFontFamilyFromName.argtypes = [wintypes.LPCWSTR, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDeleteFontFamily.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipCreateFont.argtypes = [ctypes.c_void_p, ctypes.c_float, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipDeleteFont.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipCreateStringFormat.argtypes = [ctypes.c_int, wintypes.WORD, ctypes.POINTER(ctypes.c_void_p)]
    _gdiplus.GdipSetStringFormatTrimming.argtypes = [ctypes.c_void_p, ctypes.c_int]
    _gdiplus.GdipSetStringFormatLineAlign.argtypes = [ctypes.c_void_p, ctypes.c_int]
    _gdiplus.GdipDeleteStringFormat.argtypes = [ctypes.c_void_p]
    _gdiplus.GdipDrawString.argtypes = [
        ctypes.c_void_p, wintypes.LPCWSTR, ctypes.c_int, ctypes.c_void_p,
        ctypes.POINTER(_RECTF), ctypes.c_void_p, ctypes.c_void_p,
    ]


def _dpi_scale() -> float:
    try:
        dpi = _user32.GetDpiForSystem()
        if dpi > 0:
            return dpi / 96.0
    except Exception:
        pass
    return 1.0


def _rounded_rect_path(x: float, y: float, w: float, h: float, r: float) -> ctypes.c_void_p:
    path = ctypes.c_void_p()
    _gdiplus.GdipCreatePath(0, ctypes.byref(path))
    d = r * 2.0
    _gdiplus.GdipAddPathArc(path, x, y, d, d, 180.0, 90.0)
    _gdiplus.GdipAddPathArc(path, x + w - d, y, d, d, 270.0, 90.0)
    _gdiplus.GdipAddPathArc(path, x + w - d, y + h - d, d, d, 0.0, 90.0)
    _gdiplus.GdipAddPathArc(path, x, y + h - d, d, d, 90.0, 90.0)
    _gdiplus.GdipClosePathFigure(path)
    return path


def _render_toast_dib(title: str, text: str, icon_path: Path | None, scale: float):
    """Renders the toast card into a 32-bit premultiplied ARGB DIB section."""
    pad = int(round(12 * scale))
    card_w = int(round(344 * scale))
    card_h = int(round(80 * scale))
    w, h = card_w + pad * 2, card_h + pad * 2

    screen_dc = _user32.GetDC(None)
    mem_dc = _gdi32.CreateCompatibleDC(screen_dc)
    _user32.ReleaseDC(None, screen_dc)

    bmi = _BITMAPINFO()
    bmi.bmiHeader.biSize = ctypes.sizeof(_BITMAPINFOHEADER)
    bmi.bmiHeader.biWidth = w
    bmi.bmiHeader.biHeight = -h  # top-down
    bmi.bmiHeader.biPlanes = 1
    bmi.bmiHeader.biBitCount = 32
    bmi.bmiHeader.biCompression = _BI_RGB
    bits = ctypes.c_void_p()
    hbmp = _gdi32.CreateDIBSection(mem_dc, ctypes.byref(bmi), _DIB_RGB_COLORS, ctypes.byref(bits), None, 0)
    old_bmp = _gdi32.SelectObject(mem_dc, hbmp)

    g = ctypes.c_void_p()
    _gdiplus.GdipCreateFromHDC(mem_dc, ctypes.byref(g))
    _gdiplus.GdipSetSmoothingMode(g, 4)        # SmoothingModeAntiAlias
    _gdiplus.GdipSetInterpolationMode(g, 7)    # InterpolationModeHighQualityBicubic
    _gdiplus.GdipSetTextRenderingHint(g, 4)    # TextRenderingHintAntiAliasGridFit

    r = 11.0 * scale
    # Soft layered drop shadow
    for spread, alpha in ((8, 12), (5, 22), (2, 36)):
        sp = spread * scale
        spath = _rounded_rect_path(pad - sp * 0.5, pad + sp * 0.35, card_w + sp, card_h + sp * 0.85, r + sp * 0.35)
        sbrush = ctypes.c_void_p()
        _gdiplus.GdipCreateSolidFill((alpha << 24) | 0x000000, ctypes.byref(sbrush))
        _gdiplus.GdipFillPath(g, sbrush, spath)
        _gdiplus.GdipDeleteBrush(sbrush)
        _gdiplus.GdipDeletePath(spath)

    # Dark smoked-glass card fill (OS X / Growl aesthetic)
    card_path = _rounded_rect_path(pad, pad, card_w, card_h, r)
    rect = _RECTF(pad, pad, card_w, card_h)
    bg_brush = ctypes.c_void_p()
    _gdiplus.GdipCreateLineBrushFromRect(ctypes.byref(rect), 0xF0252A34, 0xF515181F, 1, 0, ctypes.byref(bg_brush))
    _gdiplus.GdipFillPath(g, bg_brush, card_path)
    _gdiplus.GdipDeleteBrush(bg_brush)

    # Subtle top glass sheen
    sheen_path = _rounded_rect_path(pad + 1, pad + 1, card_w - 2, card_h * 0.44, r - 1)
    sheen_rect = _RECTF(pad + 1, pad + 1, card_w - 2, card_h * 0.44)
    sheen_brush = ctypes.c_void_p()
    _gdiplus.GdipCreateLineBrushFromRect(ctypes.byref(sheen_rect), 0x1EFFFFFF, 0x02FFFFFF, 1, 0, ctypes.byref(sheen_brush))
    _gdiplus.GdipFillPath(g, sheen_brush, sheen_path)
    _gdiplus.GdipDeleteBrush(sheen_brush)
    _gdiplus.GdipDeletePath(sheen_path)

    # Crisp subtle border
    pen = ctypes.c_void_p()
    _gdiplus.GdipCreatePen1(0x34FFFFFF, max(1.0, scale), 2, ctypes.byref(pen))
    _gdiplus.GdipDrawPath(g, pen, card_path)
    _gdiplus.GdipDeletePen(pen)
    _gdiplus.GdipDeletePath(card_path)

    # High-res anti-aliased PNG logo
    icon_size = 48.0 * scale
    icon_x = pad + 16.0 * scale
    icon_y = pad + (card_h - icon_size) / 2.0
    if icon_path and icon_path.is_file():
        img = ctypes.c_void_p()
        if _gdiplus.GdipLoadImageFromFile(str(icon_path), ctypes.byref(img)) == 0 and img:
            _gdiplus.GdipDrawImageRect(g, img, icon_x, icon_y, icon_size, icon_size)
            _gdiplus.GdipDisposeImage(img)

    # Typography
    text_x = icon_x + icon_size + 14.0 * scale
    text_w = (pad + card_w) - text_x - 16.0 * scale
    fam = ctypes.c_void_p()
    _gdiplus.GdipCreateFontFamilyFromName("Segoe UI", None, ctypes.byref(fam))
    fmt = ctypes.c_void_p()
    _gdiplus.GdipCreateStringFormat(0x00001000, 0, ctypes.byref(fmt))  # StringFormatFlagsNoWrap
    _gdiplus.GdipSetStringFormatTrimming(fmt, 3)  # StringTrimmingEllipsisCharacter
    _gdiplus.GdipSetStringFormatLineAlign(fmt, 1)  # Center vertically

    title_font = ctypes.c_void_p()
    _gdiplus.GdipCreateFont(fam, 13.5 * scale, 1, 2, ctypes.byref(title_font))  # Bold, UnitPixel
    title_brush = ctypes.c_void_p()
    _gdiplus.GdipCreateSolidFill(0xFFF5F7FA, ctypes.byref(title_brush))
    title_rect = _RECTF(text_x, pad + 16.0 * scale, text_w, 22.0 * scale)
    _gdiplus.GdipDrawString(g, title, -1, title_font, ctypes.byref(title_rect), fmt, title_brush)

    body_font = ctypes.c_void_p()
    _gdiplus.GdipCreateFont(fam, 12.0 * scale, 0, 2, ctypes.byref(body_font))  # Regular, UnitPixel
    body_brush = ctypes.c_void_p()
    _gdiplus.GdipCreateSolidFill(0xFFB4C0D0, ctypes.byref(body_brush))
    body_rect = _RECTF(text_x, pad + 41.0 * scale, text_w, 20.0 * scale)
    _gdiplus.GdipDrawString(g, text, -1, body_font, ctypes.byref(body_rect), fmt, body_brush)

    for obj, fn in (
        (title_font, _gdiplus.GdipDeleteFont), (body_font, _gdiplus.GdipDeleteFont),
        (title_brush, _gdiplus.GdipDeleteBrush), (body_brush, _gdiplus.GdipDeleteBrush),
        (fmt, _gdiplus.GdipDeleteStringFormat), (fam, _gdiplus.GdipDeleteFontFamily),
        (g, _gdiplus.GdipDeleteGraphics),
    ):
        fn(obj)

    return mem_dc, hbmp, old_bmp, w, h


def _run_toast(title: str, text: str, icon_path: Path | None,
               on_click: Callable[[], None] | None, duration: float) -> None:
    global _active_hwnd, _class_registered
    token = ctypes.c_size_t()
    startup = _GdiplusStartupInput(GdiplusVersion=1)
    if _gdiplus.GdiplusStartup(ctypes.byref(token), ctypes.byref(startup), None) != 0:
        return

    mem_dc = hbmp = old_bmp = None
    hwnd = 0
    try:
        scale = _dpi_scale()
        mem_dc, hbmp, old_bmp, w, h = _render_toast_dib(title, text, icon_path, scale)

        work = wintypes.RECT()
        _user32.SystemParametersInfoW(_SPI_GETWORKAREA, 0, ctypes.byref(work), 0)
        margin = int(round(10 * scale))
        pos_x = work.right - w - margin
        pos_y = work.bottom - h - margin

        instance = _kernel32.GetModuleHandleW(None)
        started = time.monotonic()
        fade_in = 0.16
        fade_out = 0.26
        closing = [False]
        close_at = [started + fade_in + duration]

        def update_alpha(alpha_0_255: int) -> None:
            pt_dst = _POINT(pos_x, pos_y)
            sz = _SIZE(w, h)
            pt_src = _POINT(0, 0)
            blend = _BLENDFUNCTION(_AC_SRC_OVER, 0, max(0, min(255, alpha_0_255)), _AC_SRC_ALPHA)
            _user32.UpdateLayeredWindow(hwnd, None, ctypes.byref(pt_dst), ctypes.byref(sz),
                                        mem_dc, ctypes.byref(pt_src), 0, ctypes.byref(blend), _ULW_ALPHA)

        def wndproc(h_win, msg, wp, lp):
            if msg == _WM_LBUTTONUP:
                if on_click:
                    threading.Thread(target=on_click, daemon=True).start()
                _user32.DestroyWindow(h_win)
                return 0
            if msg in (_WM_RBUTTONUP, _WM_CLOSE):
                _user32.DestroyWindow(h_win)
                return 0
            if msg == _WM_TIMER:
                now = time.monotonic()
                if not closing[0]:
                    if now - started < fade_in:
                        update_alpha(int(255 * (now - started) / fade_in))
                    elif now >= close_at[0]:
                        closing[0] = True
                        close_at[0] = now
                    else:
                        update_alpha(255)
                else:
                    prog = (now - close_at[0]) / fade_out
                    if prog >= 1.0:
                        _user32.DestroyWindow(h_win)
                    else:
                        update_alpha(int(255 * (1.0 - prog)))
                return 0
            if msg == _WM_DESTROY:
                _user32.KillTimer(h_win, 1)
                _user32.PostQuitMessage(0)
                return 0
            return _user32.DefWindowProcW(h_win, msg, wp, lp)

        proc = _WNDPROC(wndproc)
        cls_name = f"SonicacheToast_{threading.get_ident()}"
        wc = _WNDCLASSW(
            lpfnWndProc=proc,
            hInstance=instance,
            hCursor=_user32.LoadCursorW(None, ctypes.cast(_IDC_HAND, wintypes.LPCWSTR)),
            lpszClassName=cls_name,
        )
        _user32.RegisterClassW(ctypes.byref(wc))

        with _active_lock:
            if _active_hwnd:
                _user32.PostMessageW(_active_hwnd, _WM_CLOSE, 0, 0)
            hwnd = _user32.CreateWindowExW(
                _WS_EX_LAYERED | _WS_EX_TOPMOST | _WS_EX_TOOLWINDOW | _WS_EX_NOACTIVATE,
                cls_name, "", _WS_POPUP, pos_x, pos_y, w, h, None, None, instance, None,
            )
            _active_hwnd = hwnd

        if not hwnd:
            return
        update_alpha(0)
        _user32.ShowWindow(hwnd, _SW_SHOWNOACTIVATE)
        _user32.SetTimer(hwnd, 1, 16, None)

        msg = wintypes.MSG()
        while _user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            _user32.DispatchMessageW(ctypes.byref(msg))
    finally:
        with _active_lock:
            if _active_hwnd == hwnd:
                _active_hwnd = 0
        if mem_dc and old_bmp:
            _gdi32.SelectObject(mem_dc, old_bmp)
        if hbmp:
            _gdi32.DeleteObject(hbmp)
        if mem_dc:
            _gdi32.DeleteDC(mem_dc)
        _gdiplus.GdiplusShutdown(token)


def show_toast(title: str, text: str, icon_path: Path | None = None, *,
               on_click: Callable[[], None] | None = None, duration: float = 4.5) -> bool:
    """Shows the custom desktop toast asynchronously. Returns True if launched."""
    if not SUPPORTED:
        return False
    threading.Thread(
        target=_run_toast,
        args=(title, text, icon_path, on_click, duration),
        name="sonicache-toast",
        daemon=True,
    ).start()
    return True
