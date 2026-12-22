package com.dwarsbit.rapport.recorder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** A mark set while recording: where, counted over every part, and what it is about. */
data class Mark(val seconds: Double, var label: String?)

/** One file of a recording; a recording past three hours goes on in the next part. */
data class Part(val file: String, var seconds: Double, var size: Long)

/**
 * A recording on the phone, kept as `session.json` next to its parts in
 * `files/recordings/<id>/`. The state is "recording" or "paused" while it runs, "stopped" after
 * Stop, and "interrupted" when the app ended while it ran: then everything up to the last save
 * is kept.
 */
class Session(
    val id: String,
    var name: String,
    /** When it started, in milliseconds since 1970. */
    val started: Long,
    var state: String,
    val parts: MutableList<Part>,
    val marks: MutableList<Mark>,
) {
    /** Seconds over every part. */
    val seconds: Double
        get() = parts.sumOf { it.seconds }

    fun dir(context: Context): File = File(root(context), id)

    fun toJson(): JSONObject {
        val json = JSONObject()
        json.put("id", id)
        json.put("name", name)
        json.put("started", started)
        json.put("state", state)
        json.put("parts", JSONArray().apply {
            for (part in parts) {
                put(JSONObject().put("file", part.file).put("seconds", part.seconds).put("size", part.size))
            }
        })
        json.put("marks", JSONArray().apply {
            for (mark in marks) {
                put(JSONObject().put("seconds", mark.seconds).put("label", mark.label ?: JSONObject.NULL))
            }
        })
        return json
    }

    /** What the page gets: the parts with their whole paths, the M4A where there is one. */
    fun toPage(context: Context): JSONObject {
        val json = toJson()
        json.put("seconds", seconds)
        val parts = JSONArray()
        for (part in this.parts) {
            val file = shownFile(context, part)
            parts.put(
                JSONObject()
                    .put("path", file.absolutePath)
                    .put("type", if (file.name.endsWith(".m4a")) "audio/mp4" else "audio/aac")
                    .put("seconds", part.seconds)
                    .put("size", file.length()),
            )
        }
        json.put("parts", parts)
        return json
    }

    fun shownFile(context: Context, part: Part): File {
        val m4a = File(dir(context), part.file.removeSuffix(".aac") + ".m4a")
        return if (m4a.exists() && m4a.length() > 0) m4a else File(dir(context), part.file)
    }

    fun save(context: Context) {
        val dir = dir(context)
        dir.mkdirs()
        // Written next to it first, so a crash mid-write keeps the last good copy.
        val next = File(dir, "session.json.new")
        next.writeText(toJson().toString())
        next.renameTo(File(dir, "session.json"))
    }

    companion object {
        fun root(context: Context): File = File(context.filesDir, "recordings")

        fun read(dir: File): Session? = try {
            val json = JSONObject(File(dir, "session.json").readText())
            val parts = mutableListOf<Part>()
            val partList = json.getJSONArray("parts")
            for (i in 0 until partList.length()) {
                val part = partList.getJSONObject(i)
                parts.add(Part(part.getString("file"), part.getDouble("seconds"), part.optLong("size")))
            }
            val marks = mutableListOf<Mark>()
            val markList = json.getJSONArray("marks")
            for (i in 0 until markList.length()) {
                val mark = markList.getJSONObject(i)
                marks.add(Mark(mark.getDouble("seconds"), if (mark.isNull("label")) null else mark.getString("label")))
            }
            Session(
                json.getString("id"),
                json.getString("name"),
                json.getLong("started"),
                json.getString("state"),
                parts,
                marks,
            )
        } catch (e: Exception) {
            null
        }

        fun all(context: Context): List<Session> =
            (root(context).listFiles() ?: emptyArray())
                .filter { it.isDirectory }
                .mapNotNull { read(it) }
                .sortedBy { it.started }
    }
}
