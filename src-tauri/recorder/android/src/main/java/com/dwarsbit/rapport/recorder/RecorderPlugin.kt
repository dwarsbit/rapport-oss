package com.dwarsbit.rapport.recorder

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.util.Base64
import androidx.core.content.FileProvider
import androidx.core.content.ContextCompat
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class StartArgs {
    var name: String = ""
    /** recording, paused, pause, resume, mark, stop, channel: the notification's words. */
    var labels: Array<String>? = null
}

@InvokeArg
class ShareArgs {
    var name: String = ""
    var type: String = ""
    /** The file's bytes, in base64. */
    var data: String = ""
}

@InvokeArg
class MarkArgs {
    var label: String? = null
}

@InvokeArg
class LabelArgs {
    var index: Int = 0
    var label: String? = null
}

@InvokeArg
class RemoveArgs {
    lateinit var id: String
}

/** The page's side of the recorder: Start, Pause, Mark, Stop and the recordings on the phone. */
@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone"),
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications"),
    ],
)
class RecorderPlugin(private val activity: Activity) : Plugin(activity) {
    private val main = Handler(Looper.getMainLooper())

    init {
        // Every change, also from the notification, reaches the page as the "state" event.
        Recorder.onChange = { trigger("state", state()) }
    }

    private fun state(): JSObject {
        val status = Recorder.status()
        Recorder.failed?.let { status.put("failed", it) }
        return status
    }

    private fun service(action: String) =
        Intent(activity, RecorderService::class.java).setAction(action)

    @Command
    fun start(invoke: Invoke) {
        val args = invoke.parseArgs(StartArgs::class.java)
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            invoke.reject("Rapport may not use the microphone.", "permission")
            return
        }
        if (Recorder.active) {
            invoke.resolve(state())
            return
        }
        val intent = service(RecorderService.ACTION_START)
            .putExtra(RecorderService.EXTRA_NAME, args.name)
            .putExtra(RecorderService.EXTRA_LABELS, args.labels ?: emptyArray())
        ContextCompat.startForegroundService(activity, intent)
        // The service starts the recorder a moment later.
        var waited = 0
        val check = object : Runnable {
            override fun run() {
                val failed = Recorder.failed
                when {
                    Recorder.active -> invoke.resolve(state())
                    failed != null -> invoke.reject(failed)
                    waited >= 5_000 -> invoke.reject("The recording didn't start.")
                    else -> {
                        waited += 50
                        main.postDelayed(this, 50)
                    }
                }
            }
        }
        main.postDelayed(check, 50)
    }

    @Command
    fun pause(invoke: Invoke) {
        Recorder.pause()
        invoke.resolve(state())
    }

    @Command
    fun resume(invoke: Invoke) {
        Recorder.resume()
        invoke.resolve(state())
    }

    @Command
    fun mark(invoke: Invoke) {
        val args = invoke.parseArgs(MarkArgs::class.java)
        Recorder.mark(args.label)
        invoke.resolve(state())
    }

    @Command
    fun label(invoke: Invoke) {
        val args = invoke.parseArgs(LabelArgs::class.java)
        Recorder.label(args.index, args.label)
        invoke.resolve(state())
    }

    @Command
    fun status(invoke: Invoke) {
        invoke.resolve(state())
    }

    /** Stops, and answers with the recording once its last part is wrapped as M4A. */
    @Command
    fun stop(invoke: Invoke) {
        val session = Recorder.stop()
        activity.startService(service(RecorderService.ACTION_STOP))
        if (session == null) {
            invoke.resolve(JSObject())
            return
        }
        Thread {
            Recorder.wrapAll(activity, session)
            invoke.resolve(JSObject().put("recording", session.toPage(activity)))
        }.start()
    }

    /** The recordings on this phone, oldest first, with the one running now. */
    @Command
    fun list(invoke: Invoke) {
        Thread {
            val recordings = JSArray()
            for (session in Recorder.list(activity)) recordings.put(session.toPage(activity))
            invoke.resolve(JSObject().put("recordings", recordings))
        }.start()
    }

    @Command
    fun remove(invoke: Invoke) {
        val args = invoke.parseArgs(RemoveArgs::class.java)
        Recorder.remove(activity, args.id)
        invoke.resolve()
    }

    /** The bytes free on the phone, for how many hours of recording there is room. */
    @Command
    fun room(invoke: Invoke) {
        val stat = StatFs(activity.filesDir.absolutePath)
        invoke.resolve(JSObject().put("bytes", stat.availableBytes).put("device", Build.MODEL))
    }

    /**
     * Hands a file, such as a transcript as Word, to another app through the share sheet. The
     * app's FileProvider (`<id>.fileprovider`, gen/android) serves the cache's shared/ folder.
     */
    @Command
    fun share(invoke: Invoke) {
        val args = invoke.parseArgs(ShareArgs::class.java)
        try {
            val dir = File(activity.cacheDir, "shared")
            dir.mkdirs()
            dir.listFiles()?.forEach { it.delete() }
            val name = args.name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "-").trim().ifEmpty { "Transcript" }
            val file = File(dir, name.take(120))
            file.writeBytes(Base64.decode(args.data, Base64.DEFAULT))
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
            val send = Intent(Intent.ACTION_SEND)
                .setType(args.type.ifEmpty { "application/octet-stream" })
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            activity.startActivity(Intent.createChooser(send, null))
            invoke.resolve()
        } catch (e: Exception) {
            invoke.reject("The file couldn't be shared.")
        }
    }

    /** Whether the phone is online, and whether its connection costs (mobile data). */
    @Command
    fun network(invoke: Invoke) {
        val manager = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val capabilities = manager.getNetworkCapabilities(manager.activeNetwork)
        val online = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        val metered = online &&
            !capabilities!!.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
        invoke.resolve(JSObject().put("online", online).put("metered", metered))
    }
}
