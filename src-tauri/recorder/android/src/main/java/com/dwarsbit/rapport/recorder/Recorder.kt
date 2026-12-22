package com.dwarsbit.rapport.recorder

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import java.io.File
import java.nio.ByteBuffer
import java.util.UUID
import kotlin.math.min
import kotlin.math.sqrt

/** The words the notification shows, in the app's language: the page sends them on Start. */
class Labels(
    val recording: String = "Recording",
    val paused: String = "Paused",
    val pause: String = "Pause",
    val resume: String = "Resume",
    val mark: String = "Mark",
    val stop: String = "Stop",
    val channel: String = "Recording",
)

/**
 * The one recording that runs, in the foreground service: MediaRecorder writes AAC in ADTS to
 * the current part, mono at 48 kbit/s (about 22 MB an hour). Every few seconds the length is
 * saved, so a recording cut off keeps everything up to then. A part ends at three hours and the
 * next one starts straight away.
 */
object Recorder {
    const val MAX_PART_SECONDS = 3 * 60 * 60.0
    private const val SAVE_EVERY_MS = 5_000L

    private var context: Context? = null
    private var media: MediaRecorder? = null
    var session: Session? = null
        private set
    var labels = Labels()
        private set
    /** Why it paused by itself: a call or another app took the microphone. */
    var pausedBy: String? = null
        private set

    /** The current part's seconds before the last resume, and when that was (elapsed realtime). */
    private var partBefore = 0.0
    private var resumedAt: Long? = null
    private var lastSave = 0L
    private val handler = Handler(Looper.getMainLooper())

    /** The page's listener for changes: the plugin sends them on as the "state" event. */
    var onChange: (() -> Unit)? = null
    /** The service's listener, which updates the notification. */
    var onNotify: (() -> Unit)? = null

    val active: Boolean
        get() = session != null

    /** Why the last Start failed, for the page; cleared by the next one. */
    var failed: String? = null
        private set

    fun fail(reason: String) {
        session?.let { it.dir(context ?: return@let).deleteRecursively() }
        session = null
        media?.release()
        media = null
        failed = reason
        changed()
    }

    private fun partSeconds(): Double =
        partBefore + (resumedAt?.let { (SystemClock.elapsedRealtime() - it) / 1000.0 } ?: 0.0)

    /** Seconds over every part, now. */
    fun seconds(): Double {
        val session = session ?: return 0.0
        return session.parts.dropLast(1).sumOf { it.seconds } + partSeconds()
    }

    private fun changed() {
        onChange?.invoke()
        onNotify?.invoke()
    }

