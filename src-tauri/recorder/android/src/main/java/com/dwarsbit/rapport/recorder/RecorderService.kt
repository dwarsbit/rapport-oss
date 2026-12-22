package com.dwarsbit.rapport.recorder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * The foreground service a recording runs in, of the microphone type, so Android keeps the
 * microphone on with the screen off or another app in front. Its notification shows the timer
 * with Pause, Mark and Stop. A call or another app that takes the audio pauses the recording.
 */
class RecorderService : Service() {
    private var focus: AudioFocusRequest? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> start(intent)
            ACTION_PAUSE -> Recorder.pause()
            ACTION_RESUME -> Recorder.resume()
            ACTION_MARK -> Recorder.mark()
            ACTION_STOP -> {
                Recorder.stop()
                finish()
            }
        }
        return START_NOT_STICKY
    }

    private fun start(intent: Intent) {
        val labels = labelsOf(intent)
        channel(this, labels.channel)
        ServiceCompat.startForeground(
            this,
            NOTIFICATION,
            notification(),
            if (Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0,
        )
        if (!Recorder.active) {
            try {
                Recorder.start(this, intent.getStringExtra(EXTRA_NAME) ?: "", labels)
            } catch (e: Exception) {
                // The microphone is taken or not allowed: the page hears why, and nothing runs.
                Recorder.fail(e.message ?: e.toString())
                finish()
                return
            }
        }
        Recorder.onNotify = { update() }
        update()
        takeFocus()
        // The CPU stays awake while the screen is off; MediaRecorder keeps writing anyway, this
        // keeps the timer that saves the length and starts the next part.
        val power = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "rapport:recording").apply {
            setReferenceCounted(false)
            acquire(4 * 60 * 60 * 1000L)
        }
    }

    private fun finish() {
        Recorder.onNotify = null
        dropFocus()
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        // Android stopping the service stops the recording, which keeps everything so far.
        if (Recorder.active) Recorder.stop()
        dropFocus()
        wakeLock?.let { if (it.isHeld) it.release() }
        super.onDestroy()
    }

    private val focusChange = AudioManager.OnAudioFocusChangeListener { change ->
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            Recorder.pause(by = "interruption")
        }
    }

    private fun takeFocus() {
        val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (Build.VERSION.SDK_INT >= 26) {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                )
                .setOnAudioFocusChangeListener(focusChange)
                .build()
            focus = request
            audio.requestAudioFocus(request)
        } else {
            @Suppress("DEPRECATION")
            audio.requestAudioFocus(focusChange, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        }
    }

    private fun dropFocus() {
        val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (Build.VERSION.SDK_INT >= 26) {
            focus?.let { audio.abandonAudioFocusRequest(it) }
        } else {
            @Suppress("DEPRECATION")
            audio.abandonAudioFocus(focusChange)
        }
        focus = null
    }

    private fun update() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Recorder.active) manager.notify(NOTIFICATION, notification())
    }

    private fun action(action: String, code: Int): PendingIntent =
        PendingIntent.getService(
            this,
            code,
            Intent(this, RecorderService::class.java).setAction(action),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun notification(): Notification {
        val labels = Recorder.labels
        val session = Recorder.session
        val recording = session?.state == "recording"
        val seconds = Recorder.seconds()
        val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val builder = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_rapport_record)
            .setContentTitle(session?.name?.ifEmpty { null } ?: labels.recording)
            .setContentText(if (recording) labels.recording else "${labels.paused} · ${clock(seconds)}")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(open)
        if (recording) {
            builder.setUsesChronometer(true).setWhen(System.currentTimeMillis() - (seconds * 1000).toLong())
        }
        builder.addAction(
            0,
            if (recording) labels.pause else labels.resume,
            action(if (recording) ACTION_PAUSE else ACTION_RESUME, 1),
        )
        builder.addAction(0, labels.mark, action(ACTION_MARK, 2))
        builder.addAction(0, labels.stop, action(ACTION_STOP, 3))
        return builder.build()
    }

    companion object {
        const val ACTION_START = "com.dwarsbit.rapport.recorder.START"
        const val ACTION_PAUSE = "com.dwarsbit.rapport.recorder.PAUSE"
        const val ACTION_RESUME = "com.dwarsbit.rapport.recorder.RESUME"
        const val ACTION_MARK = "com.dwarsbit.rapport.recorder.MARK"
        const val ACTION_STOP = "com.dwarsbit.rapport.recorder.STOP"
        const val EXTRA_NAME = "name"
        const val EXTRA_LABELS = "labels"
        private const val CHANNEL = "recording"
        private const val NOTIFICATION = 4_201

        fun channel(context: Context, name: String) {
            if (Build.VERSION.SDK_INT < 26) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_LOW).apply {
                    setShowBadge(false)
                },
            )
        }

        private fun labelsOf(intent: Intent): Labels {
            val words = intent.getStringArrayExtra(EXTRA_LABELS) ?: return Labels()
            if (words.size < 7) return Labels()
            return Labels(words[0], words[1], words[2], words[3], words[4], words[5], words[6])
        }

        /** 1:02:03, or 12:04 under an hour. */
        fun clock(seconds: Double): String {
            val whole = seconds.toLong()
            val h = whole / 3600
            val m = (whole % 3600) / 60
            val s = whole % 60
            return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%02d:%02d".format(m, s)
        }
    }
}
