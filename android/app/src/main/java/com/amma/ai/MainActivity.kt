package com.amma.ai

import android.annotation.SuppressLint
import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.ContactsContract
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
import android.widget.FrameLayout
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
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
    private var pendingOAuthJson: String? = null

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
                    if (uri.host == WebViewAssetLoader.DEFAULT_DOMAIN) {
                        return assetLoader.shouldInterceptRequest(uri)
                    }
                    if (uri.scheme.equals("https", ignoreCase = true)) {
                        // Allow external HTTPS requests (Firebase Auth, Firestore, Functions, OpenStreetMap, API).
                        return null
                    }
                    return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                }
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val uri = request?.url ?: return false
                    if (uri.host == WebViewAssetLoader.DEFAULT_DOMAIN) return false
                    if (request.isForMainFrame && (uri.scheme.equals("https", true) || uri.scheme.equals("http", true))) {
                        openExternalUrl(uri.toString())
                    }
                    return true
                }
            }
        }
        val isNightMode = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(if (isNightMode) 0xFF141C18.toInt() else 0xFFFFF6EC.toInt())
            addView(
                webView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
        }
        // Apply system bar + display cutout insets to the parent container because WebView ignores its own padding on Android 15 edge-to-edge.
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        WindowCompat.getInsetsController(window, rootContainer).apply {
            isAppearanceLightStatusBars = !isNightMode
            isAppearanceLightNavigationBars = !isNightMode
        }
        setContentView(rootContainer)
        ViewCompat.requestApplyInsets(rootContainer)
        handleOAuthIntent(intent)
        webView.loadUrl("https://${WebViewAssetLoader.DEFAULT_DOMAIN}/")
        textToSpeech = TextToSpeech(this) { status ->
            textToSpeechReady = status == TextToSpeech.SUCCESS
            if (textToSpeechReady) textToSpeech?.language = Locale.forLanguageTag("en-IN")
        }
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        if (intent != null) setIntent(intent)
        handleOAuthIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        UsageTracking.onAppResume(this)
        if (::webView.isInitialized) webView.post { webView.evaluateJavascript("window.dispatchEvent(new Event('amma-native-resume'))", null) }
    }

    fun openExternalUrl(url: String): Boolean {
        val parsed = try { Uri.parse(url) } catch (_: Exception) { null } ?: return false
        val scheme = parsed.scheme?.lowercase() ?: return false
        if (scheme != "https" && scheme != "http") return false
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, parsed).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) })
            true
        } catch (_: Exception) {
            false
        }
    }

    fun consumePendingOAuthJson(): String {
        val current = pendingOAuthJson ?: return ""
        pendingOAuthJson = null
        return current
    }

    private fun handleOAuthIntent(incoming: Intent?) {
        val data = incoming?.data ?: return
        if (data.scheme != "godsi" || data.host != "oauth") return
        val rawParams = data.encodedFragment?.takeIf { it.isNotBlank() } ?: data.encodedQuery.orEmpty()
        if (rawParams.isBlank()) return
        val paramUri = Uri.parse("https://oauth.local/?$rawParams")
        val token = paramUri.getQueryParameter("access_token").orEmpty().trim()
        val route = paramUri.getQueryParameter("route").orEmpty().trim().ifEmpty { "/gmail" }
        val error = paramUri.getQueryParameter("error").orEmpty().trim()
        if (token.isEmpty() && error.isEmpty()) return
        val payload = JSONObject()
            .put("accessToken", token)
            .put("route", route)
            .put("error", error)
            .toString()
        pendingOAuthJson = payload
        if (::webView.isInitialized) {
            webView.post {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('amma-native-oauth',{detail:$payload}))",
                    null
                )
            }
        }
    }

    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    private fun buildSpeechIntent(language: String): Intent {
        val locale = when (language) { "te" -> "te-IN"; "hi" -> "hi-IN"; else -> "en-IN" }
        return Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak a command or message")
        }
    }

    private fun launchSpeechDialogFallback(language: String): Boolean {
        val intent = buildSpeechIntent(language)
        if (intent.resolveActivity(packageManager) == null) return false
        return try {
            @Suppress("DEPRECATION")
            startActivityForResult(intent, SPEECH_DIALOG_REQUEST_CODE)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun startSpeechRecognition(language: String) {
        pendingSpeechLanguage = language
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), SPEECH_REQUEST_CODE)
            return
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            if (!launchSpeechDialogFallback(language)) {
                dispatchSpeechError("Speech recognition is not available on this phone.")
            }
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
                override fun onEndOfSegmentedSession() = Unit
                override fun onError(error: Int) {
                    destroyRecognizer()
                    val shouldFallback = error == SpeechRecognizer.ERROR_CLIENT ||
                        error == SpeechRecognizer.ERROR_AUDIO ||
                        error == SpeechRecognizer.ERROR_SERVER ||
                        error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                    if (shouldFallback && launchSpeechDialogFallback(pendingSpeechLanguage)) return
                    val msg = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                            "I did not catch that. Try speaking again."
                        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
                            "Speech recognition needs an internet connection on this phone."
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                            "Microphone permission is required for voice commands."
                        else -> "Voice input stopped (code $error). Please try again."
                    }
                    dispatchSpeechError(msg)
                }
                override fun onResults(results: Bundle?) {
                    val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    if (transcript.isBlank()) dispatchSpeechError("I did not catch that. Try speaking again.") else dispatchSpeechResult(transcript)
                    destroyRecognizer()
                }
            })
            try {
                startListening(buildSpeechIntent(pendingSpeechLanguage))
            } catch (_: Exception) {
                destroyRecognizer()
                if (!launchSpeechDialogFallback(pendingSpeechLanguage)) {
                    dispatchSpeechError("Voice input could not start. Please try again.")
                }
            }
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

    @Deprecated("Deprecated by Android but retained for minSdk-compatible speech fallback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == SPEECH_DIALOG_REQUEST_CODE) {
            if (resultCode == RESULT_OK) {
                val transcript = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim().orEmpty()
                if (transcript.isBlank()) dispatchSpeechError("I did not catch that. Try speaking again.")
                else dispatchSpeechResult(transcript)
            } else {
                dispatchSpeechError("Voice listening stopped. Tap to try again.")
            }
        }
    }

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
        } else if (requestCode == CONTACTS_REQUEST_CODE) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            val detail = JSONObject().put("granted", granted).toString()
            if (::webView.isInitialized) {
                webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('amma-contacts-permission',{detail:$detail}))", null) }
            }
        } else if (requestCode == NOTIFICATION_REQUEST_CODE) {
            val granted = UsageTracking.notificationsAllowed(this)
            val detail = JSONObject().put("granted", granted).toString()
            if (::webView.isInitialized) {
                webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('amma-notification-permission',{detail:$detail}))", null) }
            }
        }
    }

    fun showLocalNotification(title: String, body: String, tag: String) {
        if (!UsageTracking.notificationsAllowed(this)) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "amma_local_reminders"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "Amma reminders", NotificationManager.IMPORTANCE_HIGH)
            )
        }
        val openIntent = PendingIntent.getActivity(
            this,
            tag.hashCode(),
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_stat_amma)
            .setContentTitle(title.ifBlank { "GodsI AI" })
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(openIntent)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(this).notify(tag.hashCode(), notification)
    }

    @SuppressLint("MissingPermission")
    fun getLastKnownLocationJson(): String {
        val fine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine && !coarse) {
            return JSONObject().put("ok", false).put("permissionRequired", true).toString()
        }
        val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
        var best: Location? = null
        for (provider in providers) {
            val loc = try { lm.getLastKnownLocation(provider) } catch (_: Exception) { null } ?: continue
            if (best == null || loc.time > best.time) best = loc
        }
        if (best == null) return JSONObject().put("ok", false).toString()
        return JSONObject()
            .put("ok", true)
            .put("latitude", best.latitude)
            .put("longitude", best.longitude)
            .put("accuracy", best.accuracy.toDouble())
            .put("timestamp", best.time)
            .toString()
    }

    fun hasContactsPermission(): Boolean =
        checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED

    fun requestContactsPermission() {
        if (hasContactsPermission()) {
            val detail = JSONObject().put("granted", true).toString()
            if (::webView.isInitialized) {
                webView.post { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('amma-contacts-permission',{detail:$detail}))", null) }
            }
            return
        }
        requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), CONTACTS_REQUEST_CODE)
    }

    fun getLaunchableApps(): List<Pair<String, String>> {
        val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = packageManager.queryIntentActivities(launcherIntent, 0)
        val seen = linkedMapOf<String, String>()
        for (info in resolved) {
            val pkg = info.activityInfo?.packageName ?: continue
            if (pkg == packageName || seen.containsKey(pkg)) continue
            val label = info.loadLabel(packageManager)?.toString()?.trim().orEmpty()
            if (label.isNotEmpty()) seen[pkg] = label
        }
        return seen.entries.map { it.key to it.value }.sortedBy { it.second.lowercase(Locale.ROOT) }
    }

    fun getLaunchableAppsJson(): String {
        val arr = JSONArray()
        for ((pkg, label) in getLaunchableApps()) {
            arr.put(JSONObject().put("packageName", pkg).put("label", label))
        }
        return arr.toString()
    }

    private fun findMatchingApp(rawQuery: String): Pair<String, String>? {
        val cleaned = rawQuery.trim().lowercase(Locale.ROOT)
            .replace(Regex("\\b(the|app|application|please)\\b"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (cleaned.isBlank()) return null
        val apps = getLaunchableApps()
        val aliases = mapOf(
            "whatsapp" to "com.whatsapp",
            "whats app" to "com.whatsapp",
            "whatsapp business" to "com.whatsapp.w4b",
            "youtube" to "com.google.android.youtube",
            "instagram" to "com.instagram.android",
            "insta" to "com.instagram.android",
            "facebook" to "com.facebook.katana",
            "chrome" to "com.android.chrome",
            "gmail" to "com.google.android.gm",
            "maps" to "com.google.android.apps.maps",
            "google maps" to "com.google.android.apps.maps",
            "spotify" to "com.spotify.music",
            "telegram" to "org.telegram.messenger",
            "messages" to "com.google.android.apps.messaging",
            "sms" to "com.google.android.apps.messaging"
        )
        val aliasPkg = aliases[cleaned]
        return apps.firstOrNull { it.first == aliasPkg }
            ?: apps.firstOrNull { it.second.lowercase(Locale.ROOT) == cleaned }
            ?: apps.firstOrNull { it.second.lowercase(Locale.ROOT).startsWith(cleaned) }
            ?: apps.firstOrNull { it.second.lowercase(Locale.ROOT).contains(cleaned) }
            ?: apps.firstOrNull { cleaned.contains(it.second.lowercase(Locale.ROOT)) }
    }

    fun openAppByNameJson(rawQuery: String): String {
        if (rawQuery.trim().isBlank()) {
            return JSONObject().put("ok", false).put("error", "Tell me which app to open.").toString()
        }
        val matched = findMatchingApp(rawQuery)
            ?: return JSONObject().put("ok", false).put("error", "Could not find an installed app matching \"$rawQuery\".").toString()
        val launchIntent = packageManager.getLaunchIntentForPackage(matched.first)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (launchIntent == null) {
            return JSONObject().put("ok", false).put("error", "${matched.second} cannot be launched directly.").toString()
        }
        return try {
            startActivity(launchIntent)
            JSONObject().put("ok", true).put("packageName", matched.first).put("appLabel", matched.second).toString()
        } catch (error: Exception) {
            JSONObject().put("ok", false).put("error", error.message ?: "Failed to open ${matched.second}.").toString()
        }
    }

    fun openSmsChatJson(phoneDigits: String, message: String): String {
        val cleanPhone = phoneDigits.replace(Regex("[^+0-9]"), "")
        if (cleanPhone.length < 7) {
            return JSONObject().put("ok", false).put("error", "Valid phone number is required for SMS.").toString()
        }
        val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$cleanPhone")).apply {
            putExtra("sms_body", message)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            startActivity(intent)
            JSONObject().put("ok", true).toString()
        } catch (error: Exception) {
            JSONObject().put("ok", false).put("error", error.message ?: "Could not open Messages.").toString()
        }
    }

    fun shareTextToAppJson(appQuery: String, message: String): String {
        val matched = findMatchingApp(appQuery)
            ?: return JSONObject().put("ok", false).put("error", "Could not find an installed app matching \"$appQuery\".").toString()
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, message)
            setPackage(matched.first)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            if (sendIntent.resolveActivity(packageManager) != null) {
                startActivity(sendIntent)
                JSONObject().put("ok", true).put("mode", "share").put("appLabel", matched.second).put("packageName", matched.first).toString()
            } else {
                val launch = packageManager.getLaunchIntentForPackage(matched.first)?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                    ?: return JSONObject().put("ok", false).put("error", "${matched.second} cannot be opened directly.").toString()
                startActivity(launch)
                JSONObject().put("ok", true).put("mode", "launch").put("appLabel", matched.second).put("packageName", matched.first).toString()
            }
        } catch (error: Exception) {
            JSONObject().put("ok", false).put("error", error.message ?: "Could not open ${matched.second}.").toString()
        }
    }

    private fun normalizeContactText(raw: String): String =
        raw.lowercase(Locale.ROOT)
            .replace(Regex("[^\\p{L}\\p{N}\\s]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

    private fun phoneticNameKey(raw: String): String =
        normalizeContactText(raw)
            .replace(" ", "")
            .replace("ph", "f")
            .replace("sh", "s")
            .replace("kh", "k")
            .replace("gh", "g")
            .replace("th", "t")
            .replace("dh", "d")
            .replace("bh", "b")
            .replace("w", "v")
            .replace("ee", "i")
            .replace("oo", "u")
            .replace(Regex("(.)\\1+"), "$1")

    private fun editDistance(a: String, b: String): Int {
        if (a == b) return 0
        if (a.isEmpty()) return b.length
        if (b.isEmpty()) return a.length
        val prev = IntArray(b.length + 1) { it }
        val curr = IntArray(b.length + 1)
        for (i in a.indices) {
            curr[0] = i + 1
            for (j in b.indices) {
                val cost = if (a[i] == b[j]) 0 else 1
                curr[j + 1] = minOf(curr[j] + 1, prev[j + 1] + 1, prev[j] + cost)
            }
            for (j in prev.indices) prev[j] = curr[j]
        }
        return prev[b.length]
    }

    /** Searches Android Contacts by display name using normalized, spacing-insensitive, and phonetic matching. */
    fun findContactsJson(nameQuery: String): String {
        if (!hasContactsPermission()) {
            return JSONObject().put("ok", false).put("permissionRequired", true).put("matches", JSONArray()).toString()
        }
        val target = normalizeContactText(nameQuery)
        if (target.isBlank()) {
            return JSONObject().put("ok", true).put("matches", JSONArray()).toString()
        }
        val targetCompact = target.replace(" ", "")
        val targetPhonetic = phoneticNameKey(target)
        val candidates = mutableListOf<Triple<Int, String, String>>()
        val seen = hashSetOf<String>()
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        try {
            contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                null,
                null,
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
            )?.use { cursor ->
                val nameCol = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numCol = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (cursor.moveToNext()) {
                    val displayName = if (nameCol >= 0) cursor.getString(nameCol)?.trim().orEmpty() else ""
                    val rawNumber = if (numCol >= 0) cursor.getString(numCol)?.trim().orEmpty() else ""
                    if (displayName.isEmpty() || rawNumber.isEmpty()) continue
                    val cleanName = normalizeContactText(displayName)
                    if (cleanName.isEmpty()) continue
                    val compactName = cleanName.replace(" ", "")
                    val words = cleanName.split(" ").filter { it.isNotEmpty() }
                    val targetWords = target.split(" ").filter { it.isNotEmpty() }
                    val wordPhonetics = words.map { phoneticNameKey(it) }
                    val targetWordPhonetics = targetWords.map { phoneticNameKey(it) }
                    val allWordsMatch = targetWords.isNotEmpty() && targetWords.all { tw -> words.any { it == tw } }
                    val allWordsPhonetic = targetWordPhonetics.isNotEmpty() && targetWordPhonetics.all { tp -> wordPhonetics.any { it == tp } }
                    val maxDist = if (targetCompact.length >= 6) 2 else 1
                    val score = when {
                        cleanName == target || compactName == targetCompact -> 0
                        allWordsMatch || words.any { it == target } -> 1
                        cleanName.startsWith(target) || compactName.startsWith(targetCompact) -> 2
                        cleanName.contains(target) || compactName.contains(targetCompact) -> 3
                        phoneticNameKey(cleanName) == targetPhonetic || allWordsPhonetic || wordPhonetics.any { it == targetPhonetic } -> 4
                        targetCompact.length >= 3 && (
                            editDistance(compactName, targetCompact) <= maxDist ||
                                words.any { it.length >= 3 && editDistance(it, targetCompact) <= maxDist } ||
                                wordPhonetics.any { it.length >= 3 && editDistance(it, targetPhonetic) <= 1 }
                            ) -> 4
                        else -> -1
                    }
                    if (score < 0) continue
                    val norm = rawNumber.replace(Regex("[^+0-9]"), "")
                    if (norm.length < 7) continue
                    val dedupKey = "${cleanName}|${norm.takeLast(10)}"
                    if (seen.add(dedupKey)) {
                        candidates.add(Triple(score, displayName, rawNumber))
                    }
                }
            }
        } catch (error: Exception) {
            return JSONObject().put("ok", false).put("error", error.message ?: "Could not read contacts.").put("matches", JSONArray()).toString()
        }
        candidates.sortWith(compareBy<Triple<Int, String, String>> { it.first }.thenBy { it.second.lowercase(Locale.ROOT) })
        val matches = JSONArray()
        for (item in candidates.take(10)) {
            matches.put(JSONObject().put("name", item.second).put("phone", item.third))
        }
        return JSONObject().put("ok", true).put("matches", matches).toString()
    }

    /** Returns up to 100 phone contacts so the user can browse or pick a contact in the app. */
    fun getAllContactsJson(): String {
        if (!hasContactsPermission()) {
            return JSONObject().put("ok", false).put("permissionRequired", true).put("contacts", JSONArray()).toString()
        }
        val contacts = JSONArray()
        val seen = hashSetOf<String>()
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        try {
            contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                null,
                null,
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
            )?.use { cursor ->
                val nameCol = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numCol = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (cursor.moveToNext() && contacts.length() < 100) {
                    val displayName = if (nameCol >= 0) cursor.getString(nameCol)?.trim().orEmpty() else ""
                    val rawNumber = if (numCol >= 0) cursor.getString(numCol)?.trim().orEmpty() else ""
                    if (displayName.isEmpty() || rawNumber.isEmpty()) continue
                    val norm = rawNumber.replace(Regex("[^+0-9]"), "")
                    if (norm.length < 7) continue
                    val dedupKey = "${displayName.lowercase(Locale.ROOT)}|${norm.takeLast(10)}"
                    if (seen.add(dedupKey)) {
                        contacts.put(JSONObject().put("name", displayName).put("phone", rawNumber))
                    }
                }
            }
        } catch (error: Exception) {
            return JSONObject().put("ok", false).put("error", error.message ?: "Could not read contacts.").put("contacts", JSONArray()).toString()
        }
        return JSONObject().put("ok", true).put("contacts", contacts).toString()
    }

    /** Opens WhatsApp directly to the target phone number, or WhatsApp's own contact picker when phoneDigits is blank. */
    fun openWhatsAppChatJson(phoneDigits: String, message: String): String {
        val cleanPhone = phoneDigits.replace(Regex("[^0-9]"), "")
        if (phoneDigits.isNotBlank() && cleanPhone.length < 7) {
            return JSONObject().put("ok", false).put("error", "Valid phone number is required for WhatsApp.").toString()
        }
        val encodedText = Uri.encode(message)
        val nativeScheme = when {
            cleanPhone.isEmpty() && message.isNotBlank() -> "whatsapp://send?text=$encodedText"
            cleanPhone.isEmpty() -> "whatsapp://send"
            message.isBlank() -> "whatsapp://send?phone=$cleanPhone"
            else -> "whatsapp://send?phone=$cleanPhone&text=$encodedText"
        }
        val webFallback = when {
            cleanPhone.isEmpty() && message.isNotBlank() -> "https://wa.me/?text=$encodedText"
            cleanPhone.isEmpty() -> "https://wa.me/"
            message.isBlank() -> "https://wa.me/$cleanPhone"
            else -> "https://wa.me/$cleanPhone?text=$encodedText"
        }
        val whatsappPackages = listOf("com.whatsapp", "com.whatsapp.w4b")
        val installedPkg = whatsappPackages.firstOrNull { pkg ->
            try {
                if (Build.VERSION.SDK_INT >= 33) {
                    packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    packageManager.getPackageInfo(pkg, 0)
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        // Try native whatsapp:// deep link first so WhatsApp opens the chat directly without a browser hop.
        val candidates = listOfNotNull(
            Intent(Intent.ACTION_VIEW, Uri.parse(nativeScheme)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (installedPkg != null) setPackage(installedPkg)
            },
            Intent(Intent.ACTION_VIEW, Uri.parse(webFallback)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (installedPkg != null) setPackage(installedPkg)
            },
            Intent(Intent.ACTION_VIEW, Uri.parse(webFallback)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        )
        for (intent in candidates) {
            try {
                startActivity(intent)
                return JSONObject().put("ok", true).toString()
            } catch (_: Exception) {
                // Try next intent fallback.
            }
        }
        return JSONObject().put("ok", false).put("error", "WhatsApp could not be opened on this phone.").toString()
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

    companion object { const val NOTIFICATION_REQUEST_CODE = 6202; private const val SPEECH_REQUEST_CODE = 6203; private const val LOCATION_REQUEST_CODE = 6204; private const val CONTACTS_REQUEST_CODE = 6205; private const val SPEECH_DIALOG_REQUEST_CODE = 6206 }
}

private class AmmaNativeBridge(private val activity: MainActivity) {
    @JavascriptInterface fun getStatus(): String = UsageTracking.status(activity).toString()
    @JavascriptInterface fun getTodayUsage(): String = UsageTracking.todayUsage(activity).toString()
    @JavascriptInterface fun getAllTodayUsage(): String = UsageTracking.allAppsUsageToday(activity).toString()
    @JavascriptInterface fun saveConfig(json: String): String = try { UsageTracking.saveConfig(activity, json) } catch (error: Exception) { JSONObject().put("saved", false).put("error", error.message ?: "Invalid usage settings").toString() }
    @JavascriptInterface fun clearConfig() { activity.runOnUiThread { UsageTracking.clearConfig(activity) } }
    @JavascriptInterface fun openUsageAccessSettings() { activity.runOnUiThread { UsageTracking.openUsageSettings(activity) } }
    @JavascriptInterface fun requestNotificationPermission() { activity.runOnUiThread { UsageTracking.requestNotificationPermission(activity) } }
    @JavascriptInterface fun openNotificationSettings() { activity.runOnUiThread { UsageTracking.openNotificationSettings(activity) } }
    @JavascriptInterface fun startSpeechRecognition(language: String) { activity.runOnUiThread { activity.startSpeechRecognition(language) } }
    @JavascriptInterface fun stopSpeechRecognition() { activity.runOnUiThread { activity.stopSpeechRecognition() } }
    @JavascriptInterface fun speak(text: String, language: String) { activity.speakAmma(text, language) }
    @JavascriptInterface fun stopSpeaking() { activity.stopAmmaSpeech() }
    @JavascriptInterface fun getLaunchableApps(): String = activity.getLaunchableAppsJson()
    @JavascriptInterface fun openAppByName(query: String): String = activity.openAppByNameJson(query)
    @JavascriptInterface fun hasContactsPermission(): Boolean = activity.hasContactsPermission()
    @JavascriptInterface fun requestContactsPermission() { activity.runOnUiThread { activity.requestContactsPermission() } }
    @JavascriptInterface fun findContacts(nameQuery: String): String = activity.findContactsJson(nameQuery)
    @JavascriptInterface fun getAllContacts(): String = activity.getAllContactsJson()
    @JavascriptInterface fun openWhatsAppChat(phoneDigits: String, message: String): String = activity.openWhatsAppChatJson(phoneDigits, message)
    @JavascriptInterface fun openSmsChat(phoneDigits: String, message: String): String = activity.openSmsChatJson(phoneDigits, message)
    @JavascriptInterface fun shareTextToApp(appQuery: String, message: String): String = activity.shareTextToAppJson(appQuery, message)
    @JavascriptInterface fun showNotification(title: String, body: String, tag: String) { activity.runOnUiThread { activity.showLocalNotification(title, body, tag) } }
    @JavascriptInterface fun notificationsAllowed(): Boolean = UsageTracking.notificationsAllowed(activity)
    @JavascriptInterface fun getLastKnownLocation(): String = activity.getLastKnownLocationJson()
    @JavascriptInterface fun openExternalUrl(url: String): Boolean = activity.openExternalUrl(url)
    @JavascriptInterface fun consumePendingOAuth(): String = activity.consumePendingOAuthJson()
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

