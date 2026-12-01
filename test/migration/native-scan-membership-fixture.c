#define _DARWIN_C_SOURCE
#include "scan-core.h"
#include <stdio.h>

static int scan_and_change_membership(int root_fd, unsigned pass,
                                      const AosScanSink *sink) {
  int status = aos_scan_pass(root_fd, pass, sink);
  if (status != 0 || pass != 1) return status;
  return renameatx_np(root_fd, "member-a", root_fd, "member-b", RENAME_EXCL);
}

#define aos_scan_pass scan_and_change_membership
#include "scan.c"
