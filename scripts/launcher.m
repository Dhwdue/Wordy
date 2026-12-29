#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#include <signal.h>
#import <Carbon/Carbon.h>
#import <Sparkle/Sparkle.h>

// A nonactivating panel can accept typing without bringing the notebook forward.
@interface QuickPanel : NSPanel
@end

@implementation QuickPanel
- (BOOL)canBecomeKeyWindow { return YES; }
- (BOOL)canBecomeMainWindow { return NO; }
- (void)resignKeyWindow {
    [super resignKeyWindow];
    [self orderOut:nil];
}
@end

// Full-width menu rows keep the capture field focused while the pointer moves.
@interface QuickAction : NSButton
@property BOOL hovering;
@end

@implementation QuickAction
- (void)drawRect:(NSRect)dirtyRect {
    if (self.hovering || self.highlighted) {
        [NSColor.controlAccentColor setFill];
        [[NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:6 yRadius:6] fill];
    }
    NSColor *ink = self.hovering || self.highlighted ? NSColor.selectedMenuItemTextColor : NSColor.labelColor;
    NSDictionary *attributes = @{ NSFontAttributeName: self.font, NSForegroundColorAttributeName: ink };
    CGFloat y = floor((NSHeight(self.bounds) - [self.title sizeWithAttributes:attributes].height) / 2);
    [self.title drawAtPoint:NSMakePoint(10, y) withAttributes:attributes];
}
@end

typedef void (^Reply)(id, NSString *);

@interface Wordy : NSObject <NSTextFieldDelegate, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply, NSURLSessionTaskDelegate>
@property NSStatusItem *statusItem;
@property QuickPanel *quick;
@property NSTextField *quickField;
@property NSButton *submit;
@property NSButton *inboxButton;
@property EventHotKeyRef quickKey;
- (void)toggleQuick:(id)sender;
@property NSWindow *window;
@property WKWebView *web;
@property NSWindow *guide;
@property SPUStandardUpdaterController *updates;
@property NSURL *root;
@property NSURL *entry;
@property NSTask *helper;
@property NSPipe *input;
@property NSPipe *output;
@property NSMutableData *buffer;
@property NSMutableDictionary<NSNumber *, Reply> *pending;
@property dispatch_queue_t writes;
@property NSURLSession *network;
@property NSUInteger nextID;
@end