    private fun newRecorder(context: Context, file: File): MediaRecorder {
        val recorder =
            if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
        recorder.setAudioSource(MediaRecorder.AudioSource.MIC)
        recorder.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS)
        recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        recorder.setAudioChannels(1)
        recorder.setAudioSamplingRate(44_100)
        recorder.setAudioEncodingBitRate(48_000)
        recorder.setOutputFile(file.absolutePath)
        recorder.prepare()
        recorder.start()
        return recorder
    }

    /** Starts a recording; the service calls this once it runs in the foreground. */
    fun start(context: Context, name: String, labels: Labels): Session {
        session?.let { return it }
        failed = null
        this.context = context.applicationContext
        this.labels = labels
        val session = Session(
            UUID.randomUUID().toString(),
            name,
            System.currentTimeMillis(),
            "recording",
            mutableListOf(),
            mutableListOf(),
        )
        this.session = session
        startPart(context, session)
        tick()
        changed()
        return session
    }

    private fun startPart(context: Context, session: Session) {
        val file = File(session.dir(context), "part-${session.parts.size + 1}.aac")
        file.parentFile?.mkdirs()
        session.parts.add(Part(file.name, 0.0, 0))
        partBefore = 0.0
        media = newRecorder(context, file)
        resumedAt = SystemClock.elapsedRealtime()
        session.state = "recording"
        save()
    }

    private fun save() {
        val context = context ?: return
        val session = session ?: return
        session.parts.lastOrNull()?.let { part ->
            part.seconds = partSeconds()
            part.size = File(session.dir(context), part.file).length()
        }
        session.save(context)
        lastSave = SystemClock.elapsedRealtime()
    }

    private val ticker = object : Runnable {
        override fun run() = tick()
    }

    private fun tick() {
        handler.removeCallbacks(ticker)
        val context = context ?: return
        val session = session ?: return
        if (session.state == "recording" && partSeconds() >= MAX_PART_SECONDS) {
            // Three hours: this part ends and the next one starts.
            endPart(context, session)
            startPart(context, session)
            changed()
        } else if (SystemClock.elapsedRealtime() - lastSave >= SAVE_EVERY_MS) {
            save()
        }
        handler.postDelayed(ticker, 1_000)
    }

    /** Ends the current part's file and wraps it as M4A on a thread of its own. */
    private fun endPart(context: Context, session: Session) {
        val part = session.parts.last()
        part.seconds = partSeconds()
        resumedAt = null
        partBefore = part.seconds
        try {
            media?.stop()
        } catch (_: Exception) {
            // Stopped straight after start: the file may be empty.
        }
        media?.release()
        media = null
        val aac = File(session.dir(context), part.file)
        part.size = aac.length()
        session.save(context)
        val target = File(session.dir(context), part.file.removeSuffix(".aac") + ".m4a")
        Thread { wrap(aac, target) }.start()
    }

    fun pause(by: String? = null) {
        val session = session ?: return
        if (session.state != "recording") return
        try {
            media?.pause()
        } catch (_: Exception) {
            return
        }
        partBefore = partSeconds()
        resumedAt = null
        session.state = "paused"
        pausedBy = by
        save()
        changed()
    }

    fun resume() {
        val session = session ?: return
        if (session.state != "paused") return
        try {
            media?.resume()
        } catch (_: Exception) {
            return
        }
        resumedAt = SystemClock.elapsedRealtime()
        session.state = "recording"
        pausedBy = null
        save()
        changed()
    }

    fun mark(label: String? = null): Mark? {
        val session = session ?: return null
        val mark = Mark(seconds(), label)
        session.marks.add(mark)
        save()
        changed()
        return mark
    }

    fun label(index: Int, label: String?) {
        val session = session ?: return
        session.marks.getOrNull(index)?.label = label?.trim()?.ifEmpty { null }
        save()
        changed()
    }

    /** Stops the recording; the service stops with it. The last part is wrapped on a thread (`wrapAll` waits for it). */
    fun stop(): Session? {
        val context = context ?: return null
        val session = session ?: return null
        handler.removeCallbacks(ticker)
        endPart(context, session)
        session.state = "stopped"
        session.save(context)
        this.session = null
        pausedBy = null
        changed()
        return session
    }

    /** How loud it is now, 0 to 1, for the waveform. */
    fun level(): Double {
        val amplitude = try {
            media?.maxAmplitude ?: 0
        } catch (_: Exception) {
            0
        }
        return min(1.0, sqrt(amplitude / 32_767.0))
    }

    fun status(): JSObject {
        val json = JSObject()
        val session = session
        json.put("active", session != null)
        if (session != null) {
            json.put("id", session.id)
            json.put("name", session.name)
            json.put("state", session.state)
            json.put("started", session.started)
            json.put("seconds", seconds())
            json.put("part", session.parts.size)
            json.put("level", if (session.state == "recording") level() else 0.0)
            json.put("pausedBy", pausedBy)
            val marks = JSArray()
            for (mark in session.marks) {
                marks.put(JSObject().put("seconds", mark.seconds).put("label", mark.label))
            }
            json.put("marks", marks)
        }
        return json
    }

    /**
     * Wraps an ADTS file as M4A, sample by sample, without encoding it again. An M4A plays
     * everywhere and seeks; the ADTS file stays until the recording is removed.
     */
    @Synchronized
    fun wrap(aac: File, m4a: File): Boolean {
        if (m4a.exists() && m4a.length() > 0) return true
        val partial = File(m4a.parentFile, m4a.name + ".new")
        val extractor = MediaExtractor()
        var muxer: MediaMuxer? = null
        return try {
            extractor.setDataSource(aac.absolutePath)
            extractor.selectTrack(0)
            muxer = MediaMuxer(partial.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val track = muxer.addTrack(extractor.getTrackFormat(0))
            muxer.start()
            val buffer = ByteBuffer.allocate(256 * 1024)
            val info = MediaCodec.BufferInfo()
            while (true) {
                val size = extractor.readSampleData(buffer, 0)
                if (size < 0) break
                info.set(0, size, extractor.sampleTime, MediaCodec.BUFFER_FLAG_KEY_FRAME)
                muxer.writeSampleData(track, buffer, info)
                extractor.advance()
            }
            muxer.stop()
            partial.renameTo(m4a)
        } catch (e: Exception) {
            partial.delete()
            false
        } finally {
            try {
                muxer?.release()
            } catch (_: Exception) {
            }
            extractor.release()
        }
    }

    /**
     * The recordings on the phone. One that still says it runs, but isn't the one running now,
     * ended with the app: it is kept as "interrupted", wrapped up to the last save.
     */
    fun list(context: Context): List<Session> {
        val running = session?.id
        val all = Session.all(context)
        for (found in all) {
            if (found.id == running) continue
            if (found.state == "recording" || found.state == "paused") {
                found.state = "interrupted"
                found.save(context)
            }
            wrapAll(context, found)
        }
        return all.map { if (it.id == running) session!! else it }
    }

    /** Wraps every part of a recording that isn't yet: slow, so off the main thread. */
    fun wrapAll(context: Context, session: Session) {
        for (part in session.parts) {
            val aac = File(session.dir(context), part.file)
            if (aac.exists()) wrap(aac, File(session.dir(context), part.file.removeSuffix(".aac") + ".m4a"))
        }
    }

    private val ID = Regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$")

    /** Removes a recording from the phone, once it is sent or thrown away; never the running one. */
    fun remove(context: Context, id: String) {
        if (!ID.matches(id) || id == session?.id) return
        File(Session.root(context), id).deleteRecursively()
    }
}
