#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#include <signal.h>

typedef void (^Reply)(id, NSString *);

@interface Wordy : NSObject <NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply, NSURLSessionTaskDelegate>
@property NSWindow *window;
@property WKWebView *web;
@property NSWindow *guide;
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
    if ([operation isEqual:@"service"]) {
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

- (BOOL)windowShouldClose:(NSWindow *)sender {
    [NSApp terminate:nil];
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