@implementation Wordy
- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    self.root = [NSBundle.mainBundle.resourceURL.absoluteURL URLByAppendingPathComponent:@"interface" isDirectory:YES];
    self.entry = [self.root URLByAppendingPathComponent:@"index.html"];
    self.input = [NSPipe pipe];
    self.output = [NSPipe pipe];
    self.buffer = [NSMutableData data];
    self.pending = [NSMutableDictionary dictionary];
    self.writes = dispatch_queue_create("app.wordy.writer", DISPATCH_QUEUE_SERIAL);
    self.network = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration
                                                 delegate:self delegateQueue:nil];

    NSMutableDictionary *environment = [NSProcessInfo.processInfo.environment mutableCopy];
    BOOL preview = [NSBundle.mainBundle.bundleIdentifier hasSuffix:@".preview"];
    if (preview && !environment[@"WORDY_DATA_DIR"]) {
        environment[@"WORDY_DATA_DIR"] = [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/Wordy Preview"];
    }
    self.helper = [NSTask new];
    self.helper.executableURL = [NSBundle.mainBundle URLForAuxiliaryExecutable:@"wordy-worker"];
    self.helper.standardInput = self.input;
    self.helper.standardOutput = self.output;
    self.helper.environment = environment;
    __weak Wordy *weakSelf = self;
    self.output.fileHandleForReading.readabilityHandler = ^(NSFileHandle *handle) {
        NSData *data = handle.availableData;
        if (!data.length) handle.readabilityHandler = nil;
        dispatch_async(dispatch_get_main_queue(), ^{ [weakSelf workerOutput:data]; });
    };
    NSError *error = nil;
    if (![self.helper launchAndReturnError:&error]) {
        NSAlert *alert = [NSAlert new];
        alert.messageText = @"Wordy couldn’t open its notebook";
        alert.informativeText = error.localizedDescription;
        [alert runModal];
        [NSApp terminate:nil];
        return;
    }

    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"wordy"];
    NSString *directory = environment[@"WORDY_DATA_DIR"] ?: [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/Wordy"];
    if (directory) {
        NSData *migration = [NSData dataWithContentsOfFile:[directory stringByAppendingPathComponent:@"browser-preferences.json"]];
        id preferences = migration ? [NSJSONSerialization JSONObjectWithData:migration options:0 error:nil] : nil;
        if ([preferences isKindOfClass:NSDictionary.class]) {
            NSData *json = [NSJSONSerialization dataWithJSONObject:preferences options:0 error:nil];
            NSString *value = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
            NSString *script = [@"window.wordyMigration = " stringByAppendingString:value];
            [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:script
                injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
        }
    }
    if (@available(macOS 14.0, *)) config.preferences.inactiveSchedulingPolicy = WKInactiveSchedulingPolicyNone;
    self.web = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
    self.web.UIDelegate = self;
    self.web.navigationDelegate = self;

    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                             NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1180, 760)
                                             styleMask:style backing:NSBackingStoreBuffered defer:NO];
    self.window.title = preview ? @"Wordy Preview" : @"Wordy";
    self.window.minSize = NSMakeSize(560, 420);
    self.window.contentView = self.web;
    self.window.delegate = self;
    self.window.releasedWhenClosed = NO;
    self.window.frameAutosaveName = @"WordyNotebook";
    if (![self.window setFrameUsingName:@"WordyNotebook"]) [self.window center];
    [self installQuickAdd];
    [self.web loadFileURL:self.entry allowingReadAccessToURL:self.root];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
}

