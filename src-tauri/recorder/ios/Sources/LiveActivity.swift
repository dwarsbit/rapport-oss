import ActivityKit
import Foundation

/// What the lock screen and the Dynamic Island show of a recording. The widget extension that
/// draws it has the same struct (`src-tauri/ios/RecordingWidget/RecordingAttributes.swift`):
/// ActivityKit matches the two by name, so change both together.
struct RecordingAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// When the recording would have started had it never paused: the running timer counts
    /// from it.
    var since: Date
    var paused: Bool
    /// What is recorded so far, shown while paused.
    var seconds: Double
    var marks: Int
    /// "Recording" or "Paused", in the app's language.
    var status: String
  }

  var name: String
  /// Pause, resume, mark and stop, in the app's language, for the buttons' accessibility labels.
  var labels: [String]
}

/// The Live Activity of the recording that runs, from Start to Stop. The buttons need iOS 17
/// (`RecordingIntents.swift`). It fails quietly where Live Activities are off.
final class LiveRecording {
  private var activity: Activity<RecordingAttributes>?

  func start(name: String, labels: [String], state: RecordingAttributes.ContentState) {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    end()
    let attributes = RecordingAttributes(name: name, labels: labels)
    activity = try? Activity.request(
      attributes: attributes, content: ActivityContent(state: state, staleDate: nil))
  }

  func update(_ state: RecordingAttributes.ContentState) {
    guard let activity = activity else { return }
    Task { await activity.update(ActivityContent(state: state, staleDate: nil)) }
  }

  func end() {
    guard let activity = activity else { return }
    self.activity = nil
    Task { await activity.end(nil, dismissalPolicy: .immediate) }
  }

  /// Ends what an earlier run of the app left on the lock screen, for example after a crash.
  static func endLeftOver() {
    for activity in Activity<RecordingAttributes>.activities {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
  }
}

/// The buttons of the Live Activity run in the app (`RecordingIntents.swift`, in the app target)
/// and post this, with "pause", "resume", "mark" or "stop" as `action`.
let recorderActionNotification = Notification.Name("com.dwarsbit.rapport.recorder.action")
