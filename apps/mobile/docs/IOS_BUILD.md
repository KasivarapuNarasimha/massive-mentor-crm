# Massive Mentor CRM — iOS Implementation & Xcode Build Guide

This document outlines the architecture, configuration, and build procedure for the **Massive Mentor CRM iOS application** (`in.massivementor.crm`).

---

## 1. Architecture & Parity with Android

The iOS application uses the **identical Capacitor 6 architecture** as the existing Android APK/AAB:

- **Single Frontend:** Next.js hosted production web app at `https://crm.massivementor.in`.
- **Single Backend:** Node.js / Express / Prisma API at `https://api.massivementor.in/api`.
- **Native Shell:** Capacitor iOS native container located in `apps/mobile/ios`.
- **Hardware & OS Bridges:**
  - `@capacitor/app` (App state & lifecycle)
  - `@capacitor/browser` (External browser tabs)
  - `@capacitor/camera` (Media library capture)
  - `@capacitor/network` (Network status & offline detection)
  - `@capacitor/preferences` (Secure auth token persistence across sessions)
  - `@capacitor/push-notifications` (APNs / FCM native push notifications)
  - `@capacitor/splash-screen` (Native brand splash screen)
  - `@capacitor/status-bar` (iOS status bar theming)

---

## 2. iOS Project Configuration Details

- **Bundle Identifier:** `in.massivementor.crm` (exact match with Android `applicationId`)
- **Display Name:** `Massive Mentor CRM`
- **Minimum iOS Target:** `iOS 13.0+` (compatible with all modern iPhones)
- **Custom URL Scheme:** `massivementor://` (configured in `Info.plist` for deep links)
- **Branding Assets:**
  - App Icon: `apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (1024x1024 Massive Mentor blue `#2563EB` with white "MM" mark)
  - Splash Screen: `apps/mobile/ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png`
- **Native Permissions (`Info.plist`):**
  - `NSCameraUsageDescription`: *"Massive Mentor CRM uses the camera to capture photos for your Media Library and CRM records."*
  - `NSPhotoLibraryUsageDescription`: *"Massive Mentor CRM needs photo library access to upload images to your Media Library."*
  - `NSPhotoLibraryAddUsageDescription`: *"Massive Mentor CRM may save captured images when you choose to keep them."*
  - `ITSAppUsesNonExemptEncryption`: `<false/>` (simplifies App Store export compliance)
  - `UIBackgroundModes`: `remote-notification` (APNs background wakeup)

---

## 3. Local Environment Assessment (Windows)

- **Current Machine OS:** Windows 10/11
- **Capacitor CLI:** Version 6.2.2 installed and operational.
- **Project Structure:** Fully generated, configured, synced, and validated.
- **Xcode / macOS Status:** **Not available locally**. iOS compilation (`xcodebuild`), CocoaPods dependency linking (`pod install`), simulator testing, and `.ipa` signing require a macOS environment with Xcode installed.

---

## 4. Compilation & Build Instructions on a Mac

To compile the debug or release build on a macOS workstation or cloud Mac (e.g., GitHub Actions macOS runner, MacStadium, or local Mac):

### Step A: Prerequisites on macOS
1. **macOS Sonoma (14+) or Sequoia (15+)**
2. **Xcode 15+ or 16+** with Command Line Tools (`xcode-select --install`)
3. **Node.js 20+**
4. **CocoaPods** installed:
   ```bash
   sudo gem install cocoapods
   # or with homebrew:
   brew install cocoapods
   ```

### Step B: Sync and Install Pods
Clone the repository on the Mac and navigate to `apps/mobile`:
```bash
cd apps/mobile
npm install
npx cap sync ios
cd ios/App
pod install
```

### Step C: Open in Xcode
```bash
open App.xcworkspace
# ALWAYS open .xcworkspace, NEVER .xcodeproj after pod install!
```

### Step D: Configure Signing & Capabilities in Xcode
1. In Xcode Project Navigator, select the root **App** project.
2. Under **Targets**, select **App**.
3. Go to the **Signing & Capabilities** tab:
   - Check **Automatically manage signing**.
   - Select your **Apple Developer Team**.
   - Verify Bundle Identifier is `in.massivementor.crm`.
4. Add Capabilities (via `+ Capability` button):
   - **Push Notifications** (adds APNs entitlement).
   - **Background Modes** &rarr; check **Remote notifications**.
   - *(Optional)* **Associated Domains** &rarr; add `applinks:crm.massivementor.in` (for Universal Links once AASA is hosted).

### Step E: Build & Archive

#### Debug Build (Simulator or Physical iPhone):
- Select a target device (e.g. `iPhone 16 Pro` or connected iPhone).
- Press **Cmd + R** or click the **Play** button to build and run.

#### Release Build / IPA Export for TestFlight & App Store:
1. Select target **Any iOS Device (arm64)**.
2. In the menu bar: **Product &rarr; Archive**.
3. Once the archive completes, the **Organizer** window opens.
4. Click **Distribute App**:
   - Choose **App Store Connect** for TestFlight / App Store submission.
   - Choose **Ad Hoc** or **Enterprise** to export a standalone `.ipa` file signed with an Ad Hoc provisioning profile.
5. Follow prompts to upload directly to TestFlight or export the IPA.

---

## 5. Apple Developer Account & Certificate Requirements

| Item | Requirement | Purpose |
|---|---|---|
| **Apple Developer Account** | Paid Organization or Individual Account ($99/year) | Required for App Store Connect, TestFlight, and APNs keys. |
| **App ID** | `in.massivementor.crm` in Apple Developer Portal | Must have **Push Notifications** service enabled. |
| **APNs Auth Key (`.p8`)** | Apple Push Notification service SSL / Key | Upload to Firebase Console (under Project Settings &rarr; Cloud Messaging &rarr; Apple app) to bridge push notifications. |
| **Distribution Certificate** | Apple Distribution Certificate | For code-signing production archives. |
| **Provisioning Profile** | App Store Provisioning Profile for `in.massivementor.crm` | Generated automatically by Xcode when using automatic signing. |

---

## 6. App Store Submission Checklist

- [x] Bundle Identifier set to `in.massivementor.crm`.
- [x] App display name set to `Massive Mentor CRM`.
- [x] High-resolution 1024x1024 app icon provided without alpha/transparency.
- [x] Splash screen assets generated and integrated.
- [x] Privacy descriptions configured for Camera and Photo Library (`Info.plist`).
- [x] `ITSAppUsesNonExemptEncryption` set to `false`.
- [x] Deep link custom scheme `massivementor` configured.
- [x] Safe area margins handled via `viewportFit="cover"` and `env(safe-area-inset-*)`.
- [ ] Connect Apple Developer Account in Xcode.
- [ ] Upload APNs `.p8` key to Firebase Console or APNs gateway.
- [ ] Provide App Privacy Policy URL (e.g. `https://massivementor.in/privacy`).
- [ ] Create App Store Connect listing with screenshots (6.7" iPhone, 6.5" iPhone, 12.9" iPad).