- (void)workerOutput:(NSData *)data {
    if (!data.length) {
        NSDictionary<NSNumber *, Reply> *unanswered = [self.pending copy];
        [self.pending removeAllObjects];
        for (Reply reply in unanswered.allValues) reply(nil, @"Wordy’s notebook process closed.");
        return;
    }
    [self.buffer appendData:data];
    NSData *newline = [NSData dataWithBytes:"\n" length:1];
    while (self.buffer.length) {
        NSRange boundary = [self.buffer rangeOfData:newline options:0 range:NSMakeRange(0, self.buffer.length)];
        if (boundary.location == NSNotFound) return;
        NSData *line = [self.buffer subdataWithRange:NSMakeRange(0, boundary.location)];
        [self.buffer replaceBytesInRange:NSMakeRange(0, boundary.location + 1) withBytes:NULL length:0];
        NSDictionary *result = [NSJSONSerialization JSONObjectWithData:line options:0 error:nil];
        NSNumber *identifier = result[@"id"];
        Reply reply = identifier ? self.pending[identifier] : nil;
        if (reply) {
            [self.pending removeObjectForKey:identifier];
            reply(result, nil);
        }
    }
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(Reply)reply {
    NSURL *origin = message.frameInfo.request.URL;
    if (!message.frameInfo.mainFrame || !origin.isFileURL || ![origin.standardizedURL.path isEqual:self.entry.standardizedURL.path] ||
        ![message.body isKindOfClass:NSDictionary.class]) {
        reply(nil, @"Open the Wordy notebook first.");
        return;
    }
    NSDictionary *request = message.body;
    NSString *operation = request[@"operation"];
    if ([operation isEqual:@"inbox"]) {
        [self updateInbox:[request[@"count"] integerValue] pending:[request[@"pending"] integerValue] failed:[request[@"failed"] integerValue]];
        reply(@YES, nil);
    } else if ([operation isEqual:@"service"]) {
        if (!self.helper.running) { reply(nil, @"Wordy’s notebook process closed."); return; }
        NSMutableDictionary *envelope = [request mutableCopy];
        NSNumber *identifier = @(++self.nextID);
        envelope[@"id"] = identifier;
        NSMutableData *data = [[NSJSONSerialization dataWithJSONObject:envelope options:0 error:nil] mutableCopy];
        [data appendBytes:"\n" length:1];
        self.pending[identifier] = [reply copy];
        dispatch_async(self.writes, ^{
            NSError *error = nil;
            if (![self.input.fileHandleForWriting writeData:data error:&error]) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    Reply callback = self.pending[identifier];
                    [self.pending removeObjectForKey:identifier];
                    if (callback) callback(nil, @"Wordy’s notebook process closed.");
                });
            }
        });
    } else if ([operation isEqual:@"provider"]) {
        NSURL *url = [NSURL URLWithString:request[@"path"]];
        if (!url.host.length || url.user || url.password ||
            !([url.scheme isEqual:@"https"] || [url.scheme isEqual:@"http"])) {
            reply(nil, @"Enter a valid HTTP or HTTPS endpoint in Settings.");
            return;
        }
        NSMutableURLRequest *outgoing = [NSMutableURLRequest requestWithURL:url];
        outgoing.timeoutInterval = 180;
        outgoing.HTTPMethod = @"POST";
        outgoing.HTTPBody = [request[@"body"] dataUsingEncoding:NSUTF8StringEncoding];
        outgoing.allHTTPHeaderFields = request[@"headers"];
        [[self.network dataTaskWithRequest:outgoing completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
            NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
            NSString *body = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
            dispatch_async(dispatch_get_main_queue(), ^{
                if (error || !body.length) { reply(nil, error.localizedDescription ?: @"The AI provider returned no data."); return; }
                reply(@{@"body":body, @"status":@(http.statusCode)}, nil);
            });
        }] resume];
    } else if ([operation isEqual:@"export"]) {
        NSSavePanel *panel = [NSSavePanel savePanel];
        panel.nameFieldStringValue = request[@"name"];
        [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
            if (result != NSModalResponseOK) { reply(@NO, nil); return; }
            NSError *error = nil;
            BOOL written = [request[@"text"] writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error];
            if (!written) [NSApp presentError:error];
            reply(@(written), nil);
        }];
    } else if ([operation isEqual:@"text-scale"]) {
        NSNumber *scale = request[@"scale"];
        if ([scale isKindOfClass:NSNumber.class] && scale.doubleValue > 0) self.web.pageZoom = scale.doubleValue;
        reply(@YES, nil);
    } else if ([operation isEqual:@"quit"]) {
        reply(@YES, nil);
        dispatch_async(dispatch_get_main_queue(), ^{ [NSApp terminate:nil]; });
    } else {
        reply(nil, @"Unknown Wordy request.");
    }
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
  willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
           completionHandler:(void (^)(NSURLRequest *))completion {
    NSURL *original = task.originalRequest.URL;
    NSURL *target = request.URL;
    BOOL sameOrigin = [original.scheme isEqual:target.scheme] && [original.host isEqual:target.host] &&
        (original.port == target.port || [original.port isEqual:target.port]);
    completion(sameOrigin ? request : nil);
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
 decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL *url = action.request.URL;
    if (url.isFileURL && [url.path hasPrefix:[self.root.path stringByAppendingString:@"/"]] && action.targetFrame) {
        decision(WKNavigationActionPolicyAllow);
        return;
    }
    if (action.navigationType == WKNavigationTypeLinkActivated) {
        if (url.isFileURL && [url.path hasPrefix:[self.root.path stringByAppendingString:@"/docs/"]]) {
            WKWebView *guide = [[WKWebView alloc] initWithFrame:NSZeroRect];
            guide.navigationDelegate = self;
            self.guide = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 740, 640)
                styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable
                backing:NSBackingStoreBuffered defer:NO];
            self.guide.title = @"Wordy AI Setup";
            self.guide.releasedWhenClosed = NO;
            self.guide.contentView = guide;
            [guide loadFileURL:url allowingReadAccessToURL:self.root];
            [self.guide center];
            [self.guide makeKeyAndOrderFront:nil];
        } else if ([url.scheme isEqual:@"https"] || [url.scheme isEqual:@"http"]) {
            [NSWorkspace.sharedWorkspace openURL:url];
        }
    }
    decision(WKNavigationActionPolicyCancel);
}

- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
  initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completion {
    NSAlert *alert = [NSAlert new];
    alert.messageText = message;
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) { completion(); }];
}

- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
  initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completion {
    if (!self.window.visible) [self.window makeKeyAndOrderFront:nil];
    NSAlert *alert = [NSAlert new];
    alert.messageText = message;
    BOOL deleting = [message hasPrefix:@"Delete “"];
    NSButton *confirm = [alert addButtonWithTitle:deleting ? @"Delete" : @"Continue"];
    confirm.hasDestructiveAction = deleting;
    [alert addButtonWithTitle:@"Cancel"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) { completion(result == NSAlertFirstButtonReturn); }];
}

- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters
  initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))completion {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection;
    panel.canChooseDirectories = parameters.allowsDirectories;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        completion(result == NSModalResponseOK ? panel.URLs : nil);
    }];
}

static OSStatus QuickKey(EventHandlerCallRef next, EventRef event, void *context) {
    EventHotKeyID key;
    if (GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, NULL, sizeof(key), NULL, &key)
        || key.signature != 'Wrdy') return eventNotHandledErr;
    [(__bridge Wordy *)context toggleQuick:nil];
    return noErr;
}

- (void)updateInbox:(NSInteger)count pending:(NSInteger)pending failed:(NSInteger)failed {
    NSString *summary = [NSString stringWithFormat:@"%ld ready", (long)(count - pending - failed)];
    if (failed) summary = [summary stringByAppendingFormat:@", %ld need editing", (long)failed];
    if (pending) summary = [summary stringByAppendingFormat:@", %ld looking up…", (long)pending];
    self.inboxButton.title = count ? [@"Review Inbox      " stringByAppendingString:summary] : @"Review Inbox";
    self.statusItem.button.toolTip = [@"Wordy — " stringByAppendingString:self.inboxButton.title];
    NSImage *image = [NSImage imageWithSize:NSMakeSize(24, 19) flipped:YES drawingHandler:^BOOL(NSRect rect) {
        [NSColor.blackColor set];
        NSBezierPath *book = [NSBezierPath bezierPath];
        book.lineWidth = 1.55;
        book.lineJoinStyle = NSLineJoinStyleRound;
        book.lineCapStyle = NSLineCapStyleRound;
        [book moveToPoint:NSMakePoint(10, 4)];
        [book curveToPoint:NSMakePoint(1.5, 3) controlPoint1:NSMakePoint(7, 2.5) controlPoint2:NSMakePoint(4, 2.5)];
        [book lineToPoint:NSMakePoint(1.5, 15.5)];
        [book curveToPoint:NSMakePoint(10, 16.5) controlPoint1:NSMakePoint(5, 15) controlPoint2:NSMakePoint(7, 15)];
        [book curveToPoint:NSMakePoint(18.5, 15.5) controlPoint1:NSMakePoint(13, 15) controlPoint2:NSMakePoint(15, 15)];
        [book lineToPoint:NSMakePoint(18.5, 3)];
        [book curveToPoint:NSMakePoint(10, 4) controlPoint1:NSMakePoint(16, 2.5) controlPoint2:NSMakePoint(13, 2.5)];
        [book moveToPoint:NSMakePoint(4.5, 7)];
        [book lineToPoint:NSMakePoint(7, 12.5)];
        [book lineToPoint:NSMakePoint(10, 7.5)];
        [book lineToPoint:NSMakePoint(13, 12.5)];
        [book lineToPoint:NSMakePoint(15.5, 7)];
        [book stroke];
        if (pending || count) {
            NSBezierPath *dot = [NSBezierPath bezierPathWithOvalInRect:NSMakeRect(20.5, 1.5, 3.8, 3.8)];
            dot.lineWidth = 1.0;
            if (pending) [dot stroke]; else [dot fill];
        }
        return YES;
    }];
    image.template = YES;
    self.statusItem.button.image = image;
    self.statusItem.button.accessibilityLabel = [@"Wordy, Save for later, " stringByAppendingString:summary];
}

