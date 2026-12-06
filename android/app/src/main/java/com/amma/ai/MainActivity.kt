package com.amma.ai

import android.annotation.SuppressLint
import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.Locale

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private var speechRecognizer: SpeechRecognizer? = null
    private var pendingSpeechLanguage = "en"
    private var textToSpeech: TextToSpeech? = null
    private var textToSpeechReady = false
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var pendingGeoOrigin: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", BundledAppHandler(assets))
            .build()
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.setGeolocationEnabled(true)
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.javaScriptCanOpenWindowsAutomatically = false
            addJavascriptInterface(AmmaNativeBridge(this@MainActivity), "AmmaNative")
            webChromeClient = object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                    val fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                    val coarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                    if (fine || coarse) {
                        callback.invoke(origin, true, false)
                    } else {
                        pendingGeoCallback?.invoke(pendingGeoOrigin, false, false)
                        pendingGeoOrigin = origin
                        pendingGeoCallback = callback
                        requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), LOCATION_REQUEST_CODE)
                    }
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.host != WebViewAssetLoader.DEFAULT_DOMAIN) return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                    return assetLoader.shouldInterceptRequest(uri)
                }
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    return request?.url?.host != WebViewAssetLoader.DEFAULT_DOMAIN
                }
            }
        }
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(webView)
        webView.loadUrl("https://${WebViewAssetLoader.DEFAULT_DOMAIN}/")
        textToSpeech = TextToSpeech(this) { status ->
            textToSpeechReady = status == TextToSpeech.SUCCESS
            if (textToSpeechReady) textToSpeech?.language = Locale.forLanguageTag("en-IN")
        }
    }

    override fun onResume() {
        super.onResume()
        UsageTracking.onAppResume(this)
        if (::webView.isInitialized) webView.post { webView.evaluateJavascript("window.dispatchEvent(new Event('amma-native-resume'))", null) }
    }

    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    fun startSpeechRecognition(language: String) {
        pendingSpeechLanguage = language
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), SPEECH_REQUEST_CODE)
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            dispatchSpeechError("Speech recognition is not available on this phone.")
            return
        }
        speechRecognizer?.destroy()
        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) = Unit
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onPartialResults(partialResults: Bundle?) = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
                override fun onSegmentResults(segmentResults: Bundle?) = Unit
                override fun onEndOfSegmentedSession() = Unit
                override fun onError(error: Int) {
                    dispatchSpeechError(if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) "I did not catch that. Try speaking again." else "Voice input stopped. Please try again.")
                    destroyRecognizer()
                }
                override fun onResults(results: Bundle?) {
                    val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    if (transcript.isBlank()) dispatchSpeechError("I did not catch that. Try speaking again.") else dispatchSpeechResult(transcript)
                    destroyRecognizer()
                }
            })
            val locale = when (pendingSpeechLanguage) { "te" -> "te-IN"; "hi" -> "hi-IN"; else -> "en-IN" }
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            }
            try { startListening(intent) } catch (_: Exception) { dispatchSpeechError("Voice input could not start. Please try again."); destroyRecognizer() }
        }
    }

    fun stopSpeechRecognition() { speechRecognizer?.stopListening() }

    fun speakAmma(text: String, language: String) {
        runOnUiThread {
            val engine = textToSpeech ?: return@runOnUiThread
            if (!textToSpeechReady) return@runOnUiThread
            val locale = when (language) { "te" -> Locale.forLanguageTag("te-IN"); "hi" -> Locale.forLanguageTag("hi-IN"); else -> Locale.forLanguageTag("en-IN") }
            val support = engine.setLanguage(locale)
            if (support == TextToSpeech.LANG_MISSING_DATA || support == TextToSpeech.LANG_NOT_SUPPORTED) engine.language = Locale.forLanguageTag("en-IN")
            engine.speak(text.take(1000), TextToSpeech.QUEUE_FLUSH, null, "amma-chat-reply")
        }
    }

    fun stopAmmaSpeech() { runOnUiThread { textToSpeech?.stop() } }

    private fun dispatchSpeechResult(transcript: String) {
        val detail = JSONObject().put("transcript", transcript).toString()
        if (::webView.isInitialized) webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('amma-speech-result',{detail:$detail}))", null) }
    }

    private fun dispatchSpeechError(message: String) {
        val detail = JSONObject().put("message", message).toString()
        if (::webView.isInitialized) webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('amma-speech-error',{detail:$detail}))", null) }
    }

    private fun destroyRecognizer() { speechRecognizer?.destroy(); speechRecognizer = null }

    @Deprecated("Deprecated by Android but retained for minSdk-compatible runtime permission flow")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == SPEECH_REQUEST_CODE) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) startSpeechRecognition(pendingSpeechLanguage)
            else dispatchSpeechError("Microphone permission was not granted.")
        } else if (requestCode == LOCATION_REQUEST_CODE) {
            val granted = grantResults.any { it == PackageManager.PERMISSION_GRANTED }
            pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
            pendingGeoCallback = null
            pendingGeoOrigin = null
        }
    }

    override fun onDestroy() {
        pendingGeoCallback?.invoke(pendingGeoOrigin, false, false)
        pendingGeoCallback = null
        pendingGeoOrigin = null
        destroyRecognizer()
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        super.onDestroy()
    }

    companion object { const val NOTIFICATION_REQUEST_CODE = 6202; private const val SPEECH_REQUEST_CODE = 6203; private const val LOCATION_REQUEST_CODE = 6204 }
}

