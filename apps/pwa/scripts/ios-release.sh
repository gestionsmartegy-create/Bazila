#!/usr/bin/env bash
# Archive l'app iOS et l'envoie à App Store Connect (pas « TestFlight Internal Only »).
#   pnpm --filter @bazila/pwa ios:release 10      # 10 = numéro de build, plus grand que le dernier envoyé
# Prérequis : Xcode installé et connecté au compte Apple de l'équipe W4G7864YJW
# (Xcode > Réglages > Comptes).
set -euo pipefail
BUILD="${1:?Usage : ios:release <numéro de build>}"
cd "$(dirname "$0")/.."
pnpm native:sync
ARCHIVE="$(mktemp -d)/BAZILA.xcarchive"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
  CURRENT_PROJECT_VERSION="$BUILD" -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath "$ARCHIVE" \
  -exportOptionsPlist ios/ExportOptions.plist -exportPath "$(dirname "$ARCHIVE")/export" \
  -allowProvisioningUpdates
echo "✓ Build $BUILD envoyé à App Store Connect (traitement Apple : 10 à 30 min)"