- (void)trackHover:(NSButton *)button {
    NSTrackingArea *area = [[NSTrackingArea alloc] initWithRect:NSZeroRect
        options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect
        owner:self userInfo:@{@"button":[NSValue valueWithNonretainedObject:button]}];
    [button addTrackingArea:area];
}

- (void)setHover:(BOOL)inside event:(NSEvent *)event {
    NSButton *button = [event.trackingArea.userInfo[@"button"] nonretainedObjectValue];
    if (button == self.statusItem.button) {
        [button highlight:inside];
    } else {
        ((QuickAction *)button).hovering = inside;
        button.needsDisplay = YES;
    }
}

- (void)mouseEntered:(NSEvent *)event { [self setHover:YES event:event]; }
- (void)mouseExited:(NSEvent *)event { [self setHover:NO event:event]; }

- (void)installQuickAdd {
    self.statusItem = [NSStatusBar.systemStatusBar statusItemWithLength:29];
    [self trackHover:self.statusItem.button];
    self.statusItem.button.target = self;
    self.statusItem.button.action = @selector(toggleQuick:);
    NSViewController *panel = [NSViewController new];
    NSView *view = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 345, 170)];
    panel.view = view;
    NSTextField *heading = [NSTextField labelWithString:@"Save for later"];
    heading.font = [NSFont boldSystemFontOfSize:13];
    heading.frame = NSMakeRect(15, 138, 170, 19);
    [view addSubview:heading];

    EventTypeSpec event = {kEventClassKeyboard, kEventHotKeyPressed};
    EventHotKeyID identifier = {'Wrdy', 1};
    OSStatus result = InstallApplicationEventHandler(QuickKey, 1, &event, (__bridge void *)self, NULL);
    if (!result) result = RegisterEventHotKey(kVK_ANSI_W, controlKey | shiftKey, identifier,
                                             GetApplicationEventTarget(), 0, &_quickKey);
    NSTextField *shortcut = [NSTextField labelWithString:result ? @"Shortcut unavailable" : @"⌃⇧W"];
    shortcut.font = [NSFont systemFontOfSize:12];
    shortcut.textColor = NSColor.secondaryLabelColor;
    shortcut.alignment = NSTextAlignmentRight;
    shortcut.frame = NSMakeRect(186, 138, 142, 18);
    [view addSubview:shortcut];

    NSBox *input = [[NSBox alloc] initWithFrame:NSMakeRect(13, 90, 319, 38)];
    input.boxType = NSBoxCustom;
    input.borderColor = NSColor.separatorColor;
    input.fillColor = NSColor.textBackgroundColor;
    input.cornerRadius = 18;
    input.borderWidth = 1;
    [view addSubview:input];

    self.quickField = [[NSTextField alloc] initWithFrame:NSZeroRect];
    self.quickField.bezeled = NO;
    self.quickField.drawsBackground = NO;
    self.quickField.cell.usesSingleLineMode = YES;
    self.quickField.cell.scrollable = YES;
    self.quickField.focusRingType = NSFocusRingTypeNone;
    self.quickField.placeholderString = @"Word or phrase, optional sentence";
    self.quickField.font = [NSFont systemFontOfSize:14];
    self.quickField.lineBreakMode = NSLineBreakByClipping;
    self.quickField.cell.sendsActionOnEndEditing = NO;
    self.quickField.target = self;
    self.quickField.action = @selector(capture:);
    self.quickField.delegate = self;
    [self.quickField sizeToFit];
    CGFloat height = NSHeight(self.quickField.frame);
    self.quickField.frame = NSMakeRect(24, round(NSMidY(input.frame) - height / 2), 267, height);
    [view addSubview:self.quickField];

    self.submit = [NSButton buttonWithImage:[NSImage imageWithSystemSymbolName:@"arrow.up.circle.fill"
                      accessibilityDescription:@"Add to Inbox"] target:self action:@selector(capture:)];
    self.submit.bordered = NO;
    self.submit.imageScaling = NSImageScaleProportionallyUpOrDown;
    self.submit.contentTintColor = NSColor.controlAccentColor;
    self.submit.frame = NSMakeRect(295, 93, 32, 32);
    self.submit.toolTip = @"Add to Inbox (Return)";
    [view addSubview:self.submit];
    self.submit.enabled = NO;

    for (NSNumber *y in @[@80, @40]) {
        NSBox *line = [[NSBox alloc] initWithFrame:NSMakeRect(14, y.doubleValue, 317, 1)];
        line.boxType = NSBoxSeparator;
        [view addSubview:line];
    }
    self.inboxButton = [[QuickAction alloc] initWithFrame:NSMakeRect(6, 46, 333, 29)];
    self.inboxButton.target = self;
    self.inboxButton.action = @selector(showInbox:);
    QuickAction *quit = [[QuickAction alloc] initWithFrame:NSMakeRect(6, 6, 333, 29)];
    quit.title = @"Quit Wordy";
    quit.target = NSApp;
    quit.action = @selector(terminate:);
    for (NSButton *button in @[self.inboxButton, quit]) {
        button.bordered = NO;
        button.font = [NSFont systemFontOfSize:13];
        [self trackHover:button];
        [view addSubview:button];
    }
    self.quick = [[QuickPanel alloc] initWithContentRect:view.bounds
        styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO];
    self.quick.contentViewController = panel;
    self.quick.releasedWhenClosed = NO;
    self.quick.opaque = NO;
    self.quick.backgroundColor = NSColor.clearColor;
    self.quick.hasShadow = YES;
    self.quick.hidesOnDeactivate = NO;
    self.quick.level = NSPopUpMenuWindowLevel;
    self.quick.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorTransient;
    NSVisualEffectView *backdrop = [[NSVisualEffectView alloc] initWithFrame:view.bounds];
    backdrop.material = NSVisualEffectMaterialPopover;
    backdrop.state = NSVisualEffectStateActive;
    backdrop.wantsLayer = YES;
    backdrop.layer.cornerRadius = 14;
    backdrop.layer.masksToBounds = YES;
    [view addSubview:backdrop positioned:NSWindowBelow relativeTo:nil];
    [self updateInbox:0 pending:0 failed:0];
}

