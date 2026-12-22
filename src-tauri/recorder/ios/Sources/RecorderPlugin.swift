import AVFoundation
import Network
import SwiftRs
import Tauri
import UIKit
import WebKit

struct StartArgs: Decodable {
  let name: String?
  /// recording, paused, pause, resume, mark, stop, channel: the words shown outside the app.
  let labels: [String]?
}

struct ShareArgs: Decodable {
  let name: String
  let type: String
  /// The file's bytes, in base64.
  let data: String
}

struct MarkArgs: Decodable {
  let label: String?
}

struct LabelArgs: Decodable {
  let index: Int
  let label: String?
}

struct RemoveArgs: Decodable {
  let id: String
}

struct Part: Codable {
  var file: String
  var seconds: Double
  var size: Int64
}

struct Mark: Codable {
  var seconds: Double
  var label: String?
}

/// A recording on the phone, kept as `session.json` next to its parts in
/// `Application Support/recordings/<id>/`. As on Android: "recording" or "paused" while it runs,
/// "stopped" after Stop, "interrupted" when the app ended while it ran.
struct Session: Codable {
  let id: String
  var name: String
  /// When it started, in milliseconds since 1970.
  let started: Int64
  var state: String
  var parts: [Part]
  var marks: [Mark]

  var seconds: Double { parts.reduce(0) { $0 + $1.seconds } }
}

struct PagePart: Encodable {
  let path: String
  let type: String
  let seconds: Double
  let size: Int64
}

struct PageSession: Encodable {
  let id: String
  let name: String
  let started: Int64
  let state: String
  let seconds: Double
  let parts: [PagePart]
  let marks: [Mark]
}

struct Status: Encodable {
  var active = false
  var id: String?
  var name: String?
  var state: String?
  var started: Int64?
  var seconds: Double?
  var part: Int?
  var level: Double?
  var pausedBy: String?
  var marks: [Mark]?
  var failed: String?
}

struct Recordings: Encodable {
  let recordings: [PageSession]
}

struct Stopped: Encodable {
  let recording: PageSession?
}

struct Permissions: Encodable {
  let microphone: String
  /// Android asks for the notification that shows a recording; the iPhone has no such step.
  let notifications = "granted"
}

struct Room: Encodable {
  let bytes: Int64
  let device: String
}

/// The recorder on the iPhone: AVAudioRecorder writes AAC in ADTS to the current part, mono at
/// 48 kbit/s, with the audio background mode, so it goes on with the screen locked. A call
/// pauses it, and it goes on after the call when iOS says it may. A part ends at three hours
/// and the next one starts.
class RecorderPlugin: Plugin {
  /// The phone's connection, kept up to date from the start.
  let pathMonitor: NWPathMonitor = {
    let monitor = NWPathMonitor()
    monitor.start(queue: DispatchQueue(label: "rapport.network"))
    return monitor
  }()
  static let maxPartSeconds = 3.0 * 60 * 60
  let saveEvery = 5.0

  var recorder: AVAudioRecorder?
  var session: Session?
  var labels: [String] = []
  var pausedBy: String?
  var failed: String?
  /// The current part's seconds before the last resume, and when that was.
  var partBefore = 0.0
  var resumedAt: CFTimeInterval?
  var lastSave: CFTimeInterval = 0
  var timer: Timer?
  let wrapping = DispatchQueue(label: "com.dwarsbit.rapport.recorder.wrap")
  /// The recording on the lock screen and in the Dynamic Island.
  let live = LiveRecording()

