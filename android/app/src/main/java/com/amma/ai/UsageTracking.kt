package com.amma.ai

import android.app.AppOpsManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.TimeUnit

internal object UsageTracking {
    private const val PREFS = "amma_usage_tracking"
    private const val CHANNEL_ID = "screen_time_reminders"
    private const val UNIQUE_WORK = "amma_screen_time_check"
    private const val PACKAGE_SET = "com.instagram.android,com.google.android.youtube,com.whatsapp,com.facebook.katana,com.zhiliaoapp.musically,com.supercell.clashofclans,com.dts.freefireth,com.pubg.imobile"

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        @Suppress("DEPRECATION")
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        } else {
            appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun openUsageSettings(context: Context) {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(intent) } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(android.net.Uri.parse("package:${context.packageName}"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(fallback)
        }
    }

    fun saveConfig(context: Context, raw: String): String {
        val input = JSONObject(raw)
        val selected = input.optJSONArray("selectedPackages") ?: JSONArray()
        val allowed = PACKAGE_SET.split(',').toSet()
        val clean = JSONArray()
        for (i in 0 until selected.length()) {
            val pkg = selected.optString(i)
            if (pkg in allowed && !context.packageName.equals(pkg)) clean.put(pkg)
        }
        val limit = input.optInt("dailyLimitMinutes", 90).coerceIn(15, 600)
        val enabled = input.optBoolean("enabled", false) && clean.length() > 0
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean("enabled", enabled).putInt("daily_limit", limit).putString("packages", clean.toString()).apply()
        if (enabled) {
            enqueue(context)
            enqueueOneShot(context)
        } else {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_WORK)
            WorkManager.getInstance(context).cancelUniqueWork("${UNIQUE_WORK}_now")
        }
        return status(context).put("saved", true).toString()
    }

    fun clearConfig(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_WORK)
        WorkManager.getInstance(context).cancelUniqueWork("${UNIQUE_WORK}_now")
    }

    fun status(context: Context): JSONObject {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val selected = try { JSONArray(prefs.getString("packages", "[]")) } catch (_: Exception) { JSONArray() }
        val granted = NotificationManagerCompat.from(context).areNotificationsEnabled()
        return JSONObject().put("native", true).put("usageAccess", hasUsageAccess(context))
            .put("notifications", granted).put("enabled", prefs.getBoolean("enabled", false))
            .put("dailyLimitMinutes", prefs.getInt("daily_limit", 90)).put("selectedPackages", selected)
    }

    fun todayUsage(context: Context): JSONObject {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val selected = try { JSONArray(prefs.getString("packages", "[]")) } catch (_: Exception) { JSONArray() }
        if (!prefs.getBoolean("enabled", false)) {
            return JSONObject().put("usageAccess", hasUsageAccess(context)).put("dailyLimitMinutes", prefs.getInt("daily_limit", 90)).put("totalMinutes", 0).put("apps", JSONArray())
        }
        val totals = usageMinutes(context, selected)
        return JSONObject().put("usageAccess", hasUsageAccess(context)).put("dailyLimitMinutes", prefs.getInt("daily_limit", 90))
            .put("totalMinutes", totals.second).put("apps", totals.first)
    }

    fun requestNotificationPermission(activity: MainActivity) {
        if (Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), MainActivity.NOTIFICATION_REQUEST_CODE)
        }
    }

    fun openNotificationSettings(context: Context) {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(android.net.Uri.parse("package:${context.packageName}"))
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(intent) } catch (_: Exception) { openUsageSettings(context) }
    }

    fun notificationsAllowed(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun postReminder(context: Context, minutes: Int, limit: Int) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Screen time reminders", NotificationManager.IMPORTANCE_DEFAULT))
        }
        val openApp = PendingIntent.getActivity(context, 6201, Intent(context, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_amma)
            .setContentTitle("Screen-time limit reached")
            .setContentText("About $minutes minutes in your selected apps today. Close them for now and take a little break, kanna.")
            .setStyle(NotificationCompat.BigTextStyle().bigText("You’ve spent about $minutes minutes in your selected apps today, past your $limit minute limit. Close them for now and take a little break, kanna. Amma is here when you’re ready."))
            .setContentIntent(openApp).setAutoCancel(true).build()
        NotificationManagerCompat.from(context).notify(6201, notification)
    }

    /** Returns today-only foreground usage totals for every launchable app used since local midnight. */
    fun allAppsUsageToday(context: Context): JSONObject {
        val today = LocalDate.now().toString()
        if (!hasUsageAccess(context)) {
            return JSONObject()
                .put("usageAccess", false)
                .put("date", today)
                .put("totalMinutes", 0)
                .put("totalSeconds", 0)
                .put("apps", JSONArray())
        }
        val durationsMs = computeTodayForegroundMs(context)
        val pm = context.packageManager
        val homePkg = try {
            val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            pm.resolveActivity(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        } catch (_: Exception) {
            null
        }
        val rows = mutableListOf<Triple<String, String, Long>>()
        var totalMs = 0L
        for ((pkg, ms) in durationsMs) {
            if (ms < 1000L) continue
            if (pkg == homePkg) continue
            val isLaunchable = pkg == context.packageName || pm.getLaunchIntentForPackage(pkg) != null
            if (!isLaunchable) continue
            val label = try {
                val info = pm.getApplicationInfo(pkg, 0)
                pm.getApplicationLabel(info)?.toString()?.trim().orEmpty().ifEmpty { pkg }
            } catch (_: Exception) {
                pkg
            }
            totalMs += ms
            rows.add(Triple(pkg, label, ms))
        }
        rows.sortByDescending { it.third }
        val apps = JSONArray()
        for ((pkg, label, ms) in rows) {
            val sec = (ms / 1000L).toInt()
            val min = (ms / 60_000L).toInt()
            apps.put(
                JSONObject()
                    .put("packageName", pkg)
                    .put("label", label)
                    .put("minutes", min)
                    .put("seconds", sec)
            )
        }
        return JSONObject()
            .put("usageAccess", true)
            .put("date", today)
            .put("totalMinutes", (totalMs / 60_000L).toInt())
            .put("totalSeconds", (totalMs / 1000L).toInt())
            .put("apps", apps)
    }

    /**
     * Computes exact foreground milliseconds per package strictly between local midnight today and now.
     * Queries a lookback window before midnight to capture apps already open across 00:00, tracks
     * per-activity components so intra-app transitions don't drop time, and closes sessions on screen-off.
     */
    private fun computeTodayForegroundMs(context: Context): Map<String, Long> {
        val start = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val end = System.currentTimeMillis()
        if (end <= start) return emptyMap()
        val lookbackStart = start - 4 * 3600_000L
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val events = usm.queryEvents(lookbackStart, end)
        val totals = hashMapOf<String, Long>()
        val activeComponents = hashMapOf<String, MutableSet<String>>()
        val packageStart = hashMapOf<String, Long>()
        val event = UsageEvents.Event()

        fun closePackageAt(pkg: String, ts: Long) {
            val started = packageStart.remove(pkg) ?: return
            val effectiveStart = maxOf(started, start)
            val effectiveEnd = minOf(ts, end)
            if (effectiveEnd > effectiveStart) {
                totals[pkg] = (totals[pkg] ?: 0L) + (effectiveEnd - effectiveStart)
            }
        }

        fun closeAllAt(ts: Long) {
            val openPkgs = packageStart.keys.toList()
            for (pkg in openPkgs) {
                closePackageAt(pkg, ts)
            }
            activeComponents.clear()
        }

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val t = event.timeStamp
            val type = event.eventType

            if (type == UsageEvents.Event.SCREEN_NON_INTERACTIVE ||
                type == UsageEvents.Event.KEYGUARD_SHOWN ||
                type == UsageEvents.Event.DEVICE_SHUTDOWN
            ) {
                closeAllAt(t)
                continue
            }

            val pkg = event.packageName ?: continue
            val cls = event.className ?: ""
            @Suppress("DEPRECATION")
            val isForeground = type == UsageEvents.Event.ACTIVITY_RESUMED ||
                type == UsageEvents.Event.MOVE_TO_FOREGROUND
            @Suppress("DEPRECATION")
            val isBackground = type == UsageEvents.Event.ACTIVITY_PAUSED ||
                type == UsageEvents.Event.MOVE_TO_BACKGROUND ||
                type == UsageEvents.Event.ACTIVITY_STOPPED

            if (isForeground) {
                val components = activeComponents.getOrPut(pkg) { hashSetOf() }
                components.add(cls)
                if (!packageStart.containsKey(pkg)) {
                    packageStart[pkg] = t
                }
            } else if (isBackground) {
                val components = activeComponents[pkg]
                if (components != null) {
                    components.remove(cls)
                    if (components.isEmpty()) {
                        activeComponents.remove(pkg)
                        closePackageAt(pkg, t)
                    }
                } else if (t > start && !packageStart.containsKey(pkg) && !totals.containsKey(pkg)) {
                    // Fallback if app started earlier than lookback window and paused after midnight.
                    totals[pkg] = (totals[pkg] ?: 0L) + (minOf(t, end) - start).coerceAtLeast(0L)
                }
            }
        }
        closeAllAt(end)
        return totals
    }

    private fun usageMinutes(context: Context, packages: JSONArray): Pair<JSONArray, Int> {
        val results = JSONArray()
        if (!hasUsageAccess(context)) return results to 0
        val durations = computeTodayForegroundMs(context)
        var total = 0
        for (i in 0 until packages.length()) {
            val pkg = packages.optString(i)
            val minutes = ((durations[pkg] ?: 0L) / 60_000L).toInt()
            total += minutes
            results.put(JSONObject().put("packageName", pkg).put("minutes", minutes))
        }
        return results to total
    }

    private fun enqueue(context: Context) {
        val request = PeriodicWorkRequestBuilder<UsageMonitorWorker>(15, TimeUnit.MINUTES).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(UNIQUE_WORK, ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    private fun enqueueOneShot(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork("${UNIQUE_WORK}_now", ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<UsageMonitorWorker>().build())
    }

    fun onAppResume(context: Context) {
        if (context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("enabled", false)) enqueueOneShot(context)
    }

    internal fun runCheck(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean("enabled", false) || !hasUsageAccess(context) || !notificationsAllowed(context)) return
        val selected = try { JSONArray(prefs.getString("packages", "[]")) } catch (_: Exception) { JSONArray() }
        if (selected.length() == 0) return
        val (_, minutes) = usageMinutes(context, selected)
        val limit = prefs.getInt("daily_limit", 90)
        val today = LocalDate.now().toString()
        if (minutes >= limit && prefs.getString("last_notified_day", "") != today) {
            postReminder(context, minutes, limit)
            prefs.edit().putString("last_notified_day", today).apply()
        }
    }
}

class UsageMonitorWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try { UsageTracking.runCheck(applicationContext); Result.success() } catch (_: Exception) { Result.retry() }
}
