// Finder can open the notebook again after its browser tab has been closed.
#import <Foundation/Foundation.h>
#include <spawn.h>

extern char **environ;

int main(int argc, char **argv) {
    @autoreleasepool {
        NSURL *server = [NSBundle.mainBundle URLForAuxiliaryExecutable:@"wordy-server"];
        if (!server) return 1;
        argv[0] = (char *)server.fileSystemRepresentation;
        pid_t pid;
        return posix_spawn(&pid, argv[0], NULL, NULL, argv, environ);
    }
}
