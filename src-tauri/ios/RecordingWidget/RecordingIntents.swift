import AppIntents
import Foundation

// The Live Activity's buttons. This file is in the app target and in the widget extension:
// iOS runs a LiveActivityIntent in the app, where the recorder plugin listens for the
// notification it posts (`recorderActionNotification` in the plugin's LiveActivity.swift).

private func post(_ action: String) {
  NotificationCenter.default.post(
    name: Notification.Name("com.dwarsbit.rapport.recorder.action"), object: nil,
    userInfo: ["action": action])
}

@available(iOS 17.0, *)
struct PauseRecordingIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Pause"
  func perform() async throws -> some IntentResult {
    post("pause")
    return .result()
  }
}

@available(iOS 17.0, *)
struct ResumeRecordingIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Resume"
  func perform() async throws -> some IntentResult {
    post("resume")
    return .result()
  }
}

@available(iOS 17.0, *)
struct MarkRecordingIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Mark"
  func perform() async throws -> some IntentResult {
    post("mark")
    return .result()
  }
}

@available(iOS 17.0, *)
struct StopRecordingIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Stop"
  func perform() async throws -> some IntentResult {
    post("stop")
    return .result()
  }
}