  override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self, selector: #selector(interrupted(_:)),
      name: AVAudioSession.interruptionNotification, object: nil)
    NotificationCenter.default.addObserver(
      self, selector: #selector(liveAction(_:)), name: recorderActionNotification, object: nil)
    LiveRecording.endLeftOver()
  }

  // MARK: Files

  func root() -> URL {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    var dir = support.appendingPathComponent("recordings", isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      // Readable once the phone is unlocked after a restart, so a recording goes on locked.
      try? FileManager.default.createDirectory(
        at: dir, withIntermediateDirectories: true,
        attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
      // Recordings stay on this phone until they are sent: never in an iCloud backup.
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try? dir.setResourceValues(values)
    }
    return dir
  }

  func dir(_ id: String) -> URL { root().appendingPathComponent(id, isDirectory: true) }

  func save(_ session: Session) {
    let dir = self.dir(session.id)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    if let data = try? JSONEncoder().encode(session) {
      try? data.write(to: dir.appendingPathComponent("session.json"), options: .atomic)
    }
  }

  func read(_ dir: URL) -> Session? {
    guard let data = try? Data(contentsOf: dir.appendingPathComponent("session.json")) else {
      return nil
    }
    return try? JSONDecoder().decode(Session.self, from: data)
  }

  func m4a(_ session: Session, _ part: Part) -> URL {
    dir(session.id).appendingPathComponent(
      (part.file as NSString).deletingPathExtension + ".m4a")
  }

  func size(_ url: URL) -> Int64 {
    ((try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? NSNumber)?
      .int64Value ?? 0
  }

  func page(_ session: Session) -> PageSession {
    PageSession(
      id: session.id, name: session.name, started: session.started, state: session.state,
      seconds: session.seconds,
      parts: session.parts.map { part in
        let wrapped = m4a(session, part)
        let file =
          size(wrapped) > 0 ? wrapped : dir(session.id).appendingPathComponent(part.file)
        return PagePart(
          path: file.path, type: file.pathExtension == "m4a" ? "audio/mp4" : "audio/aac",
          seconds: part.seconds, size: size(file))
      },
      marks: session.marks)
  }

  /// Wraps an ADTS part as M4A without encoding it again, and waits for it.
  func wrap(_ session: Session, _ part: Part) {
    let target = m4a(session, part)
    if size(target) > 0 { return }
    let source = dir(session.id).appendingPathComponent(part.file)
    guard FileManager.default.fileExists(atPath: source.path),
      let export = AVAssetExportSession(
        asset: AVURLAsset(url: source), presetName: AVAssetExportPresetPassthrough)
    else { return }
    let partial = target.appendingPathExtension("new")
    try? FileManager.default.removeItem(at: partial)
    export.outputURL = partial
    export.outputFileType = .m4a
    let done = DispatchSemaphore(value: 0)
    export.exportAsynchronously { done.signal() }
    done.wait()
    if export.status == .completed {
      try? FileManager.default.moveItem(at: partial, to: target)
    } else {
      try? FileManager.default.removeItem(at: partial)
    }
  }

  // MARK: Recording

  func partSeconds() -> Double {
    partBefore + (resumedAt.map { CACurrentMediaTime() - $0 } ?? 0)
  }

  func seconds() -> Double {
    guard let session = session else { return 0 }
    return session.parts.dropLast().reduce(0) { $0 + $1.seconds } + partSeconds()
  }

  func status() -> Status {
    var status = Status()
    status.failed = failed
    guard let session = session else { return status }
    status.active = true
    status.id = session.id
    status.name = session.name
    status.state = session.state
    status.started = session.started
    status.seconds = seconds()
    status.part = session.parts.count
    status.pausedBy = pausedBy
    status.marks = session.marks
    if session.state == "recording", let recorder = recorder {
      recorder.updateMeters()
      let db = Double(recorder.averagePower(forChannel: 0))
      status.level = min(1, sqrt(pow(10, db / 20)))
    } else {
      status.level = 0
    }
    return status
  }

  func changed() {
    try? trigger("state", data: status())
    if session != nil { live.update(liveState()) }
  }

  /// One of the words the page gave Start: recording, paused, pause, resume, mark, stop.
  func word(_ index: Int, _ fallback: String) -> String {
    labels.indices.contains(index) ? labels[index] : fallback
  }

  func liveState() -> RecordingAttributes.ContentState {
    let seconds = self.seconds()
    let paused = session?.state != "recording"
    return RecordingAttributes.ContentState(
      since: Date().addingTimeInterval(-seconds), paused: paused, seconds: seconds,
      marks: session?.marks.count ?? 0,
      status: paused ? word(1, "Paused") : word(0, "Recording"))
  }

  func startPart() throws {
    guard var session = session else { return }
    let file = "part-\(session.parts.count + 1).aac"
    let url = dir(session.id).appendingPathComponent(file)
    try FileManager.default.createDirectory(
      at: dir(session.id), withIntermediateDirectories: true)
    // The .aac extension makes AVAudioRecorder write ADTS: no index at the end to lose.
    let next = try AVAudioRecorder(
      url: url,
      settings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: 44_100,
        AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 48_000,
      ])
    next.isMeteringEnabled = true
    guard next.record() else {
      throw NSError(
        domain: "recorder", code: 1,
        userInfo: [NSLocalizedDescriptionKey: "The microphone didn't start."])
    }
    recorder = next
    session.parts.append(Part(file: file, seconds: 0, size: 0))
    session.state = "recording"
    self.session = session
    partBefore = 0
    resumedAt = CACurrentMediaTime()
    saveNow()
  }

  func saveNow() {
    guard var session = session, !session.parts.isEmpty else { return }
    let last = session.parts.count - 1
    session.parts[last].seconds = partSeconds()
    session.parts[last].size = size(
      dir(session.id).appendingPathComponent(session.parts[last].file))
    self.session = session
    save(session)
    lastSave = CACurrentMediaTime()
  }

  func endPart() {
    guard var session = session, !session.parts.isEmpty else { return }
    let last = session.parts.count - 1
    session.parts[last].seconds = partSeconds()
    partBefore = session.parts[last].seconds
    resumedAt = nil
    recorder?.stop()
    recorder = nil
    session.parts[last].size = size(
      dir(session.id).appendingPathComponent(session.parts[last].file))
    self.session = session
    save(session)
  }

  func tick() {
    guard let session = session else { return }
    if session.state == "recording" && partSeconds() >= RecorderPlugin.maxPartSeconds {
      // Three hours: this part ends and the next one starts.
      endPart()
      let ended = session
      if let part = self.session?.parts.last {
        wrapping.async { self.wrap(ended, part) }
      }
      do { try startPart() } catch { stopNow() }
      changed()
    } else if CACurrentMediaTime() - lastSave >= saveEvery {
      saveNow()
    }
  }

  func pauseNow(by: String? = nil) {
    guard var session = session, session.state == "recording" else { return }
    recorder?.pause()
    partBefore = partSeconds()
    resumedAt = nil
    session.state = "paused"
    self.session = session
    pausedBy = by
    saveNow()
    changed()
  }

  func resumeNow() {
    guard var session = session, session.state == "paused" else { return }
    try? AVAudioSession.sharedInstance().setActive(true)
    guard recorder?.record() == true else { return }
    resumedAt = CACurrentMediaTime()
    session.state = "recording"
    self.session = session
    pausedBy = nil
    saveNow()
    changed()
  }

  @discardableResult
  func stopNow() -> Session? {
    guard var session = session else { return nil }
    timer?.invalidate()
    timer = nil
    endPart()
    session = self.session ?? session
    session.state = "stopped"
    save(session)
    self.session = nil
    pausedBy = nil
    live.end()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    changed()
    return session
  }

  @objc func interrupted(_ notification: Notification) {
    guard let info = notification.userInfo,
      let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
      let kind = AVAudioSession.InterruptionType(rawValue: raw)
    else { return }
    DispatchQueue.main.async {
      if kind == .began {
        self.pauseNow(by: "interruption")
      } else if self.pausedBy == "interruption",
        let options = info[AVAudioSessionInterruptionOptionKey] as? UInt,
        AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume)
      {
        // The call ended and iOS says the audio may go on: so does the recording.
        self.resumeNow()
      }
    }
  }

  /// A button of the Live Activity: Pause, Resume, Mark or Stop.
  @objc func liveAction(_ notification: Notification) {
    guard let action = notification.userInfo?["action"] as? String else { return }
    DispatchQueue.main.async {
      switch action {
      case "pause": self.pauseNow()
      case "resume": self.resumeNow()
      case "mark": self.markNow(label: nil)
      case "stop":
        // As Stop in the app; the page finds the recording on this phone when it opens.
        guard let session = self.stopNow() else { return }
        self.wrapping.async {
          for part in session.parts { self.wrap(session, part) }
        }
      default: break
      }
    }
  }

  func markNow(label: String?) {
    guard var session = session else { return }
    session.marks.append(Mark(seconds: seconds(), label: label))
    self.session = session
    saveNow()
    changed()
  }

  // MARK: Commands

  func microphoneState() -> String {
    switch AVAudioSession.sharedInstance().recordPermission {
    case .granted: return "granted"
    case .denied: return "denied"
    default: return "prompt"
    }
  }

  @objc override func checkPermissions(_ invoke: Invoke) {
    invoke.resolve(Permissions(microphone: microphoneState()))
  }

  @objc override func requestPermissions(_ invoke: Invoke) {
    AVAudioSession.sharedInstance().requestRecordPermission { _ in
      invoke.resolve(Permissions(microphone: self.microphoneState()))
    }
  }

  @objc public func start(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(StartArgs.self)
    DispatchQueue.main.async {
      if self.session != nil {
        invoke.resolve(self.status())
        return
      }
      guard self.microphoneState() == "granted" else {
        invoke.reject("Rapport may not use the microphone.", code: "permission")
        return
      }
      self.failed = nil
      self.labels = args.labels ?? []
      do {
        let audio = AVAudioSession.sharedInstance()
        try audio.setCategory(
          .playAndRecord, mode: .default, options: [.allowBluetooth, .defaultToSpeaker])
        try audio.setActive(true)
        self.session = Session(
          id: UUID().uuidString.lowercased(), name: args.name ?? "",
          started: Int64(Date().timeIntervalSince1970 * 1000), state: "recording", parts: [],
          marks: [])
        try self.startPart()
      } catch {
        if let id = self.session?.id { try? FileManager.default.removeItem(at: self.dir(id)) }
        self.session = nil
        self.failed = error.localizedDescription
        invoke.reject(error.localizedDescription)
        return
      }
      self.timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in self.tick() }
      self.live.start(
        name: args.name ?? "", labels: Array(self.labels.dropFirst(2).prefix(4)),
        state: self.liveState())
      self.changed()
      invoke.resolve(self.status())
    }
  }

  @objc public func pause(_ invoke: Invoke) {
    DispatchQueue.main.async {
      self.pauseNow()
      invoke.resolve(self.status())
    }
  }

  @objc public func resume(_ invoke: Invoke) {
    DispatchQueue.main.async {
      self.resumeNow()
      invoke.resolve(self.status())
    }
  }

  @objc public func mark(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(MarkArgs.self)
    DispatchQueue.main.async {
      self.markNow(label: args.label)
      invoke.resolve(self.status())
    }
  }

  @objc public func label(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(LabelArgs.self)
    DispatchQueue.main.async {
      if var session = self.session, session.marks.indices.contains(args.index) {
        let label = args.label?.trimmingCharacters(in: .whitespacesAndNewlines)
        session.marks[args.index].label = label?.isEmpty == false ? label : nil
        self.session = session
        self.saveNow()
        self.changed()
      }
      invoke.resolve(self.status())
    }
  }

  @objc public func status(_ invoke: Invoke) {
    DispatchQueue.main.async { invoke.resolve(self.status()) }
  }

  /// Stops, and answers with the recording once its parts are wrapped as M4A.
  @objc public func stop(_ invoke: Invoke) {
    DispatchQueue.main.async {
      guard let session = self.stopNow() else {
        invoke.resolve(Stopped(recording: nil))
        return
      }
      self.wrapping.async {
        for part in session.parts { self.wrap(session, part) }
        invoke.resolve(Stopped(recording: self.page(session)))
      }
    }
  }

  /// The recordings on this phone, oldest first. One that says it runs, but isn't the one
  /// running now, ended with the app: it is kept as "interrupted".
  @objc public func list(_ invoke: Invoke) {
    DispatchQueue.main.async {
      let running = self.session
      self.wrapping.async {
        let dirs =
          (try? FileManager.default.contentsOfDirectory(
            at: self.root(), includingPropertiesForKeys: nil)) ?? []
        var found: [Session] = []
        for dir in dirs {
          guard var session = self.read(dir) else { continue }
          if session.id == running?.id {
            found.append(running!)
            continue
          }
          if session.state == "recording" || session.state == "paused" {
            session.state = "interrupted"
            self.save(session)
          }
          for part in session.parts { self.wrap(session, part) }
          found.append(session)
        }
        found.sort { $0.started < $1.started }
        invoke.resolve(Recordings(recordings: found.map { self.page($0) }))
      }
    }
  }

  @objc public func remove(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(RemoveArgs.self)
    DispatchQueue.main.async {
      let id = args.id.lowercased()
      if UUID(uuidString: id) != nil && id != self.session?.id {
        try? FileManager.default.removeItem(at: self.dir(id))
      }
      invoke.resolve()
    }
  }

  /// The bytes free on the phone, for how many hours of recording there is room.
  @objc public func room(_ invoke: Invoke) {
    let values = try? root().resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
    let bytes = values?.volumeAvailableCapacityForImportantUsage ?? 0
    invoke.resolve(Room(bytes: bytes, device: UIDevice.current.model))
  }

  /// Hands a file, such as a transcript as Word, to another app through the share sheet.
  @objc public func share(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ShareArgs.self)
    guard let bytes = Data(base64Encoded: args.data) else {
      invoke.reject("The file couldn't be shared.")
      return
    }
    let unsafe = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.controlCharacters)
    var name = args.name.components(separatedBy: unsafe).joined(separator: "-")
      .trimmingCharacters(in: .whitespaces)
    if name.isEmpty { name = "Transcript" }
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("shared", isDirectory: true)
    try? FileManager.default.removeItem(at: dir)
    let file = dir.appendingPathComponent(String(name.prefix(120)))
    do {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      try bytes.write(to: file)
    } catch {
      invoke.reject("The file couldn't be shared.")
      return
    }
    DispatchQueue.main.async {
      guard let view = self.manager.viewController else {
        invoke.reject("The file couldn't be shared.")
        return
      }
      let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
      // On an iPad the sheet points at the middle of the screen.
      sheet.popoverPresentationController?.sourceView = view.view
      sheet.popoverPresentationController?.sourceRect = CGRect(
        x: view.view.bounds.midX, y: view.view.bounds.midY, width: 0, height: 0)
      view.present(sheet, animated: true)
      invoke.resolve()
    }
  }

  /// Whether the phone is online, and whether its connection costs (mobile data).
  @objc public func network(_ invoke: Invoke) {
    let path = pathMonitor.currentPath
    let online = path.status == .satisfied
    invoke.resolve(
      NetworkState(
        online: online,
        metered: online && (path.isExpensive || path.usesInterfaceType(.cellular))))
  }
}

struct NetworkState: Encodable {
  let online: Bool
  let metered: Bool
}

@_cdecl("init_plugin_recorder")
public func initPlugin() -> Plugin {
  return RecorderPlugin()
}