- (void)toggleQuick:(id)sender {
    if (self.quick.visible) { [self.quick orderOut:nil]; return; }
    for (NSView *row in self.quick.contentViewController.view.subviews) {
        if ([row isKindOfClass:QuickAction.class]) {
            ((QuickAction *)row).hovering = NO;
            row.needsDisplay = YES;
        }
    }
    NSButton *anchor = self.statusItem.button;
    NSRect icon = [anchor.window convertRectToScreen:[anchor convertRect:anchor.bounds toView:nil]];
    NSRect screen = (anchor.window.screen ?: NSScreen.mainScreen).frame;
    NSSize size = self.quick.frame.size;
    CGFloat x = MAX(NSMinX(screen) + 8, MIN(NSMidX(icon) - size.width / 2, NSMaxX(screen) - size.width - 8));
    [self.quick setFrameTopLeftPoint:NSMakePoint(round(x), NSMinY(icon) - 5)];
    [self.quick makeKeyAndOrderFront:nil];
    [self.quick makeFirstResponder:self.quickField];
}

- (void)controlTextDidChange:(NSNotification *)note {
    self.submit.enabled = [self.quickField.stringValue stringByTrimmingCharactersInSet:
        NSCharacterSet.whitespaceAndNewlineCharacterSet].length > 0;
}

