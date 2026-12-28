package com.mojave333.sonicache

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.media.AudioManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.chaquo.python.PyObject
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val executor = Executors.newSingleThreadExecutor()
    private var serverReady = false
    private var pendingSharedText: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#6d84a2")
        window.navigationBarColor = Color.BLACK

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        }
        volumeControlStream = AudioManager.STREAM_MUSIC
        webView.addJavascriptInterface(AndroidAudioBridge(), "AndroidAudio")
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                serverReady = true
                deliverPendingShare()
            }
        }

        val splashMsg = if (Locale.getDefault().language.equals("ru", ignoreCase = true)) {
            "Запуск медиатеки…"
        } else {
            "Starting library…"
        }

        // Splash placeholder while embedded Python server boots (~0.5s)
        webView.loadData(
            """
            <html><body style="margin:0;height:100vh;display:grid;place-items:center;
            background:linear-gradient(#b0bccd,#6d84a2);font-family:sans-serif;color:#fff;">
            <div style="text-align:center">
              <div style="font-size:24px;font-weight:bold;text-shadow:0 -1px 0 rgba(0,0,0,.4)">Sonicache</div>
              <div style="font-size:13px;opacity:.85;margin-top:6px">$splashMsg</div>
            </div>
            </body></html>
            """.trimIndent(),
            "text/html; charset=utf-8",
            "utf-8"
        )

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!serverReady) {
                    finish()
                    return
                }
                webView.evaluateJavascript("window.sonicacheBack && window.sonicacheBack()") { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })

        requestRuntimePermissions()
        extractShareIntent(intent)
        bootPythonServer()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        extractShareIntent(intent)
        deliverPendingShare()
    }

    override fun onResume() {
        super.onResume()
        notifyVolumeChanged()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val handled = super.onKeyDown(keyCode, event)
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
            webView.postDelayed({ notifyVolumeChanged() }, 60)
        }
        return handled
    }

    private fun currentMediaVolume(): Float {
        val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return 0.85f
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val cur = am.getStreamVolume(AudioManager.STREAM_MUSIC)
        return (cur.toFloat() / max.toFloat()).coerceIn(0f, 1f)
    }

    private fun notifyVolumeChanged() {
        if (!serverReady) return
        val v = currentMediaVolume()
        webView.post {
            webView.evaluateJavascript("window.sonicacheVolumeChanged && window.sonicacheVolumeChanged($v)", null)
        }
    }

    private inner class AndroidAudioBridge {
        @JavascriptInterface
        fun getVolume(): Float = currentMediaVolume()

        @JavascriptInterface
        fun setVolume(value: Float) {
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val target = Math.round(value.coerceIn(0f, 1f) * max).coerceIn(0, max)
            am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
        }

        @JavascriptInterface
        fun setBackgroundActive(active: Boolean, status: String) {
            runOnUiThread {
                if (active) {
                    SonicacheService.start(applicationContext, status)
                } else {
                    SonicacheService.stop(applicationContext)
                }
            }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (serverReady) {
            webView.postDelayed({
                webView.evaluateJavascript("window.dispatchEvent(new Event('orientationchange'))", null)
            }, 80)
        }
    }

    private fun extractShareIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
            if (!shared.isNullOrEmpty()) {
                pendingSharedText = shared
            }
        }
    }

    private fun deliverPendingShare() {
        val text = pendingSharedText ?: return
        if (!serverReady) return
        pendingSharedText = null
        val escaped = text
            .replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\n", " ")
        webView.post {
            webView.evaluateJavascript("window.sonicacheIncomingLink && window.sonicacheIncomingLink('$escaped')", null)
        }
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_AUDIO)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.READ_MEDIA_AUDIO)
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        } else if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            }
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), 101)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
            val prefs = getSharedPreferences("sonicache_prefs", MODE_PRIVATE)
            if (!prefs.getBoolean("asked_all_files", false)) {
                prefs.edit().putBoolean("asked_all_files", true).apply()
                try {
                    val intent = Intent(
                        Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                        Uri.parse("package:$packageName")
                    )
                    startActivity(intent)
                } catch (_: Throwable) {
                    try {
                        startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
                    } catch (_: Throwable) {
                    }
                }
            }
        }
    }

    private fun resolveMusicDir(): File {
        // Use app-internal ext4/f2fs storage so yt-dlp/ffmpeg/mutagen have full POSIX support
        // (utime/chmod/rename) without Android FUSE/sdcardfs EPERM; finished tracks are also
        // exported to public Music/Sonicache via MediaStore.
        val appMusic = File(filesDir, "Music")
        appMusic.mkdirs()
        return appMusic
    }

    private fun exportToMediaStore(path: String) {
        val file = File(path)
        if (!file.isFile) return
        val publicRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC).absolutePath
        // If file is already inside public Music (e.g. after tagging in-place), just rescan it
        if (file.absolutePath.startsWith(publicRoot)) {
            MediaScannerConnection.scanFile(applicationContext, arrayOf(path), null, null)
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val ext = file.extension.lowercase()
                val mime = when (ext) {
                    "mp3" -> "audio/mpeg"
                    "m4a" -> "audio/mp4"
                    "opus" -> "audio/ogg"
                    "flac" -> "audio/flac"
                    else -> "audio/*"
                }
                val albumFolder = file.parentFile?.name ?: "Sonicache"
                val relPath = "${Environment.DIRECTORY_MUSIC}/Sonicache/$albumFolder"
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
                    put(MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relPath)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val resolver = applicationContext.contentResolver
                val uri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values) ?: return
                resolver.openOutputStream(uri)?.use { out ->
                    file.inputStream().use { it.copyTo(out) }
                }
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            } catch (_: Throwable) {
            }
        } else {
            MediaScannerConnection.scanFile(applicationContext, arrayOf(path), null, null)
        }
    }

    private fun initFfmpeg(): Pair<String, String> {
        try {
            YoutubeDL.getInstance().init(applicationContext)
        } catch (_: Throwable) {
        }
        try {
            FFmpeg.getInstance().init(applicationContext)
        } catch (_: Throwable) {
        }
        val nativeDir = File(applicationInfo.nativeLibraryDir ?: "")
        val pkgsRoot = File(noBackupFilesDir, "youtubedl-android/packages")
        val ffmpegPkg = File(pkgsRoot, "ffmpeg")
        val pythonPkg = File(pkgsRoot, "python")
        val libDirs = listOf(
            File(ffmpegPkg, "usr/lib"),
            File(pythonPkg, "usr/lib"),
            File(ffmpegPkg, "lib"),
            nativeDir
        ).filter { it.isDirectory }.map { it.absolutePath }.distinct()
        val libPath = libDirs.joinToString(":")
        val binCandidates = listOf(
            File(nativeDir, "libffmpeg.so"),
            File(ffmpegPkg, "usr/bin/ffmpeg"),
            File(ffmpegPkg, "bin/ffmpeg")
        )
        val ffmpegBin = binCandidates.firstOrNull { it.isFile }?.absolutePath ?: ""
        return Pair(ffmpegBin, libPath)
    }

    private fun bootPythonServer() {
        executor.execute {
            val (ffmpegPath, ffmpegLibDir) = initFfmpeg()
            if (!Python.isStarted()) {
                Python.start(AndroidPlatform(this))
            }
            val py = Python.getInstance()
            // Forward Android system Wi-Fi HTTP proxy to Python if configured
            val proxyHost = System.getProperty("http.proxyHost")?.trim()
            val proxyPort = System.getProperty("http.proxyPort")?.trim()
            if (!proxyHost.isNullOrEmpty()) {
                val proxyUrl = if (!proxyPort.isNullOrEmpty()) "http://$proxyHost:$proxyPort" else "http://$proxyHost"
                val osMod = py.getModule("os")
                val env = osMod["environ"]
                env?.callAttr("setdefault", "HTTP_PROXY", proxyUrl)
                env?.callAttr("setdefault", "HTTPS_PROXY", proxyUrl)
            }
            val mod = py.getModule("sonicache.mobile_server")
            val musicDir = resolveMusicDir().absolutePath
            val dataDir = filesDir.absolutePath
            val nativeLibDir = applicationInfo.nativeLibraryDir ?: ""

            val scanCallback = PyObject.fromJava(object {
                @Suppress("unused")
                fun __call__(path: String) {
                    exportToMediaStore(path)
                }
            })

            val publicMusic = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC).absolutePath

            val port = mod.callAttr(
                "start_android",
                musicDir,
                dataDir,
                nativeLibDir,
                scanCallback,
                ffmpegPath,
                ffmpegLibDir,
                publicMusic
            ).toInt()

            runOnUiThread {
                webView.loadUrl("http://127.0.0.1:$port/")
            }
        }
    }
}
