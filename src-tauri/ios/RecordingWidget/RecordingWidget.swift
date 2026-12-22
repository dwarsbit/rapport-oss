import ActivityKit
import SwiftUI
import WidgetKit

// Rapport's widget extension: only the Live Activity of a recording, on the lock screen and in
// the Dynamic Island. The timer runs by itself; the app updates it on pause, resume and marks.

@main
struct RecordingWidgetBundle: WidgetBundle {
  var body: some Widget { RecordingLiveActivity() }
}

/// Slate blue, Rapport's tint, and the red of a running recording.
private let tint = Color(red: 0x34 / 255, green: 0x50 / 255, blue: 0x8A / 255)
private let live = Color(red: 0xEF / 255, green: 0x44 / 255, blue: 0x44 / 255)

private func clock(_ seconds: Double) -> String {
  let total = Int(seconds)
  let (h, m, s) = (total / 3600, total / 60 % 60, total % 60)
  return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
}

private func label(_ context: ActivityViewContext<RecordingAttributes>, _ index: Int) -> String {
  context.attributes.labels.indices.contains(index) ? context.attributes.labels[index] : ""
}

struct RecordingTimer: View {
  let state: RecordingAttributes.ContentState
  var body: some View {
    if state.paused {
      Text(clock(state.seconds))
    } else {
      Text(timerInterval: state.since...Date.distantFuture, countsDown: false)
    }
  }
}

struct Buttons: View {
  let context: ActivityViewContext<RecordingAttributes>
  var body: some View {
    if #available(iOS 17.0, *) {
      HStack(spacing: 10) {
        Button(intent: MarkRecordingIntent()) {
          Image(systemName: "flag")
        }
        .accessibilityLabel(label(context, 2))
        .tint(.gray)
        if context.state.paused {
          Button(intent: ResumeRecordingIntent()) {
            Image(systemName: "record.circle")
          }
          .accessibilityLabel(label(context, 1))
          .tint(.gray)
        } else {
          Button(intent: PauseRecordingIntent()) {
            Image(systemName: "pause.fill")
          }
          .accessibilityLabel(label(context, 0))
          .tint(.gray)
        }
        Button(intent: StopRecordingIntent()) {
          Image(systemName: "stop.fill")
        }
        .accessibilityLabel(label(context, 3))
        .tint(live)
      }
      .buttonStyle(.borderedProminent)
      .buttonBorderShape(.circle)
      .controlSize(.large)
    }
  }
}

struct Subtitle: View {
  let state: RecordingAttributes.ContentState
  var body: some View {
    HStack(spacing: 4) {
      Text(state.status)
      if state.marks > 0 {
        Text("·")
        Image(systemName: "flag")
        Text("\(state.marks)")
      }
    }
    .font(.subheadline)
    .foregroundStyle(.secondary)
  }
}

struct RecordingLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RecordingAttributes.self) { context in
      VStack(alignment: .leading, spacing: 10) {
        HStack(spacing: 10) {
          Image(systemName: "waveform")
            .foregroundStyle(.white)
            .frame(width: 28, height: 28)
            .background(tint, in: RoundedRectangle(cornerRadius: 7))
          VStack(alignment: .leading, spacing: 1) {
            Text(context.attributes.name.isEmpty ? "Rapport" : context.attributes.name)
              .font(.headline)
              .lineLimit(1)
            Subtitle(state: context.state)
          }
        }
        HStack {
          Circle()
            .fill(context.state.paused ? Color.secondary : live)
            .frame(width: 12, height: 12)
          RecordingTimer(state: context.state)
            .font(.system(size: 34, weight: .semibold).monospacedDigit())
            .foregroundStyle(context.state.paused ? Color.primary : live)
          Spacer()
          Buttons(context: context)
        }
      }
      .padding(16)
      .activitySystemActionForegroundColor(.primary)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(context.attributes.name.isEmpty ? "Rapport" : context.attributes.name)
            .font(.headline)
            .lineLimit(1)
        }
        DynamicIslandExpandedRegion(.trailing) {
          RecordingTimer(state: context.state)
            .monospacedDigit()
            .foregroundStyle(context.state.paused ? Color.primary : live)
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack {
            Subtitle(state: context.state)
            Spacer()
            Buttons(context: context)
          }
        }
      } compactLeading: {
        Image(systemName: context.state.paused ? "pause.fill" : "waveform")
          .foregroundStyle(context.state.paused ? Color.secondary : live)
      } compactTrailing: {
        RecordingTimer(state: context.state)
          .monospacedDigit()
          .frame(maxWidth: 56)
          .foregroundStyle(context.state.paused ? Color.primary : live)
      } minimal: {
        Image(systemName: "waveform")
          .foregroundStyle(live)
      }
      .keylineTint(tint)
    }
  }
}