- (BOOL)control:(NSControl *)control textView:(NSTextView *)textView doCommandBySelector:(SEL)command {
    if (command == @selector(cancelOperation:)) {
        [self.quick orderOut:nil];
        return YES;
    }
    return NO;
}

- (void)capture:(id)sender {
    NSString *text = [self.quickField.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if (!text.length || !self.quickField.enabled) return;
    if ([text hasPrefix:@","] || [text hasPrefix:@"，"]) { NSBeep(); return; }
    self.quickField.enabled = self.submit.enabled = NO;
    [self.web callAsyncJavaScript:@"return await window.wordyCapture(text)" arguments:@{@"text":text}
        inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id result, NSError *error) {
        self.quickField.enabled = YES;
        if (error) {
            self.submit.enabled = YES;
            self.inboxButton.title = @"Couldn’t add. Review Inbox";
            NSBeep();
            return;
        }
        self.quickField.stringValue = @"";
        [self.quick orderOut:nil];
        if (![result boolValue]) {
            [self showInbox:nil];
            NSBeep();
        }
    }];
}

- (void)showAbout:(id)sender {
    NSURL *repo = [NSURL URLWithString:[NSBundle.mainBundle objectForInfoDictionaryKey:@"WordyRepository"]];
    NSMutableAttributedString *credits = [[NSMutableAttributedString alloc] initWithString:@"Wordy on GitHub"
        attributes:@{NSLinkAttributeName:repo, NSFontAttributeName:[NSFont systemFontOfSize:13]}];
    NSMutableParagraphStyle *center = [NSMutableParagraphStyle new];
    center.alignment = NSTextAlignmentCenter;
    [credits addAttribute:NSParagraphStyleAttributeName value:center range:NSMakeRange(0, credits.length)];
    [NSApp orderFrontStandardAboutPanelWithOptions:@{NSAboutPanelOptionCredits:credits}];
}

- (void)checkForUpdates:(id)sender {
    [self.quick orderOut:nil];
    // Sparkle 2.11 requires Monterey. Big Sur and preview builds can still open Releases.
    if (@available(macOS 12.0, *)) {
        if (!self.updates && [NSBundle.mainBundle objectForInfoDictionaryKey:@"SUFeedURL"]) {
            NSURL *path = [NSBundle.mainBundle.privateFrameworksURL URLByAppendingPathComponent:@"Sparkle.framework"];
            NSError *error = nil;
            if (![[NSBundle bundleWithURL:path] loadAndReturnError:&error]) {
                [NSApp presentError:error];
                return;
            }
            Class controller = NSClassFromString(@"SPUStandardUpdaterController");
            self.updates = [[controller alloc] initWithStartingUpdater:YES updaterDelegate:nil userDriverDelegate:nil];
        }
        if (self.updates) {
            [self.updates checkForUpdates:sender];
            return;
        }
    }
    NSString *repo = [NSBundle.mainBundle objectForInfoDictionaryKey:@"WordyRepository"];
    [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:[repo stringByAppendingString:@"/releases/latest"]]];
}

- (void)showSettings:(id)sender {
    [self.quick orderOut:nil];
    [self.window makeKeyAndOrderFront:nil];
    [self.web evaluateJavaScript:@"window.wordySettings?.()" completionHandler:nil];
}

