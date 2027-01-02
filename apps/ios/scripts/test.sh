#!/bin/bash
set -euo pipefail
IOS_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
mkdir -p "$IOS_ROOT/build"
xcrun --sdk macosx swiftc -D DEBUG "$IOS_ROOT/TailoredAgents/AppPolicy.swift" \
  "$IOS_ROOT/TailoredAgents/ReviewContract.swift" \
  "$IOS_ROOT/TailoredAgents/TeamContracts.swift" \
  "$IOS_ROOT/Tests/TeamTests.swift" \
  "$IOS_ROOT/Tests/ReviewTests.swift" \
  "$IOS_ROOT/TailoredAgents/NativeContracts.swift" \
  "$IOS_ROOT/TailoredAgents/VisionSignal.swift" \
  "$IOS_ROOT/TailoredAgents/LiveMedia.swift" \
  "$IOS_ROOT/Tests/LiveTests.swift" \
  "$IOS_ROOT/Tests/PolicyTests.swift" -o "$IOS_ROOT/build/policy-tests"
"$IOS_ROOT/build/policy-tests"