private class AmmaNativeBridge(private val activity: MainActivity) {
    @JavascriptInterface fun getStatus(): String = UsageTracking.status(activity).toString()
    @JavascriptInterface fun getTodayUsage(): String = UsageTracking.todayUsage(activity).toString()
    @JavascriptInterface fun saveConfig(json: String): String = try { UsageTracking.saveConfig(activity, json) } catch (error: Exception) { JSONObject().put("saved", false).put("error", error.message ?: "Invalid usage settings").toString() }
    @JavascriptInterface fun clearConfig() { activity.runOnUiThread { UsageTracking.clearConfig(activity) } }
    @JavascriptInterface fun openUsageAccessSettings() { activity.runOnUiThread { UsageTracking.openUsageSettings(activity) } }
    @JavascriptInterface fun requestNotificationPermission() { activity.runOnUiThread { UsageTracking.requestNotificationPermission(activity) } }
    @JavascriptInterface fun openNotificationSettings() { activity.runOnUiThread { UsageTracking.openNotificationSettings(activity) } }
    @JavascriptInterface fun startSpeechRecognition(language: String) { activity.runOnUiThread { activity.startSpeechRecognition(language) } }
    @JavascriptInterface fun stopSpeechRecognition() { activity.runOnUiThread { activity.stopSpeechRecognition() } }
    @JavascriptInterface fun speak(text: String, language: String) { activity.speakAmma(text, language) }
    @JavascriptInterface fun stopSpeaking() { activity.stopAmmaSpeech() }
}

private class BundledAppHandler(private val assets: android.content.res.AssetManager) : WebViewAssetLoader.PathHandler {
    override fun handle(path: String): WebResourceResponse? {
        val safePath = path.split('/').filter { it.isNotBlank() && it != "." && it != ".." }.joinToString("/")
        val requested = if (safePath.isBlank()) "www/index.html" else "www/$safePath"
        val actualPath = try { assets.open(requested).use { }; requested } catch (_: Exception) { "www/index.html" }
        val extension = actualPath.substringAfterLast('.', "html").lowercase()
        val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension) ?: when (extension) {
            "js" -> "text/javascript"
            "webmanifest" -> "application/manifest+json"
            "webp" -> "image/webp"
            else -> "application/octet-stream"
        }
        return try { WebResourceResponse(mime, "UTF-8", assets.open(actualPath)) } catch (_: Exception) { null }
    }
}