- (void)showInbox:(id)sender {
    [self.quick orderOut:nil];
    [NSApp activateIgnoringOtherApps:YES];
    [self.window makeKeyAndOrderFront:nil];
    [self.web evaluateJavaScript:@"window.wordyInbox?.()" completionHandler:nil];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)visible {
    [self.window makeKeyAndOrderFront:nil];
    return YES;
}

- (BOOL)windowShouldClose:(NSWindow *)sender {
    [sender orderOut:nil];
    return NO;
}

- (void)adjustTextSize:(NSMenuItem *)sender {
    [self.web callAsyncJavaScript:@"window.wordyAdjustTextSize?.(step)" arguments:@{@"step":@(sender.tag)}
                          inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
}

- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    if (!self.web || self.web.loading) return NSTerminateNow;
    [self.web callAsyncJavaScript:@"return window.wordyCanQuit ? await window.wordyCanQuit() : true;"
                        arguments:@{} inFrame:nil inContentWorld:WKContentWorld.pageWorld
                completionHandler:^(id result, NSError *error) {
        [sender replyToApplicationShouldTerminate:!error && [result boolValue]];
    }];
    return NSTerminateLater;
}

- (void)applicationWillTerminate:(NSNotification *)notification {
    if (self.quickKey) UnregisterEventHotKey(self.quickKey);
    [self.network invalidateAndCancel];
    [self.input.fileHandleForWriting closeFile];
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        signal(SIGPIPE, SIG_IGN);
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        Wordy *delegate = [Wordy new];
        app.delegate = delegate;

        NSMenu *menu = [NSMenu new];
        NSMenuItem *wordy = [NSMenuItem new];
        wordy.submenu = [[NSMenu alloc] initWithTitle:@"Wordy"];
        [wordy.submenu addItemWithTitle:@"About Wordy" action:@selector(showAbout:) keyEquivalent:@""].target = delegate;
        [wordy.submenu addItemWithTitle:@"Check for Updates…" action:@selector(checkForUpdates:) keyEquivalent:@""].target = delegate;
        [wordy.submenu addItem:NSMenuItem.separatorItem];
        [wordy.submenu addItemWithTitle:@"Settings…" action:@selector(showSettings:) keyEquivalent:@","].target = delegate;
        [wordy.submenu addItem:NSMenuItem.separatorItem];
        [wordy.submenu addItemWithTitle:@"Quit Wordy" action:@selector(terminate:) keyEquivalent:@"q"];
        [menu addItem:wordy];
        NSMenuItem *edit = [NSMenuItem new];
        edit.submenu = [[NSMenu alloc] initWithTitle:@"Edit"];
        [edit.submenu addItemWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"];
        NSMenuItem *redo = [edit.submenu addItemWithTitle:@"Redo" action:@selector(redo:) keyEquivalent:@"z"];
        redo.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
        [edit.submenu addItem:NSMenuItem.separatorItem];
        [edit.submenu addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
        [edit.submenu addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
        [edit.submenu addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
        [edit.submenu addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
        [menu addItem:edit];
        NSMenuItem *view = [NSMenuItem new];
        view.submenu = [[NSMenu alloc] initWithTitle:@"View"];
        for (NSArray *item in @[@[@"Zoom In", @"+", @1], @[@"Zoom Out", @"-", @(-1)], @[@"Actual Size", @"0", @0],
                                 @[@"Zoom In", @"=", @1]]) {
            NSMenuItem *zoom = [view.submenu addItemWithTitle:item[0] action:@selector(adjustTextSize:) keyEquivalent:item[1]];
            zoom.target = delegate;
            zoom.tag = [item[2] integerValue];
            if ([item[1] isEqual:@"="]) {
                zoom.hidden = YES;
                zoom.allowsKeyEquivalentWhenHidden = YES;
            }
        }
        [menu addItem:view];
        app.mainMenu = menu;
        [app run];
    }
    return 0;
}
