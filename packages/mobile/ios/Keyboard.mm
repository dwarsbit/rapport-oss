// Ends the page where the phone's keyboard starts.
//
// WKWebView keeps its size when the keyboard opens: the keyboard lies over the page, and iOS
// scrolls the whole page up to show the field, the app's header and all. So this makes the web
// view itself shorter while the keyboard is up, as Android does with a window. The page lays
// itself out in what is left, its header stays and its foot sits on the keyboard
// (src/keyboard.ts does the page's side).
//
// Every iPhone app compiles this file: see the sources in its src-tauri/gen/apple/project.yml.

#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

static __weak WKWebView *page = nil;

static WKWebView *webViewIn(UIView *view) {
  if ([view isKindOfClass:WKWebView.class]) return (WKWebView *)view;
  for (UIView *child in view.subviews) {
    WKWebView *found = webViewIn(child);
    if (found) return found;
  }
  return nil;
}

/// The app's web view, once there is one. WebKit's own answer to the keyboard is turned off for
/// it: it would scroll the page for a keyboard that no longer covers it.
static WKWebView *thePage(void) {
  if (page) return page;
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:UIWindowScene.class]) continue;
    for (UIWindow *window in ((UIWindowScene *)scene).windows) {
      WKWebView *found = webViewIn(window);
      if (!found) continue;
      page = found;
      for (NSNotificationName name in @[
             UIKeyboardWillShowNotification, UIKeyboardDidShowNotification,
             UIKeyboardWillChangeFrameNotification, UIKeyboardDidChangeFrameNotification,
             UIKeyboardWillHideNotification
           ])
        [NSNotificationCenter.defaultCenter removeObserver:found name:name object:nil];
      return found;
    }
  }
  return nil;
}

/// Gives the page the height the keyboard leaves, all of it once the keyboard is down.
static void fitPage(NSNotification *note) {
  WKWebView *web = thePage();
  UIView *parent = web.superview;
  UIWindow *window = web.window;
  if (!parent || !window) return;

  // The page ends above the home bar, as before the first keyboard: WebKit doesn't leave that
  // room again once the web view has been shorter.
  CGRect frame = parent.bounds;
  frame.size.height -= window.safeAreaInsets.bottom;
  if (![note.name isEqualToString:UIKeyboardWillHideNotification]) {
    CGRect onScreen = [note.userInfo[UIKeyboardFrameEndUserInfoKey] CGRectValue];
    CGRect inWindow = [window convertRect:onScreen
                      fromCoordinateSpace:window.screen.coordinateSpace];
    CGRect keyboard = [parent convertRect:inWindow fromView:nil];
    CGFloat covered = CGRectGetMaxY(frame) - CGRectGetMinY(keyboard);
    if (!CGRectIsEmpty(keyboard) && covered > 0 && covered < CGRectGetHeight(frame))
      frame.size.height -= covered;
  }
  if (CGRectEqualToRect(web.frame, frame)) return;
  // What shows behind the home bar, beside the keyboard's round corners and while it slides in:
  // the color WebKit has behind the clock, which follows light and dark by itself.
  parent.backgroundColor = UIColor.systemBackgroundColor;
  [UIView performWithoutAnimation:^{
    web.frame = frame;
    [web layoutIfNeeded];
  }];
}

@interface PhoneKeyboard : NSObject
@end

@implementation PhoneKeyboard

+ (void)load {
  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  // Before the first keyboard, so WebKit doesn't answer that one either.
  [center addObserverForName:UIApplicationDidBecomeActiveNotification
                      object:nil
                       queue:nil
                  usingBlock:^(NSNotification *) {
                    thePage();
                  }];
  for (NSNotificationName name in @[
         UIKeyboardWillShowNotification, UIKeyboardWillChangeFrameNotification,
         UIKeyboardWillHideNotification
       ])
    [center addObserverForName:name
                        object:nil
                         queue:nil
                    usingBlock:^(NSNotification *note) {
                      fitPage(note);
                    }];
}

@end
